#!/usr/bin/env bash
# Dreambot SAM Builder Unified Platform Launcher
set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" >/dev/null 2>&1 && pwd )"
echo "🚀 Starting Dreambot SAM Builder & Scaler Platform..."

# 1. Start FastAPI Backend on Port 8000
echo "⚡ Launching FastAPI backend on http://127.0.0.1:8000..."
cd "$DIR/backend"
if [ -f "venv/bin/uvicorn" ]; then
    ./venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000 &
else
    python3 -m uvicorn main:app --host 0.0.0.0 --port 8000 &
fi
BACKEND_PID=$!

# 2. Start Vite React Frontend on Port 5173
echo "💻 Launching Vite React frontend on http://127.0.0.1:5173..."
cd "$DIR/frontend"
npm run dev -- --host 0.0.0.0 --port 5173 &
FRONTEND_PID=$!

echo ""
echo "✅ All services running!"
echo "   - Web Application UI: http://localhost:5173"
echo "   - REST API & Swagger: http://localhost:8000/docs"
echo "   - Standalone Sizer:   http://localhost:8000/standalone-sizer"
echo ""
echo "Press Ctrl+C to stop all servers."

trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null || true; exit" INT TERM EXIT
wait
