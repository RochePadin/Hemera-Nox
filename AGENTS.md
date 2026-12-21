# Working on Hemera Nox

Preserve **Fragrance Beyond Time.** and the Celestial Luxury identity of this English-language Philippine fragrance house and curated store.

## Local workspace

**Run `.\scripts\local.ps1` from the project root in each new PowerShell session before pnpm, tests, browser work or reports.** Keep temporary files, profiles and reports under the ignored `.local` on D. Follow the [local workflow](docs/Architecture.md#local-workflow) for setup, test filters, Git hooks and visual reports. Run checks sequentially.

- Use only the project PostgreSQL cluster on `127.0.0.1:55432` and the isolated `hemera_nox_test` for automated tests. Leave the system service and other projects alone. Never reset a user's database to fix a migration.
- Protect `.local` and `.env.local`. Redact sensitive output. Keep credentials, compiled artifacts, dumps, private Postman environments and personal information out of Git. No machine-wide configuration changes. Only publish, push or deploy on explicit request.

## Before editing

1. Start with [Architecture essentials](docs/Architecture%20essentials.md) and the affected [PRD acceptance checks](docs/PRD.md#mvp-requirements-and-acceptance). Consult [Architecture](docs/Architecture.md) for boundaries, schema and algorithms. Read the [REST contract](docs/API-Documentation.md) and [security guidelines](docs/Security-Guidelines.md) before changing data, access, browser requests or persistence.
2. Inspect the working tree, conventions, callers, tests, fixtures and generated artifacts. Preserve unrelated changes. State the intended behavior and verification. Reproduce bugs before fixing them.
3. Follow the latest user decision and owning document. Clarify unresolved scope, permission, destructive data or public contract changes before proceeding. Update affected documents together.

## Implementation

- Edit files directly. Reuse existing helpers and make focused changes. Follow the [project layout](docs/Architecture.md#intended-project-layout), strict TypeScript, ESLint and Prettier. Validate unknown values. Avoid `any`, unchecked assertions and suppressed diagnostics.
- Use pnpm and one lockfile. Before adding a dependency, check [compatibility](docs/Architecture.md#technology-and-compatibility), engines, peers, installation and license. Document why it is needed. Keep the demo runnable without paid services, Docker, Blender or a second app server.
- Keep one Next.js app. Default to Server Components. Follow [page and browser boundaries](docs/Architecture.md#pages-data-and-rendering) for client state, identity changes and shared v1 requests.
- For storefront or admin UI, follow the [brand and typography](docs/PRD.md#identity-and-experience), [visual stack](docs/Architecture.md#technology-and-compatibility) and [accessibility and layout checks](docs/PRD.md#quality-bar). For assets and animation, own the [complete 3D workflow](docs/Architecture.md#3d-delivery) including provenance, fallback and measurements.
- Enforce validation, origin, role and ownership checks on the server. Keep HTTP in handlers, decisions and transactions in services, and parameterized Drizzle queries in repositories. Review migrations, foreign keys, indexes and rollback. Follow the [commerce rules](docs/Architecture.md#consistency-and-business-rules) and keep checkout card-free.
- Keep DTOs, the [operation registry](docs/Architecture.md#operation-registry), OpenAPI, Scalar, examples, Postman and consumers synchronized. Log only allowed metadata.

## Verification and handoff

Add regression coverage for nontrivial behavior. Run focused checks first, then the affected [release gates](docs/Architecture.md#verification-and-release-gates). Use `pnpm check` for lint, types and unit tests, `pnpm check:full` for the full automated suite and `pnpm test:visual` for responsive commerce reports. Check documentation links and examples after edits.

Review the diff and report files changed, behavior, evidence, remaining risks and any checks still unconfirmed.
