# MCP connection

Build and start the application behind HTTPS. Configure the client with `https://YOUR_HOST/mcp`, using Streamable HTTP and OAuth.

Discovery endpoints:

- `/.well-known/oauth-protected-resource`
- `/.well-known/oauth-authorization-server`

Register a public client through `/oauth/register` with a client name and exact redirect URIs. HTTPS redirects are accepted; HTTP is limited to loopback addresses. Start authorization with S256 PKCE, a state value, and the MCP resource URL. The browser consent dialog names the client, shows the requested scopes, and requires explicit project selection. Sign in first, then retry authorization if the browser has no session.

Scopes are `projects:read`, `projects:write`, and `projects:create`. Request read alongside write to inspect editing results. Creation is a separate permission; newly created projects are added to the grant. Access is checked on every tool call. Browser sessions do not authorize MCP requests. Revoke a grant in Account → Connected assistants.

| Tool             | Purpose                                                             |
| ---------------- | ------------------------------------------------------------------- |
| `list_projects`  | List authorized cloud projects                                      |
| `read_project`   | Read model JSON and revision; offer embedded editor                 |
| `search_model`   | Search content and properties                                       |
| `analyze_model`  | Structural diagnostics, orphans, usage and directional reachability |
| `create_project` | Create a project under the explicit creation scope                  |
| `create_view`    | Add an empty named view                                             |
| `apply_commands` | Validate and apply an atomic command batch                          |
| `import_model`   | Replace a model from XML at an expected revision                    |
| `export_model`   | Export XML with compatibility acknowledgement and XSD validation    |

Mutations of existing projects require `projectId` and `expectedRevision`. A stale revision returns an error with code `revision-conflict`. The model remains unchanged. Successful remote mutations are recorded in SQLite. Keep command batches within 5,000 commands.

The app resource is `ui://archimate/editor.html`, with MIME type `text/html;profile=mcp-app`. The official MCP Apps SDK performs host capability negotiation. The built resource is self-contained and declares no external network or resource domains. Edits use authorized tool calls; no credentials are embedded in the iframe. Clients without Apps support can use every tool directly.

Local-only projects are never listed. Cloud projects remain accessible while the browser is closed. Open browser editors check for remote changes every ten seconds; pending local changes produce a conflict instead of being overwritten.

The browser suite uses a protocol-level host simulator to check initialization and revision-checked edits. A real ChatGPT/Claude host integration remains a deployment acceptance check.
