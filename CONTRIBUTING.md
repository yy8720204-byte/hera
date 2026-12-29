# Contributing to Hera AI

Thanks for helping improve Hera AI. This repository is adapted from the MIT-licensed
[stackblitz/bolt.new](https://github.com/stackblitz/bolt.new) codebase; please keep the
original license and [NOTICE](./NOTICE) intact.

## Development workflow

1. Copy `.env.example` to `.env` and configure Firebase (or the Firebase Emulators, see the README).
2. `pnpm install`
3. `pnpm dev`
4. Before opening a PR run `pnpm typecheck`, `pnpm test` and `pnpm build`.

## Guidelines

- Never send provider API keys to the browser or log them. All provider and Firestore access is server-side.
- Do not execute generated project code on the Hera server; it runs in the browser's WebContainer.
- Keep the UI honest: no fake features or simulated deployments. If a capability is not implemented, say so in the UI.
- New AI providers belong in `app/lib/.server/llm/providers.ts` (and the provider picker in `app/types/hera.ts`).
- Add parser or runtime tests when you change the agent protocol or action runner.

## Reporting issues

Open a GitHub issue with reproduction steps, expected vs. actual behavior, and relevant logs
(never include API keys, ID tokens or service account contents).
