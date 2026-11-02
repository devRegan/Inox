# Ionx AI Platform (NexusAI Workspace)

**Ionx** is a full-stack AI workspace with dark and light themes. It combines Groq inference, real-time web intelligence via Tavily, image understanding, and persistent cross-chat memory powered by Supabase (PostgreSQL).

---

## ⚡ Tech Stack & Architecture

- **AI Backend**: Python (FastAPI), Server-Sent Events (SSE) token streaming.
- **AI Models (Groq)**: `openai/gpt-oss-120b` (Flagship 120B reasoning), `qwen/qwen3.8-27b` (High-efficiency 27B), and `openai/gpt-oss-20b`.
- **Image Understanding**: Attach PNG, JPEG, or WebP images up to 5 MB; image prompts use Groq's Qwen 3.8 27B vision model. The uploaded image is sent for analysis but is not stored in chat history.
- **Live Web Intelligence**: Tavily Search API with autonomous query extraction, source citation cards, and clickable markdown links.
- **Cross-Chat Memory & RAG**: Supabase PostgreSQL with full-text search indexing, retaining user facts, project context, and preferences across sessions for `reganddev@gmail.com`.
- **Frontend**: Next.js (App Router, React 19, TypeScript), Tailwind CSS, Lucide icons, locally hosted Material Symbols, `react-markdown` with GFM and syntax-highlighted code blocks with 1-click copy.
- **Local Preferences**: Editable display name, profile photo, role, company/project, location, bio, website, and persistent dark/light theme preferences are stored in the current browser.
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

---

## 🗄️ Supabase PostgreSQL Setup

The database schema is provided in `Supabase.sql`.

To upload it to your Supabase project:
1. Open the [Supabase SQL Editor](https://supabase.com/dashboard/project/laiggaadvvyryzutyton/sql).
2. Copy the complete, updated contents of `Supabase.sql`.
3. Paste into the SQL editor and click **RUN**.
4. The tables (`chats`, `messages`, `memories`, `profiles`), full-text search indexes, triggers, and RPC procedures will be created.
5. In the Ionx frontend, click **Supabase Cloud** in the sidebar and click **Verify** to confirm synchronization.

> **Note**: If you run Ionx before executing `Supabase.sql`, the app automatically uses an immediate local fallback store so you can chat without interruptions. Once you execute `Supabase.sql`, cloud storage activates automatically.

The backend requires `SUPABASE_SECRET_KEY` (the Supabase service-role/secret key) to use the restricted cloud tables. Keep it only in the backend/root `.env`; never put it in `frontend/.env.local` or a `NEXT_PUBLIC_*` variable. The publishable key alone cannot read or write this private data. The backend listens on `127.0.0.1` and the updated SQL policies restrict authenticated database access to the matching account.

The updated `Supabase.sql` is safe to rerun. It replaces the old unrestricted policies, so run the entire script in the Supabase SQL Editor to apply the security and index changes.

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
- When enabled (or when your question mentions real-time topics or dates), Ionx searches the web via Tavily, returns live citations, and incorporates the latest facts directly into its response.
- When a prompt asks to see images (for example, “show me an image of the latest Apple device”), Ionx automatically requests image results from Tavily and displays available images inline with the answer. No extra image-search control is needed.

## 🖼️ Image Analysis & Workspace Preferences

- Attach a PNG, JPEG, or WebP image from the chat composer (maximum 5 MB) and ask a question about it. Ionx routes image prompts to Groq's vision-capable `qwen/qwen3.8-27b` model.
- The image is transmitted to Groq for inference but is not retained in the database; chat history stores the prompt and uploaded filename only. Image attachments cannot be regenerated after leaving the current page; attach the image again to analyze it.
- Open **Workspace settings → Profile** to edit the local display name, avatar, role, company/project, location, bio, and website. The configured account email is read-only.
- Open **Workspace settings → Appearance** to select dark or light mode. Profile details and theme preferences are stored in the current browser and are not synced to Supabase.
