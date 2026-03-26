#!/bin/bash
echo ""
echo "  ██████╗ ██████╗  ██████╗"
echo "  ██╔══██╗╚════██╗██╔════╝"
echo "  ██║  ██║ █████╔╝██║"
echo "  ██║  ██║██╔═══╝ ██║"
echo "  ██████╔╝███████╗╚██████╗"
echo "  ╚═════╝ ╚══════╝ ╚═════╝  O2C Graph"
echo ""

# Check Node
if ! command -v node &> /dev/null; then
  echo "❌ Node.js not found. Install from https://nodejs.org"
  exit 1
fi

NODE_VER=$(node -v | sed 's/v//' | cut -d. -f1)
if [ "$NODE_VER" -lt 18 ]; then
  echo "❌ Node.js 18+ required. You have $(node -v)"
  exit 1
fi

# Check API key
if [ ! -f "backend/.env" ]; then
  echo "⚠️  No backend/.env found."
  read -p "   Enter your Anthropic API key (sk-ant-...): " apikey
  echo "ANTHROPIC_API_KEY=$apikey" > backend/.env
  echo "PORT=3001" >> backend/.env
  echo "✅ Created backend/.env"
fi

# Install deps if needed
if [ ! -d "backend/node_modules" ]; then
  echo "📦 Installing backend dependencies..."
  (cd backend && npm install --silent)
fi

if [ ! -d "frontend/node_modules" ]; then
  echo "📦 Installing frontend dependencies..."
  (cd frontend && npm install --silent)
fi

echo ""
echo "🚀 Starting backend on http://localhost:3001"
(cd backend && node server.js) &
BACKEND_PID=$!

sleep 2

echo "🎨 Starting frontend on http://localhost:3000"
echo ""
echo "  Open: http://localhost:3000"
echo "  Press Ctrl+C to stop both servers"
echo ""

(cd frontend && npm start)

kill $BACKEND_PID 2>/dev/null
