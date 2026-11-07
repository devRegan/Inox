# Ionx AI Platform (NexusAI Workspace)

**Ionx** is a full-stack AI workspace with dark and light themes. It combines Groq inference, real-time web intelligence via Tavily, image understanding, and persistent cross-chat memory powered by Supabase (PostgreSQL).

---

## ⚡ Tech Stack & Architecture

- **AI Backend**: Python (FastAPI), Server-Sent Events (SSE) token streaming.
- **AI Models (Groq)**: `openai/gpt-oss-120b` (Flagship 120B reasoning), `qwen/qwen3.8-27b` (High-efficiency 27B), and `openai/gpt-oss-20b`.
- **Image Understanding**: Attach PNG, JPEG, or WebP images up to 5 MB; image prompts use Groq's Qwen 3.8 27B vision model. The uploaded image is sent for analysis but is not stored in chat history.
- **AI Document Creation**: Generate a document from a prompt with the configured Groq model, preview and adjust its title, then download a formatted PDF.
- **Live Web Intelligence**: Tavily Search API with autonomous query extraction, source citation cards, and clickable markdown links.
- **Cross-Chat Memory & RAG**: Supabase PostgreSQL with full-text search indexing, retaining user facts, project context, and preferences across sessions.
- **Frontend**: Next.js (App Router, React 19, TypeScript), Tailwind CSS, Lucide icons, locally hosted Material Symbols, `react-markdown` with GFM and syntax-highlighted code blocks with 1-click copy.
- **Accounts**: Supabase email/password sign-in, with account profile photos and editable workspace preferences.
- **Branding**: Ionx identity icon (`frontend/public/icons/Ionx.png`).

---

## 📁 Project Structure

```
Inox/
├── .env                  # Live API keys (Supabase, Groq, Tavily)
├── Supabase.sql          # Complete PostgreSQL schema (tables, RLS, indexes, procedures)
├── run.sh                # 1-click startup script for both Backend and Frontend
├── backend/
│   ├── config.py         # Configuration and model definitions
│   ├── database.py       # Supabase REST client with local fallback storage
│   ├── groq_client.py    # Groq SSE streaming client & dynamic prompt synthesis
│   ├── memory.py         # Cross-chat memory RAG & continuous background learner
│   ├── search.py         # Tavily real-time web search and citation formatter
│   ├── main.py           # FastAPI server and streaming endpoints
│   └── requirements.txt  # Python backend dependencies
└── frontend/
    ├── public/
    │   └── icons/       # Brand asset, local UI icons, and Material Symbols font
    ├── assets/
    │   └── licenses/    # Third-party icon licenses
    └── src/
        ├── app/          # Next.js App Router (page.tsx, layout.tsx, globals.css)
        ├── components/   # Sidebar, ChatArea, MarkdownRenderer, MemoryModal, SupabaseModal
        ├── lib/          # API client
        └── types/        # TypeScript interfaces
```

---

## 🚀 Quick Start

### 1. One-Click Launch

Run the startup runner from the project root:

```bash
./run.sh
```

This will launch:
- **FastAPI Backend**: [http://localhost:8000](http://localhost:8000) (Interactive Swagger Docs: [http://localhost:8000/docs](http://localhost:8000/docs))
- **Next.js Frontend**: [http://localhost:3000](http://localhost:3000)

### Or Run Manually:

**Backend:**
```bash
cd backend
../ionx/bin/uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

**Frontend:**
```bash
cd frontend
npm run dev
```

When using `./run.sh`, the frontend automatically receives the public Supabase URL and publishable key from the root `.env`. For manual frontend startup, create `frontend/.env.local` with:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

Use the project's publishable key only. Never put a Supabase secret/service-role key in a `NEXT_PUBLIC_*` variable.

### Render deployment

Deploy the backend and frontend as separate Render web services. Set
`FRONTEND_URL` on the backend to the frontend service's exact public origin,
for example `https://ionx-frontend.onrender.com` (without a trailing slash).
The backend uses this value for CORS and to allow the frontend to establish its
session. Set `NEXT_PUBLIC_BACKEND_URL` on the frontend to the backend service's
public URL. Keep backend API secrets only in the backend service environment.

---

## 🗄️ Supabase PostgreSQL Setup

The database schema is provided in `Supabase.sql`.

To upload it to your Supabase project:
1. Open the [Supabase SQL Editor](https://supabase.com/dashboard/project/laiggaadvvyryzutyton/sql).
2. Copy the complete, updated contents of `Supabase.sql`.
3. Paste into the SQL editor and click **RUN**.
4. The tables (`chats`, `messages`, `memories`, `profiles`), account-profile trigger, profile-photo bucket and access policies, full-text search indexes, and RPC procedures will be created.
5. In the Ionx frontend, open **Workspace settings → Database** and click **Verify** to confirm synchronization.

> **Note**: If you run Ionx before executing `Supabase.sql`, the app automatically uses an immediate local fallback store so you can chat without interruptions. Once you execute `Supabase.sql`, cloud storage activates automatically.

### Enable sign-in providers

1. In Supabase, open **Authentication → Providers** and enable **Email**. Choose whether new email/password accounts must confirm their email.
2. In Supabase **Authentication → URL Configuration**, set the site URL and allow `http://localhost:3000/` (and your deployed app URL when applicable) as redirect URLs for email confirmation links.
3. Restart the frontend after adding environment variables. Users can sign in or create an account at `/login`.

Users can upload or reset their profile photo in **Workspace settings → Profile**; uploaded images are stored in the public `profile-photos` bucket, while upload, replacement, and deletion are limited to the signed-in user's folder. Profile details other than the photo remain local to that browser and account.

The backend requires `SUPABASE_SECRET_KEY` (the Supabase service-role/secret key) to use the restricted cloud tables. Keep it only in the backend/root `.env`; never put it in `frontend/.env.local` or a `NEXT_PUBLIC_*` variable. The publishable key alone cannot read or write this private data. The backend listens on `127.0.0.1` and the updated SQL policies restrict authenticated database access to the matching account.

The updated `Supabase.sql` is safe to rerun. It replaces the old unrestricted policies, so run the entire script in the Supabase SQL Editor to apply the security and index changes.

The backend verifies each Supabase access token and scopes chat, memory, and search data to the verified account email.

---

## 🧠 Cross-Chat Learning & Memory

Ionx gets smarter the more you use it:
- New chats are saved only after the first message is sent; opening or leaving an empty chat does not create a database record.
- As you discuss projects and preferences, Ionx automatically detects and persists facts in Supabase.
- Whenever you create a new chat, Ionx queries past memories and relevant excerpts to inform its answers.
- You can inspect, add, or delete memories anytime by clicking **Ionx Memory Brain** in the sidebar.

---

## 🌐 Real-Time Web Search

- Toggle **Web Search** on/off in the header.
- When enabled from **Composer tools → Web search**, Ionx searches the web via Tavily, returns live citations, and incorporates the latest facts directly into its response. Web search is off by default and never runs automatically.
- When Web search is enabled, image requests (for example, “show me an image of the latest Apple device”) include available image results from Tavily inline with the answer.

## 📄 AI Document Creation

- Open **Composer tools → Create PDF document**, describe the document you want, and generate a draft with the selected AI model.
- Review the Markdown preview, edit the PDF filename, and select **Download PDF**. The download formats common Markdown headings, lists, emphasis, links, and fenced code blocks.
- Generated drafts are temporary and are not saved to chat history.

## 🖼️ Image Analysis & Workspace Preferences

- Attach a PNG, JPEG, or WebP image from the chat composer (maximum 5 MB) and ask a question about it. Ionx routes image prompts to Groq's vision-capable `qwen/qwen3.8-27b` model.
- The image is transmitted to Groq for inference but is not retained in the database; chat history stores the prompt and uploaded filename only. Image attachments cannot be regenerated after leaving the current page; attach the image again to analyze it.
- Open **Workspace settings → Profile** to edit the local display name, role, company/project, location, bio, and website, and upload or reset the Supabase profile photo. The signed-in account email is read-only.
- Open **Workspace settings → Appearance** to select dark or light mode. Profile details and theme preferences are stored in the current browser and are not synced to Supabase.
