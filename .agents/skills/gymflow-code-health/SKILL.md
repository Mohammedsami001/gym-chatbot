---
name: gymflow-code-health
description: >-
  Use this skill to detect and clean up codebase entropy: oversized source
  files, duplicate domain parsers/formatters, dead modules with zero importers,
  unused package dependencies, or documentation/env drift.
---

# GymFlow Continuous Entropy & Documentation Maintenance

Use GymFlow's automated audit scripts to keep code modularity, dependencies, documentation, and `.env.example` synchronized.

## Checks

1. **Code health & dead-code scan**:
   `npm run code-health`
   Runs [`code-health.ts`](../../../scripts/engineering/code-health.ts) to detect:
   - Critical oversized files (`> 800` lines fail) and warning-level large files (`> 500` lines)
   - Duplicate exported helper definitions (`formatCurrency`, `parseGender`, `parseAgeFromText`, `resolveTrialDateTime`, etc.)
   - Dead files under `src/` with zero static importers
   - Unused entries in `package.json` `dependencies` (also supports `--strict-deps`)
2. **Documentation & environment parity check**:
   `npm run docs-check`
   Runs [`docs-check.ts`](../../../scripts/engineering/docs-check.ts) to validate:
   - [`AGENTS.md`](../../../AGENTS.md) stays `<= 120` lines (`<= 105` target) with intact `<!-- BEGIN/END:nextjs-agent-rules -->` markers
   - Zero empty docs and zero broken relative markdown links across `docs/` and `.agents/`
   - Valid [`feature_list.json`](../../../feature_list.json) entries and existing `docs`/`tests` paths
   - Every `process.env.<KEY>` read in `src/` documented in `.env.example`
3. **Production vulnerability audit**:
   `npm audit --omit=dev`
4. **Reference**: [`docs/maintenance/code-health.md`](../../../docs/maintenance/code-health.md) and [`docs/maintenance/documentation-maintenance.md`](../../../docs/maintenance/documentation-maintenance.md).
