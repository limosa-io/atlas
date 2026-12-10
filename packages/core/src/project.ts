import type { Model } from "./schemas.js";
export interface ProjectLocation {
  id: string;
  revision: number;
}
export interface ProjectSnapshot extends ProjectLocation {
  model: Model;
  name: string;
  owner_id: string;
  updated: number;
}
