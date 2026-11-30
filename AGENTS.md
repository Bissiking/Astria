<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project Context & Stack
- **Framework:** Next.js 16 (App Router only, `app/` directory). Never use Pages Router (`pages/`).
- **Language:** TypeScript (strict mode). Always type props, Server Actions, and API responses properly.
- **Styling:** Tailwind CSS + `next/font` (Geist).
- **Package Manager:** [npm / pnpm / bun — garde celui que tu utilises]

## Coding Conventions & Best Practices
- **Server vs Client:** Default to React Server Components (RSC). Only add `"use client"` at the top of leaf components that strictly require hooks (`useState`, `useEffect`) or browser events.
- **Next.js 16 Specifics:** Use `proxy.ts` instead of deprecated `middleware.ts`. Always `await` dynamic APIs (`params`, `searchParams`, `cookies()`, `headers()`).
- **Data & Mutations:** Prefer Server Components for data fetching and Server Actions for mutations.
- **File Organization:** Keep components modular, small, and reusable. Place shared UI components in `components/` and utilities in `lib/`.

## Agent Workflow (OpenCode)
- Before modifying existing files, read them completely to preserve existing imports and types.
- After making changes, run `npm run build` or `npx tsc --noEmit` (adjust to your package manager) if needed to verify there are no TypeScript or build errors.
- Keep explanations concise and respond in French.
