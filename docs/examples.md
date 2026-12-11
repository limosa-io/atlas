# Example catalog

The bundled catalog in `packages/examples` provides 20 original fictional teaching
models grounded in published architecture patterns and realistic organizational
scenarios. Every model has its own element mix, relationships, opening layout,
exercise and source explanation. None uses the former shared service-stack scaffold.
There are 9–13 elements per model and 41 views in total. Opening diagrams include
branching processes, application landscapes, deployment mappings, event pipelines,
capability maps, motivation and migration roadmaps. Elements retain their identity
across occurrences in different views.

| Example | Main subject |
| --- | --- |
| Customer support | Routine resolution and specialist escalation |
| Online shop | Payment authorization and queued fulfillment |
| Employee onboarding | Parallel preparation and access approval |
| University open day | Visitor services and shared registration |
| Application landscape | Divisional systems and shared information |
| Web application hosting | Artifacts, hosts, queue and storage |
| Insurance claims | Coverage assessment, settlement and rejection |
| Manufacturing operations | Equipment and material transformation |
| Hospital appointments | Availability, responses, booking and encounter |
| Municipal permits | Role handovers and decision evidence |
| Retail fulfillment | Stock reservation through carrier handover |
| Logistics tracking | Event history and a rebuildable projection |
| Banking customer onboarding | Evidence, review and account activation |
| Identity and access management | Provisioning, revocation and reviews |
| Analytics platform | Raw events, curated facts and reporting |
| Event-driven integration | Independent consumers and retries |
| Cloud migration | Coexistence, releases and retirement |
| Application rationalization | Capability coverage and consolidation |
| Security improvement | Policy decision and enforcement |
| Sustainable manufacturing | Recovery strategy and physical operations |

## Sources and interpretation

Reviewed on 2026-12-10:

- [ArchiModels archive](https://github.com/archimatetool/ArchiModels/tree/25178740cade4d74b5bb983e75b70923c183c39a): the ArchiSurance, ArchiMetal and OpenDay XML payloads were retrieved and inspected. These supply domain and modeling examples, not current 3.2 semantic authority. Support and municipal-permit models are original exercises using the same business concept distinctions; they are not published case studies.
- [Microsoft Web-Queue-Worker](https://learn.microsoft.com/en-us/azure/architecture/guide/architecture-styles/web-queue-worker): asynchronous processing and independent web/worker responsibilities. Checkout, warehouse operations, fan-out and retry details are original scenario extensions.
- [Microsoft Event Sourcing](https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing): event history and derived read models, applied to parcel tracking and analytics.
- [Microsoft Strangler Fig](https://learn.microsoft.com/en-us/azure/architecture/patterns/strangler-fig): incremental replacement through a routing facade. The cloud placement and project roadmap are illustrative additions.
- [HL7 FHIR R5 Appointment](https://www.hl7.org/fhir/appointment.html): availability, participant responses and planned bookings. The model preserves the distinction between an appointment and an actual encounter; it is not an implemented FHIR integration.
- [NIST SP 800-207](https://www.nist.gov/publications/zero-trust-architecture): policy engine, administrator and enforcement point. HR, banking and governance workflows are original contextual exercises, not NIST-prescribed processes or compliance guidance.

The gallery shows the specific source and adaptation explanation for each example.
Exports retain this explanation in model properties. No third-party model XML,
prose or diagram geometry is redistributed. Names, processes and relationships
are simplified teaching interpretations, not representations of deployed systems.

The [official ArchiMate publication](https://pubs.opengroup.org/architecture/archimate32-doc/)
and its earlier relationship chapter could not be accessed through the research
tool during this change. Relationship legality is checked against the pinned
internal matrix. Semantic interpretations remain unverified against the full
3.2 specification; no formal conformance or vendor interoperability is claimed.
Process branches show dependencies and alternatives, not executable workflow
conditions or parallel-join semantics. Association labels describe context without
claiming a stronger dependency.

## Lifecycle and validation

The gallery supports search, difficulty and topic filters, previews from the shared
renderer, and independent editable copies. Opening awaits local persistence and
connector routing, then replaces the workspace and detaches cloud synchronization.
Catalog metadata is frozen and factories return fresh data.

Tests check independent instances, valid relationships, complete element and
relationship view coverage, non-overlapping nodes, and distinct typed opening
architectures. Exchange and Archi round-trips preserve element identities,
relationship endpoints and occurrence geometry. The Exchange exports pass pinned
XSD validation except sustainable manufacturing: its ValueStream concept remains
unsupported by the pinned schema, and the gallery explicitly identifies that limit.
See also `coverage.md` and `compatibility.md`.

Validation on 2026-12-10: typecheck and production build passed, four catalog tests
passed, and six desktop/mobile browser tests passed, including opening all twenty
models on both viewport sizes. Representative diagram and gallery screenshots
were inspected. Browser tests use the current local Vite preview.
