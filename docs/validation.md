# Validation record

Local verification on 2026-12-09:

| Check | Result |
|---|---|
| Vue/TypeScript type checking | Passed as part of the production build |
| Web, backend and standalone MCP App builds | Passed |
| Unit/integration suite | 49 tests passed |
| Playwright desktop and phone suite | 28 tests passed; 4 desktop-only drag cases skipped on phone |
| Relationship rules | Exhaustive pinned matrix parity, all 11 types, junction restrictions, endpoint type changes and Access-mode round trips passed |
| Grouping and nesting | Semantic and visual grouping, valid nesting choices, subtree copy, move, dissolve, unnest, ownership, grouping implications and cross-format geometry passed |
| Canvas additions and connections | Pointer-position drops, model reuse, filtered type selection, undo, handle dragging and Escape cancellation passed |
| Official exchange XSD checks | Passed with independent lxml and browser-compatible libxml2 WASM |
| Compiled frontend smoke | Local editor, schema-validated export and nested import passed through Fastify static hosting |
| SQLite recovery | Live backup, restart, restore CLI and recovered project checks passed |
| Security boundaries | Owner isolation, CSRF, magic-link expiry/reuse, PKCE, grant revocation, project scopes, atomic MCP edits and revision conflicts passed |
| Local storage failure | Editor and file export stayed available with IndexedDB denied |
| MCP App | Protocol-host simulator initialized the app and verified expected-revision editing on desktop and phone |
| Dependency audit | No reported vulnerabilities after dependency updates |
| Frontend credential scan | No backend credential variable names or smoke-test secret in web/MCP bundles |
| UI finish review | Reviewer marked the listed placement, mobile controls and dialog-focus fixes resolved |

The preview at http://localhost:5183 serves this workspace. The desktop opener was unavailable; Playwright Chromium supplied the browser verification. Phone tests use touch emulation and do not prove physical iOS behavior.

External checks not performed: licensed C226 review, actual Archi/BlueDolphin/Bizzdesign re-imports, live Microsoft/Google login, email delivery, a real MCP Apps host, container deployment, TLS/proxy configuration and off-host backup retention. The Docker and Compose artifacts are prepared but were not built or deployed in this session.

See coverage.md for the remaining release gates and compatibility.md for information-preservation limits. Passing these tests does not establish full ArchiMate conformance.
