<p align="center">
  <img src="apps/web/public/brand/limosa-atlas.svg" alt="Limosa Atlas" width="240" />
</p>

# Limosa Atlas

**The enterprise architect’s workbench.**

Limosa Atlas is a browser-based ArchiMate editor from [Limosa](https://limosa.io). Model your enterprise architecture, explore dependencies and create clear diagrams. Import existing models and export ArchiMate Model Exchange files for import into tools such as Bizzdesign, BlueDolphin and Archi.

Start modeling immediately, without an account. Keep projects local, or save them to the cloud and work with AI assistants through authenticated Model Context Protocol (MCP) tools.

![Limosa Atlas architecture editor](docs/images/editor.png)

## What you can do

Use the [model inventory](docs/model-inventory.md) to edit typed properties, organize folders, review a relationship matrix, build roadmaps and compare updated files.

- Import Exchange XML, Archi models, BlueDolphin ZIPs, Bizzdesign packages, Sparx native XML or Atlas JSON. Atlas JSON and Atlas migration ZIP files require version 3. Try experimental Sparx SQLite and LeanIX Excel imports. See [format limits](docs/compatibility.md). Select **Don’t show me next time** and then **Choose file…** to skip the format guide in this browser. You can still review each model before opening it.
- Build views from shared elements and relationships. Rename an element once and update its occurrences across views.
- Connect elements with guided ArchiMate relationship choices and identify modeling issues with built-in diagnostics.
- Arrange diagrams with automatic layout, editable connector routes, grouping, nesting, notes and images.
- Use undo/redo, copy/paste, duplication, keyboard controls and presentation options.
- Add [UML, generic and DMN views](docs/multi-notation.md) alongside ArchiMate and BPMN.
- Export exchange XML, native Archi models, PowerPoint, HTML, PDF, SVG/PNG and Editor JSON backups. [BizzDesign native export](docs/bizzdesign.md) is experimental.
- Reopen local projects from browser storage, or explicitly upload them for cloud storage and scoped MCP access.

Explore [current features](docs/editor-feature-status.md), [format compatibility](docs/compatibility.md) and [coverage](docs/coverage.md).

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

In VS Code, choose **Tasks → Run Task → Atlas: Start or restart dev server**. The task runs `npm run dev`. Running either again replaces both processes started by that command in this checkout. Stop them with Ctrl+C in the active terminal. If you have an older or standalone server on either port, stop it first.

Vite updates the browser when you save frontend files. `tsx watch` restarts the API when its source or imported modules change. Check [API health through Vite](http://localhost:5183/api/health) to verify both are ready.

The example environment supports local development. Google, Microsoft and SMTP credentials are optional; configure them only when you need sign-in and cloud features. Replace the development session secret before deployment.

## Working with models

Drag an element from **Add elements** onto the canvas, or reuse an existing element from the model navigator. To connect elements, drag between handles or use **Connect**, select two elements and choose a relationship.

Elements belong to the model; views contain occurrences of those elements. Removing an occurrence leaves the model element intact. Deleting an element from the model also affects its relationships and occurrences, which the editor lists before confirmation.

Use **Shift** to select multiple elements, **Ctrl/Cmd+C** and **V** to copy and paste, **Ctrl/Cmd+D** to duplicate, and **Ctrl/Cmd+Z** to undo. Grouping, nesting and routing have dedicated guides linked below.

Export **Editor JSON** to back up your complete project independently of browser storage.

## Present a diagram

Open an ArchiMate view and choose **Edit view → Export PowerPoint slide**. Check the 16∶9 preview, edit or clear the title, and choose **Standard** or **Presentation**. Save the .pptx file to get one slide with a separate title and a high-resolution picture of the entire view. Change the diagram in Atlas and export again to update the picture.

To keep the stronger colors and bolder labels in Atlas, select **Use presentation theme** when adding a view or in **Edit view**. Changing the theme in the export dialog affects only the slide.

## Model exchange

Work with ArchiMate 3.2 concepts and exchange models using standard Model Exchange XML or native Archi files. Export SVG and PNG diagrams for presentations, and Editor JSON for complete editor backups. See [format compatibility](docs/compatibility.md) for format details and tool-specific limitations.

## Cloud storage and MCP

The optional Fastify backend provides authentication, SQLite project storage, scoped OAuth and MCP tools. **Sign in** opens **My designs**. New designs, imported models and editable example copies save automatically to your account. Existing local projects stay on the device until you choose **Save to cloud**. Search and sort projects, switch between the preview grid and list, or rename, duplicate, export and delete a design. The export dialog lets you preview each view without changing the open project. Reopen **Cloud & account** to switch projects, manage MCP access, link sign-in methods or sign out. Signing out leaves the current model on the device and disconnects it from the cloud. Revision checks detect conflicting edits.

The embedded MCP editor can view, inspect, rename and move model elements, and add application components. It shares the main editor’s diagram components and command validation, but exposes a smaller set of controls.

- [Configuration and environment variables](docs/configuration.md)
- [Connect an MCP client](docs/mcp.md)
- [Deploy, back up and restore](docs/deployment.md)

Self-host with one backend instance and persistent SQLite storage. Configure HTTPS and a strong session secret for production; see the deployment guide above.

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
