# Coding Standards & GymFlow Golden Principles

To prevent AI-generated drift and structural decay, all contributors and agents must follow these written engineering principles alongside mechanical checks in CI (`npm run pr-check`).

## GymFlow Golden Principles
1. **Simplicity Over Unnecessary Abstraction**: Choose the smallest clear solution; do not introduce factories, wrappers, or abstractions merely to satisfy a diagram.
2. **Reuse Before Reimplementing**: Check canonical modules (`src/config/locale.ts`, `src/service/parsers/customer-fields.ts`, `src/service/leads/profile-resolver.ts`, `src/runtime/auth/guards.ts`, `src/lib/conversation/phone.ts`) before writing another parser or helper.
3. **No Duplicate Business Logic**: Customer/lead normalization, phone E.164 parsing, gender/age parsing, date/currency formatting, and priority calculation must live in single canonical modules (`code-health.ts` checks duplicates).
4. **No Unnecessary Runtime Dependencies**: Keep build-only CSS/CLI packages (`tailwindcss`, `shadcn`, `eslint`, `tsx`) strictly in `devDependencies`, never in runtime `dependencies`.
5. **Clear Module Ownership & Layer Boundaries**: Respect `Types -> Config -> Repo -> Service -> Runtime -> UI`. Lower layers never import higher layers (`npm run test:arch` enforces `--strict`).
6. **Small, Focused Modules & Functions**: Avoid monolithic services (`src/service/botsailor/*` keeps submodules `<410` lines) or oversized React components (`_components/` colocated splits under route folders).
7. **Explicit Error Handling**: Never use silent empty catches (`.catch(() => {})`) that mask cryptographic failures, session deletions, or DB failures. Surface explicit structured errors.
8. **Strict Type Safety**: TypeScript `strict: true` is mandatory. Avoid `any` (`@typescript-eslint/no-explicit-any` passes at 0 errors); validate unknown JSON boundaries explicitly.
9. **Validated Environment Variables**: Read `process.env.*` through typed Config modules (`src/config/env.ts`, `src/lib/whatsapp/config.ts`) and document every key in `.env.example` (`npm run docs-check` validates coverage).
10. **Behavior-Driven Test Coverage**: Prioritize meaningful assertions on state invariants (tenant isolation, webhook idempotency, answer history revisions, trial rules) over artificial coverage targets.
11. **Zero Dead Code**: Remove unused components, orphaned JSX, unused props, and unreferenced modules (`npm run code-health` checks for zero-importer `src/` files).
12. **No Undocumented Exceptions**: Any unavoidable architectural boundary exception or suppression requires a written inline justification and tracking entry.

## Framework & Syntax Standards
- **Next.js 16 Dynamic Rendering**: Authenticated App Router pages wrap async content in `<Suspense>` with `await connection()` (`next/server`) so static build analysis remains clean under `cacheComponents: true`.
- **React 19 Hooks Discipline**: Do not mirror props into state synchronously via `useEffect(() => setState(prop), [prop])`; derive state or reset via React render-phase comparison or keys cleanly.
- **UI Styling Utilities**: UI primitives inside `src/components/ui/*` use `cn` cleanly without redundant intermediate wrappers.
- **Formatting**: Consistent LF line endings and TypeScript formatting enforced via `.editorconfig`, `.prettierrc`, and `npm run format:check`.
