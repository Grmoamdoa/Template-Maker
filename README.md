# Template Maker

Local-first desktop web app for building template layouts and exporting to PNG/PDF, with E-ink preview support planned in v1.

## Current Status

- Step 1 complete: scope, constraints, acceptance criteria, and definition of done are documented in `/docs`.
- Step 2 complete: project foundation, app shell, module boundaries, tooling, and smoke tests are implemented.
- Step 3 complete: schema validation, migration pipeline, and deterministic document round-trip are implemented.
- Step 4 complete: interactive canvas, selection/multi-select transforms, snapping guides, and undo/redo are implemented.
- Step 5 complete: content tools (text/shapes/images), inspector editing, image asset storage limits, and delete via toolbar/keyboard are implemented.
- Step 6 complete: canvas sizing presets, unit conversion, and DPI mapping behavior are implemented.
- Step 7 complete: local `New/Open/Save`, template library management, and `.tmpl.json` import/export are implemented.
- Step 8 complete: PNG/PDF export pipeline, export settings modal, PDF page presets, fit behavior, and multi-format export are implemented.
- Step 9 complete: E-ink grayscale preview, small-text and low-contrast readability warnings, and non-destructive preview behavior are implemented.
- Next active milestone: Step 10 (quality, testing, release hardening, and final v1 validation).

## Tech Stack

- Vite + React + TypeScript
- Zustand + Immer for editor state
- Zod for schema validation
- IndexedDB (`idb`) for local persistence
- `pdf-lib` for PDF export pipeline
- Vitest + Testing Library + Playwright for testing

## Project Structure

- `src/app`: app shell and top-level layout
- `src/editor`: editor UI sections and interaction surface
- `src/model`: document types and schema evolution
- `src/store`: Zustand store slices
- `src/persistence`: IndexedDB and file transfer helpers
- `src/export`: PNG/PDF export pipeline and mapping helpers
- `src/preview`: grayscale/e-ink preview helpers
- `src/tests`: unit and e2e tests

## Commands

- `pnpm dev`: start local dev server
- `pnpm build`: typecheck and create production build
- `pnpm preview`: serve production build
- `pnpm typecheck`: run strict TypeScript checks
- `pnpm lint`: run ESLint and Prettier check
- `pnpm lint:fix`: auto-fix lint and format issues
- `pnpm test`: run unit tests
- `pnpm test:e2e`: run Playwright smoke test

## Planning Docs

- `/template_builder_plan.txt`: full implementation roadmap
- `/docs/v1-scope.md`: v1 in-scope, out-of-scope, deferred
- `/docs/v1-acceptance.md`: measurable acceptance criteria
- `/docs/v1-constraints.md`: product and delivery constraints
- `/docs/v1-dod.md`: v1 definition of done checklist
