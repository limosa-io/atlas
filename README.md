<p align="center">
  <img src="apps/web/public/brand/limosa-atlas.svg" alt="Limosa Atlas" width="240" />
</p>

# Limosa Atlas

**The enterprise architect’s workbench.**

Limosa Atlas is a browser-based architecture modeling tool from [Limosa](https://limosa.io). Import an existing model, explore the relationships between business, applications and technology, and edit multiple views of the same architecture.

Local editing works without an account. Projects stay in your browser until you explicitly save them to the optional cloud backend. Authenticated Model Context Protocol (MCP) tools let compatible assistants work with cloud projects.

![Limosa Atlas architecture editor](docs/images/editor.png)

## What you can do

- Import ArchiMate Model Exchange XML and native Archi models, including supported ZIP archives.
- Build views from shared elements and relationships. Rename an element once and update its occurrences across views.
- Connect elements with relationship choices filtered by the pinned Archi 3.2 rules. Inspect model diagnostics and invalid imported relationships.
- Arrange diagrams with automatic layout, editable connector routes, grouping, nesting, notes and images.
- Use undo/redo, copy/paste, duplication, keyboard controls and presentation options.
- Export exchange XML, native Archi models, SVG/PNG diagrams and Editor JSON backups.
- Reopen local projects from browser storage, or explicitly upload them for cloud storage and scoped MCP access.

Atlas is under active development. See [current features](docs/editor-feature-status.md), [format compatibility](docs/compatibility.md) and [coverage](docs/coverage.md) for supported behavior and known gaps.

## Run locally

Install **Node.js 22** and npm, then:

```sh
git clone https://github.com/limosa-io/atlas.git
cd atlas
npm ci
cp .env.example .env
npm run migrate
npm run dev
```

Open **http://localhost:5183**. The API listens on port **3001**; the development server proxies API requests to it. A sample customer-service architecture opens on first use.

The example environment supports local development. Google, Microsoft and SMTP credentials are optional; configure them only when you need sign-in and cloud features. Replace the development session secret before deployment.

## Working with models

Drag an element from **Add elements** onto the canvas, or reuse an existing element from the model navigator. To connect elements, drag between handles or use **Connect**, select two elements and choose a relationship.

Elements belong to the model; views contain occurrences of those elements. Removing an occurrence leaves the model element intact. Deleting an element from the model also affects its relationships and occurrences, which the editor lists before confirmation.

Use **Shift** to select multiple elements, **Ctrl/Cmd+C** and **V** to copy and paste, **Ctrl/Cmd+D** to duplicate, and **Ctrl/Cmd+Z** to undo. Grouping, nesting and routing have dedicated guides linked below.

Browser storage can be cleared or denied. Export **Editor JSON** for a full-fidelity backup of the editor’s model. Keep original source files when exchanging models with other tools.

## Compatibility and status

Atlas targets ArchiMate 3.2, but is **not certified as conformant**. Relationship choices use a pinned matrix from Archi; exact notation and formal language conformance still require independent review. The normative C226 specification was not available during the initial implementation. See [rule provenance](fixtures/archi-rules/README.md).

Exchange exports are checked against pinned official XSDs. Passing schema validation does not prove semantic conformance or interoperability. Re-imports into Archi, BlueDolphin and Bizzdesign have not been verified.

An unchanged model can retain its original same-format source. Edited exports rebuild supported content and may omit vendor extensions, multilingual details, image data or styles. The editor asks for acknowledgement when exporting with known limitations. Read [format compatibility](docs/compatibility.md) before using it for production model exchange.

## Cloud storage and MCP

The optional Fastify backend provides authentication, SQLite project storage, scoped OAuth and MCP tools. Cloud uploads require **Save to cloud**. Revision checks detect conflicting edits.

The embedded MCP editor can view, inspect, rename and move model elements, and add application components. It shares the main editor’s diagram components and command validation, but exposes a smaller set of controls.

- [Configuration and environment variables](docs/configuration.md)
- [Connect an MCP client](docs/mcp.md)
- [Deploy, back up and restore](docs/deployment.md)

Deploy one backend instance with persistent local storage. SQLite WAL is not intended for a shared network filesystem or multiple independently scaled backend instances. Production requires HTTPS and a strong session secret. Provider sign-in, email delivery and production hosting require their own deployment checks.

## Development and validation

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

The independent XSD test needs Python 3 and `lxml`. For example, install it in a virtual environment before running the suite:

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install lxml
```

Set `CHROMIUM_PATH` to use an existing Chromium installation. Browser tests use port 5183 and can reuse a running local preview. Builds produce the web app, Node backend and self-contained MCP app.

Validation details and external checks still outstanding are documented in [validation](docs/validation.md).

## Project layout

| Path                  | Responsibility                                      |
| --------------------- | --------------------------------------------------- |
| `apps/web`            | Vue editor, browser persistence and workers         |
| `apps/api`            | Fastify API, authentication, OAuth, SQLite and MCP  |
| `apps/mcp`            | Embedded MCP editor                                 |
| `packages/core`       | Canonical model, commands, history and analysis     |
| `packages/adapters`   | XML/ZIP conversion and schema validation            |
| `packages/processing` | Shared model-processing operations                  |
| `packages/diagram`    | Diagram rendering and notation                      |
| `packages/brand`      | Shared Limosa Atlas branding                        |
| `migrations`          | SQLite migrations                                   |
| `fixtures`, `tests`   | Reference models, pinned rules and automated checks |

See [architecture and responsibility boundaries](docs/architecture.md) before changing shared model behavior.

## Documentation

- [Grouping and nesting](docs/grouping-and-nesting.md)
- [Connector editing and routing](docs/connector-routing.md)
- [Editor feature status](docs/editor-feature-status.md)
- [Implementation backlog](docs/archi-feature-plan.md)
- [Configuration](docs/configuration.md)
- [Deployment and recovery](docs/deployment.md)

## Contributing

Use [GitHub issues](https://github.com/limosa-io/atlas/issues) for bugs and feature proposals. Include reproduction steps and a minimal, anonymized model where possible. Do not attach confidential enterprise models or credentials.

For larger changes, open an issue first. Keep model behavior in the shared packages, add relevant tests, and run type checking and the build before submitting a pull request. UI changes should be checked in the local preview at desktop and mobile sizes. Repository guidance is in [AGENTS.md](AGENTS.md).

## License

Limosa Atlas is available under the [MIT License](LICENSE), copyright © 2026 Limosa.

## Third-party materials

Pinned Archi relationship rules retain their [MIT license](fixtures/archi-rules/LICENSE.txt). Exchange schemas retain their upstream notices; see [schema provenance](fixtures/schema/README.md). The routing dependency `libavoid-js` uses LGPL-2.1; its [license](docs/licenses/libavoid-js-LGPL-2.1.txt) is included. These materials remain subject to their own terms.
