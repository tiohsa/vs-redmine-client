# AGENTS.md

Repository operating instructions for AI coding agents and developers. Keep this file concise (<100 lines); detailed rules live in `agents/rules/`.

## 1. Architecture & Directory Map

- **Mode:** `BROWNFIELD_RATCHET` (VS Code extension `redmine-client`: TypeScript 5.9 strict, pnpm, webpack 5, ESLint 9, dependency-cruiser, ast-grep).
- **Dependency Rule (`->` = may import from):** `src/layers/<runtime>/entry-points -> src/layers/<runtime>/features/<id> -> src/contracts & src/packages/framework-core`
- **Key Paths:**
  - `src/layers/extension-host/features/<id>/` & `src/layers/webview/features/<id>/`: Feature modules. Import only through public `index.ts`; cross-layer imports and imports into `*/internal/*` or legacy `src/` are forbidden by `.dependency-cruiser.cjs`.
  - `src/layers/<runtime>/entry-points/`: Inbound command/view entry points.
  - `src/contracts/`: Pure cross-runtime schemas/DTOs (zero implementation imports).
  - `src/packages/framework-core/`: Shared runtime wrappers (e.g., `scheduleTask` timer wrapper; zero layer/legacy imports).
  - `src/app/`, `src/commands/`, `src/config/`, `src/dashboard/`, `src/redmine/`, `src/utils/`, `src/views/`: Legacy brownfield modules (preserve stability; migrate incrementally into `src/layers/`).
  - `rules/`, `rule-tests/`, `sgconfig.yml`: Declarative `ast-grep` rules & unit tests (timers, `console.*`, suppressions, hollow assertions, bare `assert.rejects`/`assert.throws`, `waitForTimeout`, XPath).
  - `scripts/check-test-guardrails.mjs`, `.githooks/pre-commit`: Dependency-free two-layer test guardrail checker and pre-commit hook.
  - `verification/`: `feature-map.json` and `verify-cli.mjs` (`node verification/verify-cli.mjs --help`).
- **Feature Reference:** Inspect `src/layers/extension-host/features/delete-redmine-items/` (and `reference-example/`) before creating a new feature or test—do not copy legacy patterns.

## 2. Active Rules (`agents/rules/`)

- `agents/rules/project-invariants.md` — Read before editing Dashboard, auth/network, offline sync, or persistence code (and for docs/language policy).
- `agents/rules/testing-anti-patterns.md` — Read when writing or modifying Mocha / `@vscode/test-cli` tests.
- `agents/rules/logging-and-secrets.md` — Read when adding logging, external I/O, or secret/config handling.

## 3. Standard Development & Testing Workflow

1. **Confirm Acceptance Criteria First:** Confirm `docs/README.md` / `SPEC.md` and task acceptance criteria before editing. Update authoritative specs and `verification/feature-map.json` when behavior or commands/views change.
2. **Implement Within Boundaries:** Keep feature changes colocated in a single feature directory (`index.ts` public API, `internal/` private helpers, 1 top-level implementation class per file). Prefer `ast-grep run` for syntax-aware searches and `ast-grep scan` to check project rules. Never add file-level suppression directives (`eslint-disable`, `@ts-ignore`, `@ts-nocheck`, bare `@ts-expect-error`); inline rule-scoped suppressions require a reason comment and are allowed only on external-SDK/generated boundaries.
3. **Write Behavior-Driven Tests (`agents/rules/testing-anti-patterns.md`):**
   - Test public entry points (`index.ts`), never `internal/*`.
   - Mock only external I/O boundaries (Redmine HTTP, VS Code APIs, FS, clock).
   - Assert concrete outputs, state transitions, and specific errors (`assert.deepStrictEqual`, typed/message `assert.rejects`).
   - Cover boundary/failure cases from acceptance criteria; confirm new tests fail when breaking the target behavior.
4. **Run Unified Verification Command:**
   ```bash
   pnpm run verify
   ```
   Also run `pnpm test` (or `xvfb-run -a pnpm test` on headless Linux) and `pnpm run test:dashboard-ui` when Extension Host or Dashboard UI behavior changes.

## 4. Continuous Hardening (Three-Strike Rule)

- If a review or verification failure repeats **3 or more times**, promote it into ESLint, `.dependency-cruiser.cjs`, an `ast-grep` rule (`rules/*.yml` + `rule-tests/*-test.yml`), or a wrapper in `src/packages/framework-core/`.
- Never weaken `.dependency-cruiser.cjs`, `eslint.config.mjs`, `sgconfig.yml`, `rules/`, `rule-tests/`, `agents/rules/`, or `verification/` without explicit human approval.
