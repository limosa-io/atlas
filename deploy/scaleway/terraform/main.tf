terraform {
  required_version = ">= 1.6, < 2.0"
  required_providers {
    scaleway = {
      source  = "scaleway/scaleway"
      version = "~> 2.60"
    }
  }
}
provider "scaleway" {
  project_id = var.project_id
  zone       = var.zone
  region     = join("-", slice(split("-", var.zone), 0, 2))
}
variable "project_id" { type = string }
variable "zone" {
  type    = string
  default = "fr-par-1"
}
variable "instance_type" {
  type    = string
  default = "DEV1-S"
  validation {
    condition     = contains(["DEV1-S", "STARDUST1-S"], var.instance_type)
    error_message = "Choose DEV1-S or STARDUST1-S explicitly."
  }
}
variable "admin_cidr" {
  type = string
  validation {
    condition     = can(cidrnetmask(var.admin_cidr)) && !endswith(var.admin_cidr, "/0")
    error_message = "Supply a restricted administrator IPv4 CIDR for SSH."
  }
}
variable "ssh_public_key" { type = string }
variable "ssh_host_private_key" {
  type      = string
  sensitive = true
}
variable "ssh_host_public_key" { type = string }
variable "manage_dns" {
  type    = bool
  default = false
}
resource "scaleway_instance_ip" "atlas" {
  lifecycle { prevent_destroy = true }
}
resource "scaleway_instance_security_group" "atlas" {
  name                    = "atlas"
  inbound_default_policy  = "drop"
  outbound_default_policy = "accept"
  stateful                = true
  inbound_rule {
    action   = "accept"
    protocol = "TCP"
    port     = 22
    ip_range = var.admin_cidr
  }
  # CI key is restricted to a fixed deployment command on a separate SSH port.
  inbound_rule {
    action   = "accept"
    protocol = "TCP"
    port     = 2222
  }
  inbound_rule {
    action   = "accept"
    protocol = "TCP"
    port     = 80
  }
  inbound_rule {
    action   = "accept"
    protocol = "TCP"
    port     = 443
  }
  inbound_rule {
    action   = "accept"
    protocol = "UDP"
    port     = 443
  }
}
resource "scaleway_instance_server" "atlas" {
  name              = "atlas"
  type              = var.instance_type
  image             = "ubuntu_noble"
  ip_id             = scaleway_instance_ip.atlas.id
  security_group_id = scaleway_instance_security_group.atlas.id
  tags              = ["atlas", "managed-by-terraform"]
  root_volume {
    size_in_gb            = var.instance_type == "STARDUST1-S" ? 10 : 20
    volume_type           = "l_ssd"
    delete_on_termination = false
  }
  user_data = {
    cloud-init = join("\n", ["#cloud-config", yamlencode({
      ssh_authorized_keys = [var.ssh_public_key]
      ssh_keys = {
        ed25519_private = var.ssh_host_private_key
        ed25519_public  = var.ssh_host_public_key
      }
      write_files    = [{ path = "/root/.ssh/authorized_keys", permissions = "0600", content = "${var.ssh_public_key}\n" }]
      ssh_pwauth     = false
      disable_root   = false
      package_update = true
      packages       = ["docker.io", "docker-compose-v2", "curl", "openssl", "unattended-upgrades", "age", "python3-boto3"]
      runcmd         = [["systemctl", "enable", "--now", "docker"]]
    })])
  }
  lifecycle {
    prevent_destroy = true
    ignore_changes  = [image]
  }
}
resource "scaleway_domain_record" "atlas" {
  count    = var.manage_dns ? 1 : 0
  dns_zone = "limosa.io"
  name     = "atlas"
  type     = "A"
  data     = scaleway_instance_ip.atlas.address
  ttl      = 300
}
output "ipv4" { value = scaleway_instance_ip.atlas.address }
output "public_url" { value = "https://atlas.limosa.io" }

resource "scaleway_object_bucket" "backups" {
  name          = "limosa-atlas-backups-ef4ceb30"
  project_id    = var.project_id
  region        = "fr-par"
  acl           = "private"
  force_destroy = false
  lifecycle_rule {
    id      = "seven-daily-backups"
    enabled = true
    prefix  = "daily/"
    expiration { days = 7 }
    abort_incomplete_multipart_upload_days = 1
  }
  lifecycle { prevent_destroy = true }
}
