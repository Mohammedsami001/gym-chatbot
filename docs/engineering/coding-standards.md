# Coding Standards & GymFlow Golden Principles

To prevent AI-generated drift and structural decay, all contributors and agents must follow these written engineering principles alongside mechanical checks in CI.

## GymFlow Golden Principles
1. **Simplicity Over Unnecessary Abstraction**: Choose the smallest clear solution; do not introduce factories, wrappers, or abstractions merely to satisfy a diagram.
2. **Reuse Before Reimplementing**: Check `src/lib/` helpers (`phone.ts`, `question-flow.ts`, `guards.ts`) before writing another parser or helper.
3. **No Duplicate Business Logic**: Customer/lead normalization, phone E.164 parsing, gender/age parsing, date formatting, and priority calculation must live in single canonical modules.
4. **No Unnecessary Runtime Dependencies**: Keep build-only CSS/CLI packages (`tailwindcss`, `shadcn`, `eslint`, `tsx`) strictly in `devDependencies`, never in runtime `dependencies`.
5. **Clear Module Ownership & Layer Boundaries**: Respect `Types -> Config -> Repo -> Service -> Runtime -> UI`. Lower layers never import higher layers.
6. **Small, Focused Modules & Functions**: Avoid monolithic >500-line services (`botsailor/service.ts` is queued for decomposition) or >500-line React components (`ChatbotSetupManager.tsx`, `ClientsTable.tsx`). Split cohesive concerns cleanly.
7. **Explicit Error Handling**: Never use silent empty catches (`.catch(() => {})`) that mask cryptographic failures, session deletions, or DB failures. Surface explicit structured errors.
8. **Strict Type Safety**: TypeScript `strict: true` is mandatory. Avoid `any` (`@typescript-eslint/no-explicit-any` must pass cleanly); validate unknown JSON boundaries explicitly.
9. **Validated Environment Variables**: Read `process.env.*` through typed Config modules with clear startup/runtime validation; never inline secret fallbacks in production code or test scripts.
10. **Behavior-Driven Test Coverage**: Prioritize meaningful assertions on state invariants (tenant isolation, webhook idempotency, answer history revisions, trial rules) over artificial coverage targets.
11. **Zero Dead Code**: Remove unused components, orphaned redirected pages' JSX, unused props, and dead imports instead of leaving them unreferenced.
12. **No Undocumented Exceptions**: Any unavoidable architectural boundary exception or suppression requires a written inline justification and tracking entry.

## Framework & Syntax Standards
- **Next.js 16 Dynamic Rendering**: Authenticated App Router pages wrap async content in `<Suspense>` with `await connection()` (`next/server`) so static build analysis remains clean under `cacheComponents: true`.
- **React 19 Hooks Discipline**: Do not mirror props into state synchronously via `useEffect(() => setState(prop), [prop])` (`react-hooks/set-state-in-effect` ESLint error in `ClientsTable.tsx:183`); derive state or key components cleanly.
- **UI Styling Utilities**: Use `cn` from `@/lib/utils` (`shadcn-ui/cn`) consistently inside `src/components/ui/*`.
- **Formatting**: Consistent LF line endings and TypeScript formatting (Prettier configuration scheduled for Stage 2A).
