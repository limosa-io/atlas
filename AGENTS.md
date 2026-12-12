# Agent instructions

## Goal
Build a local-first ArchiMate editor for importing, editing, analyzing and exporting architecture models. Local editing must work without login; cloud storage and authenticated MCP access are opt-in. Read `PRODUCT.md` for scope and `docs/architecture.md` for responsibility boundaries.

## ArchiMate
Follow the ArchiMate 3.2 specifications for concepts, relationships, notation and semantics, and the official Model Exchange File Format for exchange XML. Consult authoritative specifications when changing modeling behavior; document any unverified interpretation. Preserve model IDs and the distinction between model elements and their occurrences in views. XSD validation and internal tests do not establish formal conformance or vendor interoperability; keep limitations in `docs/coverage.md` and `docs/compatibility.md` accurate.

## Structure
- `apps/web`: Vue editor, browser persistence and workers.
- `apps/api`: Fastify API, authentication, SQLite storage and MCP tools.
- `apps/mcp`: embedded MCP editor.
- `packages/core`: canonical model, commands, validation and history.
- `packages/adapters`: import/export conversion and schema validation.
- `packages/processing`: shared model-processing operations.
- `packages/diagram`: shared diagram rendering and notation.
- `migrations`, `fixtures`, `tests`, `docs`: database migrations, reference models, checks and documentation.

## Local development
Use the shared dev server at http://localhost:5183 for local previews and browser checks. Reuse it if `http://localhost:5183/api/health` returns `{"ok":true}` and the server belongs to this checkout. Otherwise start or restart it with `npm run dev` from the repository root, the same command as the VS Code task. Wait for the proxied health check before testing. Avoid separate frontend or API processes and alternate preview ports. Vite and tsx watch source changes automatically. Leave an existing shared server running.

## Changes
Keep model behavior in shared packages and runtime I/O in applications. Reuse canonical commands across editors and MCP tools. Verify changes with relevant tests and `npm run typecheck`; build before browser tests. For UI changes, inspect the local preview. Report what was actually verified and update affected documentation.
