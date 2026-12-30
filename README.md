# Hera AI

Hera AI is a self-hosted, bring-your-own-key (BYOK) AI full-stack app builder by Launchpad Labs Inc.
Describe an app in chat and Hera writes the files, runs commands in an in-browser WebContainer,
shows a live preview, and lets you inspect the terminal and every action the agent took.

It is adapted from the MIT-licensed [Bolt.new](https://github.com/stackblitz/bolt.new) codebase
(see [NOTICE](./NOTICE) and [LICENSE](./LICENSE)). The original Bolt engine, parser, WebContainers
integration, filesystem, terminal and preview are preserved; the branding, backend, authentication
and provider layer are new.

## Features

- **Bring your own AI keys** — OpenAI, Anthropic, Google Gemini, Groq, OpenRouter and Ollama (local or remote). Keys are stored server-side encrypted with AES-256-GCM and are never sent to the browser.
- **Real agent loop** — the model can write files, run shell commands, delete/read/search files. Command output, read results and search results are sent back automatically (up to 3 auto-feedback rounds) so the agent can fix its own errors.
- **In-browser workspace** — CodeMirror code viewer, live preview, xterm terminal, and an Agent log that records every action, its status and output.
- **Accounts** — Firebase Authentication (email/password) and Firestore for projects, files, chat history, providers and usage. Admin users can manage roles.
- **Projects** — create, rename, configure provider/model per project, load the saved workspace back on return, and download a real ZIP export of the project files.
- **Usage log** — every AI call records provider, model, token counts, duration and status.
- **Prompt enhancer** — rewrite a rough prompt into a detailed spec using your configured provider.
- **Sound deployment story** — there is no fake deploy. The Export page downloads a ZIP and clearly states that no hosting provider is connected.

## Requirements

- Node.js 20.12+ (tested on Node 24) and pnpm 9
- A browser with WebContainers support (Chromium-based desktop browsers; WebContainers requires cross-origin isolation headers, which the included Vite dev server sets)
- A Firebase project with **Authentication (Email/Password)** and **Firestore** enabled, plus a service account for the server
- Optional: Java 25+ for running the Firebase Emulators locally (required by firebase-tools 16 / the Firestore emulator)

## Setup

```bash
cp .env.example .env    # fill in the values below
pnpm install
pnpm dev                # http://localhost:5173
```

### Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID` | Client (build-time) | Firebase Web SDK config from Firebase Console → Project settings → Your apps. These are public identifiers. |
| `VITE_FIREBASE_AUTH_EMULATOR_URL` | Client (optional) | Point the client Auth SDK at the Auth emulator (e.g. `http://127.0.0.1:9099`). |
| `FIREBASE_SERVICE_ACCOUNT_JSON` or `FIREBASE_SERVICE_ACCOUNT_BASE64` or `GOOGLE_APPLICATION_CREDENTIALS` | Server | Firebase Admin credentials used to verify ID tokens and read/write Firestore. **Keep secret.** |
| `FIREBASE_PROJECT_ID` / `VITE_FIREBASE_PROJECT_ID` | Server | Project id (required in emulator mode). |
| `HERA_ENCRYPTION_KEY` | Server | 32-byte key (64 hex chars, base64, or a passphrase that is hashed) used to encrypt provider API keys. **Changing it invalidates saved provider keys.** Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. |
| `HERA_ADMIN_EMAILS` | Server (optional) | Comma-separated emails that are always admins. Users can also be promoted to admin in Firestore (`users/{uid}.role = "admin"`) or from the Admin page. |
| `HERA_OLLAMA_ALLOWED_HOSTS` | Server (optional) | Comma-separated extra hostnames the server may call for Ollama. Localhost hosts are allowed by default; this prevents arbitrary SSRF. |
| `HERA_PUBLIC_URL` | Server (optional) | Public URL used for OpenRouter attribution headers and prompts. |
| `HERA_MAX_TOKENS` | Server (optional) | Max output tokens requested from providers (default 8000). |

`.env` is loaded automatically by the server entry when present (Node >= 20.12); environment variables set by the host take precedence.

All Firestore access happens through the server using the Admin SDK. `firestore.rules` denies all
direct client reads/writes; deploy it with `firebase deploy --only firestore:rules` or copy it into the
Firebase console.

### Firebase setup (production)

1. Create a Firebase project and a Web app; copy the web config into the `VITE_FIREBASE_*` variables.
2. Enable **Authentication → Sign-in method → Email/Password**.
3. Create a **Firestore Database** (production mode) and publish `firestore.rules` (and the indexes in `firestore.indexes.json`).
4. Create a service account (Project settings → Service accounts → Generate new private key) and put the JSON into `FIREBASE_SERVICE_ACCOUNT_JSON` or `FIREBASE_SERVICE_ACCOUNT_BASE64`.
5. Set `HERA_ENCRYPTION_KEY` and `HERA_ADMIN_EMAILS` (your own email, or promote yourself later).
6. `pnpm build && pnpm start` (serves on `PORT`, default 3000).

### Local development with the Firebase Emulators

No real Firebase project is needed for local testing:

```bash
pnpm emulators          # starts Auth (:9099) and Firestore (:8080) emulators (requires Java 25+)
```

If your default `java` is older than 25, point `JAVA_HOME` at a JDK 25 installation for the
emulator command, e.g. `JAVA_HOME=/path/to/jdk-25 pnpm emulators`.

Then in `.env`:

```bash
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
FIREBASE_PROJECT_ID=hera-ai-local
VITE_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099
VITE_FIREBASE_API_KEY=fake-api-key
VITE_FIREBASE_PROJECT_ID=hera-ai-local
VITE_FIREBASE_APP_ID=1:1234567890:web:local
HERA_ENCRYPTION_KEY=<64 hex chars>
```

Create users through the signup page (or the Auth emulator REST API).

## Using Hera

1. Sign up at `/signup` (or sign in).
2. Go to **Providers**, pick a provider, paste your API key (or set the Ollama base URL), and save. Use **Refresh models** to fetch the model list and set a default model.
3. Create a project from the **Dashboard**. The workspace lets you pick the provider/model for that project in the top bar.
4. Chat. The agent writes files and runs commands; watch progress in the **Agent log** and **Terminal** tabs, and the preview updates automatically.
5. Every change is saved to Firestore shortly after it settles. Returning to the project reloads the files and chat history without re-running past actions.
6. **Export** downloads a ZIP of the saved project files. Deployment to a hosting provider is not included; the page says so explicitly.

## Provider notes

- API keys are encrypted at rest with AES-256-GCM (`v1.<iv>.<tag>.<ciphertext>`), decrypted only in the server process for the duration of an upstream request, and never serialized to the client. Error messages are redacted.
- Provider calls are made from the Hera server. If you self-host publicly, put the app behind HTTPS and restrict who can sign up, since each user supplies their own keys.
- Ollama base URLs must be `http(s)` and target localhost/`host.docker.internal` or a hostname listed in `HERA_OLLAMA_ALLOWED_HOSTS`.
- Usage/token counts depend on what each provider reports; Ollama streams typically do not report token usage.

## Architecture

- Remix (Node) + Vite + React, UnoCSS/Tailwind-style design tokens, Nano Stores for state.
- `app/routes/api.*.ts` — authenticated JSON endpoints (chat streaming, enhancer, providers, projects, files, messages, export, me, usage, admin). The `/api/chat` endpoint streams AI SDK v3 data-stream lines and logs usage.
- `app/lib/.server/` — server-only code: Firebase Admin, AES-GCM crypto, Firestore data layer, rate limiting, provider adapters, streaming and system prompts.
- `app/lib/runtime/message-parser.ts` — streaming parser for `<heraArtifact>` / `<heraAction>` (also accepts legacy `boltArtifact` / `boltAction` tags). Action types: `file`, `shell`, `delete`, `read`, `search`.
- `app/lib/runtime/action-runner.ts` + `app/lib/stores/workbench.ts` — executes actions in the WebContainer, tracks status/logs, collects feedback, persists files.
- WebContainers runs entirely in the browser; generated code is never executed on the Hera server.

## Scripts

| Script | Description |
| --- | --- |
| `pnpm dev` | Start the Remix dev server |
| `pnpm build` | Production build |
| `pnpm start` | Serve the production build (`remix-serve`) |
| `pnpm typecheck` | TypeScript check |
| `pnpm test` | Vitest unit tests |
| `pnpm emulators` | Start Firebase Auth + Firestore emulators (requires Java 25+) |
| `pnpm mock:ollama` | Start a local mock Ollama provider for testing |
| `pnpm test:e2e` | Run the end-to-end API checks (needs emulators, mock Ollama and the server running) |

## Testing status

Verified locally on 2026-12-29 against the Firebase Auth/Firestore Emulators and the bundled mock
Ollama provider (`scripts/mock-ollama.mjs`):

- `pnpm typecheck` passes.
- `pnpm test` passes — 26/26 streaming-parser tests (Hera tags, legacy Bolt tags, file/shell/delete/read/search actions, chunk boundaries).
- `pnpm build` succeeds and `pnpm start` serves the production build; `pnpm dev` also starts and renders all pages.
- `pnpm test:e2e` passes — 62/62 checks against both the production server and the dev server, covering: unauthenticated/401 handling, profile creation, `HERA_ADMIN_EMAILS` admin recognition, provider validation, AES-256-GCM key storage in Firestore, secret redaction, SSRF rejection for Ollama hosts, model refresh, defaults, per-user isolation, project/file/message CRUD, ZIP export contents, data-stream chat (success, upstream 401, mid-stream error), agent-feedback follow-up turns, prompt enhancer, usage logging (tokens/status), profile updates, admin list/promote/demote/self-demote guard, provider deletion clearing project overrides, cascade project deletion, and server-rendered smoke checks for all pages.
- `/projects/:id` (workspace) also returns HTTP 200 during SSR smoke testing.

Verified on 2026-12-30 against the **real Firebase project** (`heraai-b44c6`) with an Admin SDK
service account and real admin/regular user tokens (17/17 checks): admin role vs regular user RBAC,
`/api/admin` 403 for non-admins, real aggregate overview stats, skills CRUD + per-user isolation,
maintenance-mode enforcement on `/api/chat`, admin suspend/reactivate enforcement (403 while
suspended), and admin activity logging.

Implemented pages: landing, pricing (Normal 99 Tk / Premium 199 Tk / Ascend 299 Tk — payment coming
soon), login/signup (email+password and Firebase Google sign-in), dashboard, workspace, providers,
connectors, skills library, account, usage, admin dashboard. Features not implemented in the
self-hosted core are labelled **Coming soon** (hosting deploy, external SaaS connectors, Figma
import, voice input, file attachments) rather than shown as fake buttons.

Not yet verified on this machine:
WebContainer boot, live preview, terminal interaction, client-side streaming rendering and the
automatic agent feedback loop in a real browser, and chat completions with real provider API keys
(all provider code was exercised through the mock Ollama provider). Mobile browsers use the built-in
virtual filesystem fallback so chat, file editing, persistence and ZIP export still work; desktop
Chrome/Edge is required for the WebContainer sandbox.

## Launch checklist

The app is ready for a real Firebase project. Remaining items before the Jan 1, 2027 launch:

1. Create a real Firebase project and add the web app config to `.env` (`VITE_FIREBASE_*`).
2. Provide server credentials: either `FIREBASE_SERVICE_ACCOUNT_JSON` or `FIREBASE_SERVICE_ACCOUNT` with `GOOGLE_APPLICATION_CREDENTIALS`, plus `HERA_ENCRYPTION_KEY`.
3. Configure an admin email in `HERA_ADMIN_EMAILS` (or set a user's role to `admin`).
4. Run `pnpm build`, then start the server: `pnpm start` (or `PORT=... node_modules/.bin/remix-serve ./build/server/index.js`).
5. Verify in a real browser: signup/login, workspace, WebContainer boot, preview, terminal, client-side streaming and the automatic agent feedback loop.
6. Verify chat/enhancer against real providers (OpenAI, Anthropic, Gemini, Groq, OpenRouter, hosted Ollama).

The repository is pushed to `https://github.com/yy8720204-byte/hera`.

## License

MIT. Original Bolt.new code Copyright (c) 2024 StackBlitz, Inc. See [LICENSE](./LICENSE) and [NOTICE](./NOTICE).
