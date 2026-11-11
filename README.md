# Ionx

Ionx is a personal AI workspace for conversations, research, and document writing. It combines a Next.js web app, a FastAPI service, Supabase for accounts and durable data, and optional AI and web-search providers.

This guide explains how the pieces fit together and how to run or deploy them. It focuses on the system rather than listing every source file.

## Architecture at a glance

```text
GitHub -- source/deploy trigger* --> Render (runs frontend and backend)

Browser <------> Next.js frontend
   |                    |
   | sign in            | API request + auth tokens
   v                    v
Supabase Auth <----> FastAPI backend -----> Groq (AI models)
                         |  \
                         |   +------------> Tavily (optional web search)
                         |
                         +---------------> Supabase Postgres / Storage
                         |
                         +---------------> ReportLab PDF -> download to browser
```

`*` GitHub is where the source code lives; it is not part of a user's live chat request. A connected Render service can build and deploy from GitHub when changes are pushed, depending on that service's deployment settings.

The frontend and backend are separate applications. The browser talks to both Supabase Auth (for sign-in) and the FastAPI API (for workspace features). The backend talks to Groq, Tavily, and Supabase's data APIs. API keys stay on the backend, not in browser code.

## What each service does

### Browser and Next.js frontend

The frontend provides the chat workspace, sign-in screen, chat history, settings, and message rendering. It sends requests to the backend and displays streamed assistant responses, citations, and document actions. Web Search and Memory are controlled in Settings and are on by default; file upload is shown as a coming-soon placeholder.

The browser uses Supabase's **publishable key** to sign users in. Once signed in, it includes the Supabase access token with backend requests. The frontend also obtains an app session token from the backend's `/api/session` endpoint; the backend requires both tokens for protected API requests.

### FastAPI backend

The backend is the trusted application layer. It validates Supabase access tokens, identifies the signed-in user, and scopes chat, message, cross-chat context, and search operations to that user's email. It coordinates model requests and enabled web searches, streams chat responses to the frontend, and turns document text into a PDF.

The backend uses a Supabase **secret/service-role key** for server-side database operations. This key bypasses Supabase Row Level Security and must never be exposed to the browser.

### Supabase

Supabase provides three related capabilities:

- **Authentication:** email/password accounts and signed-in sessions.
- **PostgreSQL:** profiles, chats, messages, and learned context used when Memory is enabled.
- **Storage:** profile photos in the `profile-photos` bucket.

The schema, indexes, database functions, triggers, and access policies used by Ionx are defined in [`Supabase.sql`](./Supabase.sql). Row Level Security and the backend's verified-user checks help keep user data separated.

The app's theme and several profile display fields are browser-local preferences. Profile photos are uploaded to Supabase Storage.

If Supabase's required tables or credentials are unavailable, the backend can use its local SQLite database at `backend/ionx_local.db` as a fallback. When cloud tables become ready, the backend attempts to copy local records to Supabase. SQLite is useful for local development and fallback operation; it should not be treated as durable storage on an ephemeral hosted service.

### Groq

Groq hosts the language and vision models used to generate assistant responses. The backend sends the prompt, selected model, relevant conversation history, and any enabled context to Groq. Each model has its own response guidance: 120B is tuned for complex reasoning, 27B for practical coding and technical tasks, and 20B for quick lightweight requests. Chat tokens are streamed back through the backend to the browser.

### Tavily

Tavily provides live web results when Web Search is enabled in Settings (on by default). The backend sends the user's query and passes the returned information to the model; citations are also shown in the UI. Search is not an independent database and does not store Ionx chat history.

### PDF generation

To create a PDF, ask for one in the chat and specify a topic or scope (for example, “Make a PDF about the automobile based on this conversation”). The backend uses the current chat history as context, asks the model to focus on the requested topic, and saves the document as an assistant message. That response gets a PDF download action. The backend uses ReportLab to format the message content as a document when the user downloads it.

## How a chat request travels

Opening `/` redirects to `/new`. A new chat remains UI-only until its first message is sent; then the backend creates the conversation and saves the message. The frontend replaces the URL with `/chat/<id>` without a page reload, and the backend generates and saves a concise title after the first assistant response. Leaving `/new` without sending a message creates no conversation.

1. The user signs in through Supabase Auth. Supabase returns an access token that the frontend keeps in the browser's auth session.
2. The frontend requests a backend session token, then sends both tokens with protected API calls.
3. FastAPI checks the backend session token and verifies the Supabase access token with Supabase Auth. The verified identity determines which account's data is accessible.
4. The backend loads recent chat history and, when Memory is enabled, retrieves relevant saved context and past-chat excerpts. If Web Search is enabled, it requests results from Tavily. Both options start enabled and can be turned off in Settings.
5. FastAPI assembles the instructions and context, then streams the request to Groq. The backend forwards response tokens to the browser using Server-Sent Events (SSE).
6. For a saved chat, the first message creates the chat record and is persisted with the final assistant response through the backend. When Memory is enabled, relevant facts may be extracted in the background for future chats.
7. The frontend renders the response and any citations or actions. For a PDF response, the user can request a formatted PDF download.

Temporary chats are held in frontend state until the user chooses to save them. They are not written to the chat database as the conversation happens.

## Main project areas

These are the main responsibilities, not a complete file catalog:

- `frontend/src/app/` — Next.js routes, app shell, and global styles.
- `frontend/src/components/` — chat UI, Markdown rendering, sidebar, and workspace dialogs.
- `frontend/src/lib/` — browser-side Supabase setup and backend API client.
- `frontend/src/types/` — shared TypeScript data shapes.
- `backend/main.py` — FastAPI routes, request validation, auth middleware, and orchestration.
- `backend/database.py` — Supabase data access plus local SQLite fallback.
- `backend/groq_client.py` — Groq chat-completion requests and token streaming.
- `backend/search.py` — Tavily search and citation formatting.
- `backend/memory.py` — cross-chat context retrieval and background memory extraction.
- `backend/pdf_export.py` — Markdown-aware PDF layout and export.
- `backend/tests/` — backend API, database, search, model-client, and PDF tests.
- `run.sh` — starts the local backend and frontend together.

## Run locally

### Requirements

- Python with the packages in [`backend/requirements.txt`](./backend/requirements.txt)
- Node.js and npm
- Supabase project credentials for account sign-in and cloud persistence
- A Groq API key for AI responses
- A Tavily API key if you want live web search

### Configure environment

For the backend, create a root `.env` (or `backend/.env`) with:

```dotenv
SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
SUPABASE_SECRET_KEY=YOUR_SUPABASE_SECRET_KEY
GROQ_API_KEY=YOUR_GROQ_API_KEY
TAVILY_API_KEY=YOUR_TAVILY_API_KEY
FRONTEND_URL=http://localhost:3000
```

The publishable key is used for Supabase Auth configuration; the secret key is for trusted backend data access. Keep the secret key and provider API keys server-side. Do not put them in a `NEXT_PUBLIC_*` variable or commit them to GitHub.

`./run.sh` reads Supabase's URL and publishable key from the backend configuration and passes them to the frontend. If starting the frontend manually, create `frontend/.env.local`:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
NEXT_PUBLIC_BACKEND_URL=http://localhost:8000
```

### Prepare Supabase

1. Run the full [`Supabase.sql`](./Supabase.sql) script in the Supabase SQL Editor to create or update the tables, functions, indexes, triggers, storage bucket, and policies.
2. Enable the Email provider in Supabase Authentication.
3. Set the local site URL and allowed redirect URLs for `http://localhost:3000`.

### Start the app

The simplest option starts both services:

```bash
./run.sh
```

Then open [http://localhost:3000](http://localhost:3000). The backend API is at [http://localhost:8000](http://localhost:8000), with interactive API documentation at [http://localhost:8000/docs](http://localhost:8000/docs).

Alternatively, start each process in a separate terminal:

```bash
cd backend
python -m pip install -r requirements.txt
python -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

```bash
cd frontend
npm install
npm run dev
```

## Deploy with GitHub and Render

GitHub is the source repository and change history. Render runs deployed services; it does not replace Supabase or the AI providers. The app is designed to deploy as separate frontend and backend services. Connect each Render service to the appropriate GitHub repository/branch and configure its build and start commands in the Render dashboard. If automatic deploys are enabled, pushing changes to the configured branch triggers a new deployment.

Configure these values in the Render service environments:

| Service | Variables |
| --- | --- |
| Backend | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `GROQ_API_KEY`, optional `TAVILY_API_KEY`, and `FRONTEND_URL` |
| Frontend | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_BACKEND_URL` |

Set `FRONTEND_URL` to the frontend's exact public origin (scheme and hostname, without a path or trailing slash). Set `NEXT_PUBLIC_BACKEND_URL` to the backend's public origin. These URLs must correspond to the deployed services so CORS and the frontend's API requests work.

`NEXT_PUBLIC_*` values are included in browser-side frontend code. Only use them for public configuration such as the Supabase URL, Supabase publishable key, and backend URL. Never put the Supabase secret/service-role key, Groq key, or Tavily key in the frontend service.

This repository does not include a Render Blueprint or infrastructure-as-code manifest, so service creation and deploy commands are configured in Render. Use a persistent disk or an external database if you intentionally rely on SQLite in a hosted deployment; otherwise use Supabase for durable chat and memory storage.

## Configuration reference

| Variable | Used by | Purpose |
| --- | --- | --- |
| `SUPABASE_URL` | Backend | Supabase project URL. |
| `SUPABASE_PUBLISHABLE_KEY` | Backend | Public project key used where the backend needs a non-secret Supabase key. |
| `SUPABASE_SECRET_KEY` | Backend only | Trusted server-side data access and administrative operations. |
| `GROQ_API_KEY` | Backend only | Authorizes model requests. |
| `TAVILY_API_KEY` | Backend only | Enables optional live web search. |
| `FRONTEND_URL` | Backend | Additional allowed frontend origin for CORS and `/api/session`. |
| `NEXT_PUBLIC_SUPABASE_URL` | Frontend | Supabase project URL for browser auth. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Frontend | Public key for browser auth; not a secret. |
| `NEXT_PUBLIC_BACKEND_URL` | Frontend | Backend API origin; defaults to `http://localhost:8000`. |
| `IONX_USER_EMAIL` | Backend | Fallback account email for local development; verified signed-in identity is used for authenticated requests. |

## Helpful checks

- Backend health and Supabase status: `GET /api/health` (requires app and Supabase auth) and `GET /api/supabase/status`.
- API reference during local development: [http://localhost:8000/docs](http://localhost:8000/docs).
- Backend tests: `cd backend && python -m unittest discover -s tests`.
- Frontend lint: `cd frontend && npm run lint`.
- Frontend production build: `cd frontend && npm run build`.

If cloud data is not appearing, verify the `Supabase.sql` setup, the backend's `SUPABASE_SECRET_KEY`, and the account email used to sign in. If the frontend cannot reach the API after deployment, check `NEXT_PUBLIC_BACKEND_URL` and ensure the backend `FRONTEND_URL` exactly matches the deployed frontend origin.
