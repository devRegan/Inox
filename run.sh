#!/usr/bin/env bash
set -e

# =====================================================================
# Ionx AI Platform - Startup Runner Script
# Launches both FastAPI Backend (port 8000) and Next.js Frontend (port 3000)
# =====================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "================================================="
echo "  🚀 Starting Ionx AI Workspace"
echo "  ⚡ Groq • 🌐 Tavily Live Web • 🗄️ Supabase"
echo "  👤 Account: Supabase sign-in"
echo "================================================="

# Trap Ctrl+C (SIGINT) to kill both background processes
cleanup() {
    echo ""
    echo "Shutting down Ionx services..."
    if [ -n "$BACKEND_PID" ]; then
        kill "$BACKEND_PID" 2>/dev/null || true
    fi
    if [ -n "$FRONTEND_PID" ]; then
        kill "$FRONTEND_PID" 2>/dev/null || true
    fi
    exit 0
}
trap cleanup SIGINT SIGTERM

# 1. Start FastAPI Backend in background
echo "-> Starting FastAPI backend on http://localhost:8000..."
cd "$ROOT_DIR/backend"
if [ -x "$ROOT_DIR/ionx/bin/python" ]; then
    BACKEND_PYTHON="$ROOT_DIR/ionx/bin/python"
elif command -v python3 >/dev/null 2>&1; then
    BACKEND_PYTHON="$(command -v python3)"
else
    echo "Python 3 was not found. Install Python and the packages in backend/requirements.txt."
    exit 1
fi

for PORT in 8000 3000; do
    if "$BACKEND_PYTHON" -c 'import socket, sys; sock = socket.socket(); sys.exit(0 if sock.connect_ex(("127.0.0.1", int(sys.argv[1]))) == 0 else 1)' "$PORT"; then
        echo "Port $PORT is already in use. Stop the existing service and run ./run.sh again."
        exit 1
    fi
done

if ! "$BACKEND_PYTHON" -m uvicorn --version >/dev/null 2>&1; then
    echo "Uvicorn is missing from the selected Python environment."
    echo "Install backend/requirements.txt into that environment and try again."
    exit 1
fi

"$BACKEND_PYTHON" -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload &
BACKEND_PID=$!

# 2. Wait for backend readiness before starting the frontend
BACKEND_READY=0
for _ in {1..20}; do
    if SESSION_RESPONSE="$(curl --silent --show-error --fail --max-time 2 \
        -H "Origin: http://localhost:3000" http://127.0.0.1:8000/api/session 2>/dev/null)"; then
        BACKEND_SESSION_TOKEN="$(printf '%s' "$SESSION_RESPONSE" | "$BACKEND_PYTHON" -c \
            'import json, sys; print(json.load(sys.stdin)["token"])')"
        if [ -n "$BACKEND_SESSION_TOKEN" ]; then
            BACKEND_READY=1
            break
        fi
    fi
    if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
        break
    fi
    sleep 1
done

if [ "$BACKEND_READY" -ne 1 ]; then
    echo "FastAPI backend did not become ready. Check its startup output and confirm port 8000 is free."
    kill "$BACKEND_PID" 2>/dev/null || true
    wait "$BACKEND_PID" 2>/dev/null || true
    exit 1
fi

# 3. Start Next.js Frontend
echo "-> Starting Next.js frontend on http://localhost:3000..."
NEXT_PUBLIC_SUPABASE_URL="$("$BACKEND_PYTHON" -c 'from config import SUPABASE_URL; print(SUPABASE_URL)')"
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$("$BACKEND_PYTHON" -c 'from config import SUPABASE_PUBLISHABLE_KEY; print(SUPABASE_PUBLISHABLE_KEY)')"
export NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

if [ -z "$NEXT_PUBLIC_SUPABASE_URL" ] || [ -z "$NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" ]; then
    echo "Warning: Supabase URL or publishable key is missing from the root .env; sign-in will not be available."
fi

cd "$ROOT_DIR/frontend"
npm run dev -- --hostname 127.0.0.1 &
FRONTEND_PID=$!

echo ""
echo "================================================="
echo "  ✅ Ionx AI is live!"
echo "  🌐 Web Interface: http://localhost:3000"
echo "  ⚙️ Backend API:    http://localhost:8000"
echo "  📖 API Docs:       http://localhost:8000/docs"
echo "  Press Ctrl+C to stop both servers."
echo "================================================="

# Wait on processes
wait
