#!/bin/bash

# Resolve the repo root relative to this script regardless of cwd
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Kill any existing processes to avoid port conflicts and duplicates
echo "🧹 Cleaning up existing processes..."
pkill -f webhook_server.py
pkill -f campaign_orchestrator.py
pkill -f auto_responder.py
pkill -f voice_orchestrator.py
pkill -f pdl_lead_gen.py
pkill -f api_bridge.py
pkill -f "MiroFish/backend/run.py"
lsof -ti:3000,3001,5001,8000,8765 | xargs kill -9 2>/dev/null

# Clear old MiroFish project data so iframe doesn't auto-redirect to stale reports
echo "🗑️  Clearing old MiroFish simulation data..."
rm -rf "$SCRIPT_DIR/MiroFish/backend/uploads/projects/"*
rm -f "$SCRIPT_DIR/MiroFish/backend/scripts/twitter_simulation.db"
echo "   ✅ MiroFish slate clean."

# --- CORE SERVICES ---
echo "🎙️ Starting Voice Webhook Server on port 8765..."
cd "$SCRIPT_DIR/voiceagent"
PYTHONUNBUFFERED=1 python3 -u webhook_server.py > "$SCRIPT_DIR/webhook_server.log" 2>&1 &

echo "🌉 Starting Signal Bridge on port 8000..."
cd "$SCRIPT_DIR"
python3 api_bridge.py > "$SCRIPT_DIR/bridge.log" 2>&1 &

# --- FRONTEND RESEARCH DESK ---
if [ -d "$SCRIPT_DIR/frontend" ]; then
    echo "🖥️  Starting NYU Diligence Frontend on port 3000..."
    cd "$SCRIPT_DIR/frontend"
    npm run dev > "$SCRIPT_DIR/frontend.log" 2>&1 &
fi

echo "✅ All core services active."
echo "--------------------------------------------------"
echo "1. NYU Diligence Desk: http://localhost:3000"
echo "2. Signal Bridge API:  http://localhost:8000"
echo "3. Voice Webhook:      http://localhost:8765"
echo "--------------------------------------------------"
