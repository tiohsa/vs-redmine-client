# verification

## Purpose
Defines feature verification metadata and the unified JSON-reporting verification CLI (`verify-cli.mjs`) used by `pnpm run verify`.

## File Index
- `feature-map.json`: Maps repository features, entry points, UI selectors, invariants, performance budgets, and check suites.
- `verify-cli.mjs`: Validates `feature-map.json` and runs configured `VERIFY_*_CMD` steps, emitting a structured JSON report.

## Local Rules & Conventions
- Keep `feature-map.json` aligned with contributed commands/views in `../package.json`, ensuring every feature defines non-empty `id` and `entryPoint` strings.
- Resolve `checks` paths from the repository root.
- Run `node verification/verify-cli.mjs --help` for environment variable options (`VERIFY_TYPECHECK_CMD`, `VERIFY_LINT_CMD`, `VERIFY_TEST_CMD`, `VERIFY_E2E_CMD`, `VERIFY_FAIL_FAST`, `VERIFY_STEP_TIMEOUT_MS`).
