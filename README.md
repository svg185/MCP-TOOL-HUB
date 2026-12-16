# ML-MCP HUB — Intelligent Machine Learning & Model Context Protocol Platform

**ML-MCP HUB** is a modular, production-oriented AI engineering platform combining:

- **Modular MCP Server** (`POST /api/mcp`, `tools/list`, `tools/call`, plus FastAPI + Official Python MCP SDK server under `/backend`)
- **Advanced 10-Stage RAG Pipeline** (prompt-injection sanitization, semantic/hybrid dense + BM25 retrieval, cross-signal reranking, confidence-grounded synthesis, ChromaDB / vector analytics, interactive embedding cluster explorer)
- **Machine Learning & Data Science Engine** (11 classification/regression/clustering algorithms, IQR outlier detection, duplicate profiling, scaling, CSV/JSON upload & export)
- **Multi-Provider AI Abstraction** (**Google Gemini primary** via server-side `GEMINI_API_KEY`; optional **OpenAI** and **Ollama** without requiring them at startup)
- **15-View React + TypeScript Dashboard** with **live WebSocket telemetry & execution logs** (`ws://.../ws`) and SQLite persistence (`storage/hub_metadata.db`)

---

## 1. Six-Layer Architecture

| Layer | Responsibility | Key Modules |
| :--- | :--- | :--- |
| **1. Client Layer** | 15-view React + TypeScript + Tailwind + Recharts dashboard, WebSocket live updates | `src/App.tsx`, `src/pages/*`, `src/hooks/useHubSocket.ts`, `src/services/api.ts` |
| **2. API & Transport Layer** | Express + HTTP + WebSocket (`/ws`) server on port `3000`; FastAPI + WebSocket (`/ws/status`) on port `8000` | `server.ts`, `backend/app/main.py`, `backend/app/routers/*` |
| **3. MCP Server Layer** | Tool discovery (`tools/list`), validation, tiered permission guard, 30+ Basic & Advanced tools | `src/data/seedData.ts`, `src/server/toolHelpers.ts`, `backend/app/mcp_server/*` |
| **4. RAG Engine** | Ingestion, SHA-256 deduplication, chunking, embeddings, hybrid search, reranking, grounded synthesis | `src/lib/ragEngine.ts`, `src/server/geminiClient.ts`, `backend/app/rag/*` |
| **5. ML & Data Science Layer** | Dataset profiling, cleaning, training (11 estimators), evaluation, inference, model registry | `src/lib/mlEngine.ts`, `backend/app/ml/engine.py`, `backend/app/routers/ml.py` |
| **6. Security & Persistence Layer** | `MCP_SANDBOX_ROOT` path confinement, kill switch, AST Python validator, SQLite DB | `src/lib/security.ts`, `src/server/storage.ts`, `backend/app/security/*`, `backend/app/database/sqlite_store.py` |

---

## 2. Quick Start (Web Hub — Port 3000)

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env (server-side only; never exposed to browser)
npm run dev
```

Open `http://localhost:3000`.

> **Optional Providers:** OpenAI (`OPENAI_API_KEY`) and Ollama (`OLLAMA_BASE_URL`) are strictly optional. When `GEMINI_API_KEY` is omitted, the platform automatically falls back to deterministic local embeddings and grounded extractive RAG synthesis so all screens remain functional.

---

## 3. Windows 11 + Python FastAPI & MCP Backend (`/backend`)

To run the standalone Python FastAPI + Official MCP SDK + Scikit-learn + ChromaDB backend on Windows 11 PowerShell:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Or run both services together with Docker Compose:

```bash
docker compose up --build
```

> **Note on Ollama in Cloud / Container Environments:** A remote/containerized server cannot reach `http://localhost:11434` on your local Windows laptop unless Ollama is exposed via a reachable tunnel or LAN/Docker host URL (`OLLAMA_BASE_URL=http://host.docker.internal:11434`). Keep local endpoints private unless explicitly configured.

---

## 4. Storage & Sandbox Directories

Automatically created on startup if missing:

```text
storage/
  hub_metadata.db   # SQLite database (execution logs, datasets, ML models, settings)
  documents/        # Managed document artifacts
  chroma_db/        # Persistent ChromaDB collection storage (Python backend)
  models/           # Persisted Joblib / serialized model artifacts
  datasets/         # Uploaded & cleaned CSV/JSON datasets
  logs/             # Operational logs
sandbox_workspace/  # Default MCP_SANDBOX_ROOT for file/report/restricted-Python tools
knowledge_base/     # Indexed document + chunk store
```

---

## 5. Key Endpoints

| Endpoint | Method | Purpose |
| :--- | :--- | :--- |
| `/api/overview` | `GET` | Hub metrics, providers, telemetry, kill switch status |
| `/api/ai/chat` | `POST` | Grounded or direct AI chat across Gemini / optional OpenAI / optional Ollama |
| `/api/mcp` | `POST` | JSON-RPC 2.0 MCP endpoint (`initialize`, `tools/list`, `tools/call`) |
| `/api/tools` | `GET` | List all registered Basic & Advanced MCP tool definitions and kill-switch state |
| `/api/rag/documents` | `GET / POST` | List documents + collection analytics/projection, or ingest text with SHA-256 deduplication |
| `/api/rag/query` | `POST` | Semantic / lexical / hybrid RAG retrieval + cross-signal reranking + citations |
| `/api/ml/datasets` | `GET` | List datasets + trained ML models |
| `/api/ml/datasets/upload` | `POST` | Upload and profile CSV / JSON datasets |
| `/api/ml/datasets/:id/export` | `GET` | Export dataset as CSV |
| `/api/ml/train` | `POST` | Train any of the 11 classification, regression, or clustering estimators |
| `/api/ml/models/:id/predict` | `POST` | Run single-row prediction using a persisted model |
| `/api/security/test-path` | `POST` | Validate `MCP_SANDBOX_ROOT` path confinement rules |
| `/ws` | `WS` | Real-time telemetry (CPU, memory, WS clients) and live execution log stream |

---

## 6. Security Controls

- **Zero Browser Secrets**: `GEMINI_API_KEY` and `OPENAI_API_KEY` remain strictly in server memory/env and are never returned by API routes or bundled into client JavaScript.
- **Directory Traversal Prevention**: `resolveConfinedPath` canonicalizes every path inside `MCP_SANDBOX_ROOT` and rejects `..`, absolute escapes, or symlink breakouts.
- **Automation Kill Switch**: Enabled (`ON`) by default to block `automation_restricted` tools (`open_application`, `open_website`, `python_execute_restricted`, `ai_agent_execution`) until explicitly toggled in **Security & Permissions**.
- **Safe Math & Python Guard**: Tool calculator uses a recursive-descent parser (Node) / AST evaluator (Python) with zero `eval()`. Restricted Python execution enforces static AST safety validation and runs inside `python3 -I` with a 3-second timeout.
- **RAG Prompt-Injection Defense**: Ingested chunks are scanned and flagged/redacted for untrusted system-override directives before indexing and retrieval.

---

## 7. Running Tests

```bash
# TypeScript / Node unit & persistence tests
npx --yes tsx --test src/lib/engines.test.ts

# Python syntax & standard-library unit tests
python3 -m compileall -q backend
python3 -m unittest discover -s backend/tests -p "test_unittest_*.py"
```
