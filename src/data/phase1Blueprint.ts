export interface ArchitectureLayerSpec {
  id: string;
  order: string;
  name: string;
  tagline: string;
  responsibilities: string[];
  interfaces: string;
  directory: string;
  accentClass: string;
}

export interface DependencySpec {
  ecosystem: 'Python 3.11+ (Backend)' | 'Node.js 20+ (Frontend)';
  packageName: string;
  version: string;
  phase: string;
  purpose: string;
}

export interface SecurityBoundarySpec {
  boundary: string;
  mechanism: string;
  enforcedIn: string;
  threatMitigated: string;
}

export interface Phase1FileSpec {
  path: string;
  language: 'python' | 'powershell' | 'ini' | 'markdown';
  summary: string;
  content: string;
}

export const ARCHITECTURE_LAYERS: ArchitectureLayerSpec[] = [
  {
    id: 'client',
    order: '01',
    name: 'Client Layer',
    tagline: 'MCP-compatible AI clients, React operational dashboard, and LLM interfaces',
    responsibilities: [
      'Connects external MCP hosts (Claude Desktop, VS Code, custom agents) via stdio or Streamable HTTP JSON-RPC 2.0.',
      'Provides the React + Vite + TypeScript operational dashboard for Tool Explorer, RAG Knowledge Center, ML Center, and System Monitor.',
      'Never holds API secrets or executes OS calls directly; communicates exclusively over typed API / MCP boundaries.',
    ],
    interfaces: 'MCP JSON-RPC 2.0 (stdio / SSE) · REST + SSE over HTTP/1.1',
    directory: 'frontend/src/',
    accentClass: 'border-blue-200 bg-blue-50/40',
  },
  {
    id: 'mcp_server',
    order: '02',
    name: 'MCP Server Layer',
    tagline: 'Protocol transport, dynamic tool registry, schema validation, and permission gate',
    responsibilities: [
      'Implements the official Python MCP SDK server decoupled from FastAPI HTTP routing.',
      'Auto-discovers and registers modular tool plugins across 9 categories without modifying core server code.',
      'Validates every input/output payload with Pydantic v2, enforces timeouts, checks permission tiers & Kill Switch, and writes audit logs.',
    ],
    interfaces: 'mcp.server.Server · Pydantic BaseModel schemas · ToolExecutor',
    directory: 'backend/app/mcp_server/',
    accentClass: 'border-indigo-200 bg-indigo-50/30',
  },
  {
    id: 'rag_engine',
    order: '03',
    name: 'Independent RAG Layer',
    tagline: 'Document ingestion, hybrid semantic + BM25 search, cross-encoder reranking, citations',
    responsibilities: [
      'Extracts and normalizes text from PDF (PyMuPDF), DOCX (python-docx), Markdown, TXT, and CSV documents.',
      'Performs recursive sentence-aware chunking, dense vector embedding (Sentence-Transformers / Gemini), and ChromaDB persistence.',
      'Runs parallel semantic + BM25 Reciprocal Rank Fusion (RRF), cross-encoder reranking, prompt-injection sanitization, and citation mapping.',
    ],
    interfaces: 'RAGPipeline service (consumed by both MCP RAG tools and FastAPI /api/rag)',
    directory: 'backend/app/rag/',
    accentClass: 'border-emerald-200 bg-emerald-50/40',
  },
  {
    id: 'ml_engine',
    order: '04',
    name: 'Machine Learning & Data Science Engine',
    tagline: 'Dataset preprocessing, Scikit-learn/PyTorch training, evaluation, and lazy model loading',
    responsibilities: [
      'Handles CSV ingestion, missing-value analysis/imputation, descriptive statistics, and Pearson correlation matrices.',
      'Trains and evaluates supervised and unsupervised estimators with deterministic train/test splits and metric suites.',
      'Persists trained estimators via Joblib and loads models lazily on demand to avoid saturating local RAM.',
    ],
    interfaces: 'MLEngine service · Joblib artifact registry',
    directory: 'backend/app/ml_engine/',
    accentClass: 'border-amber-200 bg-amber-50/40',
  },
  {
    id: 'system_layer',
    order: '05',
    name: 'System Integration & Security Layer',
    tagline: 'Hardware telemetry, sandboxed files, allowlisted automation, and kill switch',
    responsibilities: [
      'Reads live Windows 11 CPU, RAM, disk, battery, network, and process metrics via psutil.',
      'Confines all file read/write/search operations strictly inside configured workspace roots using canonical path resolution.',
      'Enforces application & website allowlists, blocks arbitrary shell execution by default, and respects the Automation Kill Switch.',
    ],
    interfaces: 'PermissionPolicy · PathGuard · KillSwitchState',
    directory: 'backend/app/security/ & tools/system/',
    accentClass: 'border-violet-200 bg-violet-50/40',
  },
  {
    id: 'storage',
    order: '06',
    name: 'Storage Layer',
    tagline: 'SQLite audit logs, ChromaDB vectors, local documents, datasets, and ML artifacts',
    responsibilities: [
      'SQLite stores structured tool execution history, latencies, errors, and provider settings.',
      'ChromaDB persists HNSW vector indices and chunk metadata under knowledge_base/chroma_db/.',
      'Organized local folders separate raw documents, processed text, datasets, Joblib models, and rotating JSON logs.',
    ],
    interfaces: 'SQLite (aiosqlite / SQLAlchemy) · ChromaDB PersistentClient · Local FS',
    directory: 'knowledge_base/ · models/ · datasets/ · logs/',
    accentClass: 'border-slate-200 bg-slate-100/60',
  },
];

export const SECURITY_BOUNDARIES: SecurityBoundarySpec[] = [
  {
    boundary: 'Tool Permission Separation',
    mechanism: '4 explicit tiers: read_only, workspace_write, automation_restricted, elevated_destructive',
    enforcedIn: 'backend/app/security/permissions.py',
    threatMitigated: 'Prevents an AI client from triggering system mutations or desktop automation silently.',
  },
  {
    boundary: 'Canonical Path Confinement',
    mechanism: 'Path.resolve() + is_relative_to(allowed_root) boundary validation on every file tool call',
    enforcedIn: 'backend/app/security/path_guard.py',
    threatMitigated: 'Blocks ../ directory traversal and unauthorized reads of Windows system or credential files.',
  },
  {
    boundary: 'No Arbitrary Shell Execution',
    mechanism: 'subprocess(shell=True) and os.system banned; explicit allowlists for apps and approved scripts',
    enforcedIn: 'backend/app/mcp_server/executor.py',
    threatMitigated: 'Eliminates OS command injection from untrusted LLM tool arguments.',
  },
  {
    boundary: 'RAG Prompt-Injection Defense',
    mechanism: 'Untrusted <retrieved_context> XML framing + directive pattern scanner + strict grounding instruction',
    enforcedIn: 'backend/app/rag/generator.py',
    threatMitigated: 'Stops malicious instructions hidden inside uploaded PDFs or Markdown files from hijacking tool calls.',
  },
  {
    boundary: 'Server-Side Secret Isolation',
    mechanism: 'All API keys loaded exclusively via pydantic-settings from .env on the Python/Express backend',
    enforcedIn: 'backend/app/config.py',
    threatMitigated: 'Prevents GEMINI_API_KEY or OPENAI_API_KEY exposure in browser bundles or frontend state.',
  },
  {
    boundary: 'Automation Kill Switch & Timeouts',
    mechanism: 'Global kill switch flag + asyncio.wait_for() hard execution timeouts per tool call',
    enforcedIn: 'backend/app/mcp_server/executor.py',
    threatMitigated: 'Halts runaway automation loops or hanging ML/RAG tasks immediately.',
  },
];

export const DEPENDENCY_MATRIX: DependencySpec[] = [
  // Python 3.11+ Backend (Pinned Compatible Versions)
  {
    ecosystem: 'Python 3.11+ (Backend)',
    packageName: 'mcp',
    version: '>=1.6.0,<2.0.0',
    phase: 'Phase 1',
    purpose: 'Official Model Context Protocol Python SDK for stdio and Streamable HTTP server/client communication.',
  },
  {
    ecosystem: 'Python 3.11+ (Backend)',
    packageName: 'pydantic & pydantic-settings',
    version: '2.10.6 / 2.7.1',
    phase: 'Phase 1',
    purpose: 'Strict JSON Schema validation for tool inputs/outputs and typed .env configuration loading.',
  },
  {
    ecosystem: 'Python 3.11+ (Backend)',
    packageName: 'psutil',
    version: '6.1.1',
    phase: 'Phase 1',
    purpose: 'Cross-platform Windows 11 hardware telemetry (CPU, RAM, disk, battery, network, running processes).',
  },
  {
    ecosystem: 'Python 3.11+ (Backend)',
    packageName: 'fastapi & uvicorn[standard]',
    version: '0.115.8 / 0.34.0',
    phase: 'Phase 1 / 6',
    purpose: 'Async REST & SSE bridge exposing RAG, ML, Logs, and System endpoints to the React dashboard.',
  },
  {
    ecosystem: 'Python 3.11+ (Backend)',
    packageName: 'aiosqlite',
    version: '0.20.0',
    phase: 'Phase 1',
    purpose: 'Non-blocking async SQLite driver for persistent tool execution logs and permission audit trails.',
  },
  {
    ecosystem: 'Python 3.11+ (Backend)',
    packageName: 'pytest & pytest-asyncio',
    version: '8.3.4 / 0.25.3',
    phase: 'Phase 1',
    purpose: 'Automated unit and async MCP protocol integration testing.',
  },
  {
    ecosystem: 'Python 3.11+ (Backend)',
    packageName: 'chromadb',
    version: '0.6.3',
    phase: 'Phase 2',
    purpose: 'Persistent local HNSW vector database storing document chunk embeddings and metadata.',
  },
  {
    ecosystem: 'Python 3.11+ (Backend)',
    packageName: 'sentence-transformers & rank-bm25',
    version: '3.4.1 / 0.2.2',
    phase: 'Phase 2',
    purpose: 'Local BGE/MiniLM dense embeddings, cross-encoder reranking, and BM25 sparse keyword retrieval.',
  },
  {
    ecosystem: 'Python 3.11+ (Backend)',
    packageName: 'langchain-text-splitters, pymupdf, python-docx',
    version: '0.3.6 / 1.25.3 / 1.1.2',
    phase: 'Phase 2',
    purpose: 'Primary RAG document extraction (PDF/DOCX) and recursive token/sentence chunking.',
  },
  {
    ecosystem: 'Python 3.11+ (Backend)',
    packageName: 'numpy, pandas, scikit-learn, joblib, torch',
    version: '2.1.3 / 2.2.3 / 1.6.1 / 1.4.2 / 2.5.1',
    phase: 'Phase 3',
    purpose: 'Data science pipelines, classical ML training/evaluation, deep learning, and lazy artifact persistence.',
  },
  {
    ecosystem: 'Python 3.11+ (Backend)',
    packageName: 'google-genai, openai, httpx',
    version: '1.3.0 / 1.63.0 / 0.28.1',
    phase: 'Phase 4',
    purpose: 'Unified LLM provider abstraction across Google Gemini, OpenAI, and local Ollama HTTP APIs.',
  },
  // Node.js 20+ Frontend
  {
    ecosystem: 'Node.js 20+ (Frontend)',
    packageName: 'react & react-dom',
    version: '19.0.x',
    phase: 'Phase 6',
    purpose: 'Component-based reactive operational dashboard UI.',
  },
  {
    ecosystem: 'Node.js 20+ (Frontend)',
    packageName: 'vite & typescript',
    version: '6.x / 5.7+ (or 8.x/7.x in preview)',
    phase: 'Phase 6',
    purpose: 'Fast ES module bundling and end-to-end strict TypeScript typing.',
  },
  {
    ecosystem: 'Node.js 20+ (Frontend)',
    packageName: 'tailwindcss',
    version: '4.x',
    phase: 'Phase 6',
    purpose: 'Utility-first responsive design system with crisp enterprise typography.',
  },
  {
    ecosystem: 'Node.js 20+ (Frontend)',
    packageName: 'recharts & lucide-react',
    version: '2.15+ / 0.546+',
    phase: 'Phase 6',
    purpose: 'Interactive system telemetry area charts, ML evaluation charts, and minimal affordance icons.',
  },
];

export const PHASE1_POWERSHELL_COMMANDS = `# ============================================================
# ML-MCP HUB — Phase 1 Windows 11 PowerShell Setup (D:\\ML-MCP-HUB)
# Prerequisites: Python 3.11.x (64-bit), Node.js 20+ LTS, Git
# ============================================================

# 1. Verify Windows 11 environment prerequisites
py -3.11 --version
node --version
git --version

# 2. Create project root and complete modular directory tree
$Root = "D:\\ML-MCP-HUB"
$Dirs = @(
    "backend\\app\\mcp_server\\tools\\system",
    "backend\\app\\mcp_server\\tools\\files",
    "backend\\app\\mcp_server\\tools\\automation",
    "backend\\app\\mcp_server\\tools\\python",
    "backend\\app\\mcp_server\\tools\\ml",
    "backend\\app\\mcp_server\\tools\\data_science",
    "backend\\app\\mcp_server\\tools\\ai",
    "backend\\app\\mcp_server\\tools\\rag",
    "backend\\app\\mcp_server\\tools\\advanced",
    "backend\\app\\rag",
    "backend\\app\\ml_engine",
    "backend\\app\\ai_providers",
    "backend\\app\\database",
    "backend\\app\\security",
    "backend\\app\\routers",
    "backend\\app\\services",
    "backend\\tests",
    "frontend\\src\\components",
    "frontend\\src\\pages",
    "frontend\\src\\dashboard",
    "frontend\\src\\services",
    "frontend\\src\\hooks",
    "frontend\\src\\types",
    "knowledge_base\\documents",
    "knowledge_base\\processed",
    "knowledge_base\\chroma_db",
    "models",
    "datasets",
    "logs",
    "scripts",
    "docs"
)

foreach ($dir in $Dirs) {
    New-Item -ItemType Directory -Force -Path (Join-Path $Root $dir) | Out-Null
}

# Create Python package __init__.py markers
$InitPaths = @(
    "backend\\app",
    "backend\\app\\mcp_server",
    "backend\\app\\mcp_server\\tools",
    "backend\\app\\mcp_server\\tools\\system",
    "backend\\app\\security",
    "backend\\app\\database",
    "backend\\tests"
)
foreach ($p in $InitPaths) {
    New-Item -ItemType File -Force -Path (Join-Path $Root "$p\\__init__.py") | Out-Null
}

# 3. Navigate into project root and create Python 3.11 virtual environment
Set-Location $Root
py -3.11 -m venv .venv
.\\.venv\\Scripts\\Activate.ps1

# 4. Upgrade pip and install Phase 1 pinned dependencies
python -m pip install --upgrade pip
pip install -r backend\\requirements.txt

# 5. Run Phase 1 automated MCP client-server integration tests
pytest backend\\tests\\test_phase1_mcp.py -v

# 6. Launch MCP Server directly over stdio (or inspect interactively via MCP Inspector)
python -m backend.app.mcp_server.server
# Optional interactive verification with official MCP Inspector:
# npx @modelcontextprotocol/inspector .venv\\Scripts\\python.exe -m backend.app.mcp_server.server`;

export const PHASE1_FILES: Phase1FileSpec[] = [
  {
    path: 'D:\\ML-MCP-HUB\\backend\\requirements.txt',
    language: 'ini',
    summary: 'Pinned Phase 1 core Python 3.11+ dependencies (MCP SDK, Pydantic v2, psutil, FastAPI, aiosqlite, pytest).',
    content: `# Phase 1 — Foundation Dependencies (Python 3.11+ on Windows 11)
mcp>=1.6.0,<2.0.0
pydantic==2.10.6
pydantic-settings==2.7.1
psutil==6.1.1
fastapi==0.115.8
uvicorn[standard]==0.34.0
aiosqlite==0.20.0
python-dotenv==1.0.1
pytest==8.3.4
pytest-asyncio==0.25.3
`,
  },
  {
    path: 'D:\\ML-MCP-HUB\\backend\\app\\config.py',
    language: 'python',
    summary: 'Centralized typed Pydantic configuration with strict path confinement roots and execution timeouts.',
    content: `from pathlib import Path
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application configuration loaded strictly from environment variables / .env."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "ML-MCP HUB"
    app_version: str = "0.1.0"
    project_root: Path = Field(default_factory=lambda: Path(__file__).resolve().parents[2])
    default_tool_timeout_seconds: float = 15.0
    automation_kill_switch: bool = True
    allow_destructive_tools: bool = False
    log_level: str = "INFO"

    @property
    def logs_dir(self) -> Path:
        path = self.project_root / "logs"
        path.mkdir(parents=True, exist_ok=True)
        return path

    @property
    def sqlite_db_path(self) -> Path:
        return self.logs_dir / "ml_mcp_hub.db"

    @property
    def allowed_workspace_root(self) -> Path:
        path = self.project_root / "knowledge_base" / "documents"
        path.mkdir(parents=True, exist_ok=True)
        return path


settings = Settings()
`,
  },
  {
    path: 'D:\\ML-MCP-HUB\\backend\\app\\security\\permissions.py',
    language: 'python',
    summary: 'Permission tiers, Automation Kill Switch enforcement, and security error definitions.',
    content: `from enum import Enum
from backend.app.config import settings


class PermissionLevel(str, Enum):
    READ_ONLY = "read_only"
    WORKSPACE_WRITE = "workspace_write"
    AUTOMATION_RESTRICTED = "automation_restricted"
    ELEVATED_DESTRUCTIVE = "elevated_destructive"


class PermissionDeniedError(Exception):
    """Raised when an MCP tool call violates active security boundaries."""


def enforce_permission(
    tool_name: str,
    required_level: PermissionLevel,
    explicit_approval: bool = False,
) -> None:
    """Validate whether a tool invocation is permitted under active policies."""
    if required_level == PermissionLevel.READ_ONLY:
        return

    if required_level == PermissionLevel.AUTOMATION_RESTRICTED and settings.automation_kill_switch:
        raise PermissionDeniedError(
            f"Tool '{tool_name}' blocked: Automation Kill Switch is enabled."
        )

    if required_level == PermissionLevel.ELEVATED_DESTRUCTIVE:
        if not settings.allow_destructive_tools or not explicit_approval:
            raise PermissionDeniedError(
                f"Tool '{tool_name}' blocked: explicit destructive approval is required."
            )
`,
  },
  {
    path: 'D:\\ML-MCP-HUB\\backend\\app\\mcp_server\\registry.py',
    language: 'python',
    summary: 'Modular plugin ToolRegistry supporting dynamic registration, JSON Schema export, and category discovery.',
    content: `from dataclasses import dataclass
from typing import Any, Awaitable, Callable, Dict, List, Type
from pydantic import BaseModel
from backend.app.security.permissions import PermissionLevel


ToolHandler = Callable[[BaseModel], Awaitable[BaseModel]]


@dataclass(frozen=True)
class RegisteredTool:
    name: str
    category: str
    description: str
    permission: PermissionLevel
    input_model: Type[BaseModel]
    output_model: Type[BaseModel]
    handler: ToolHandler
    timeout_seconds: float = 10.0

    def to_mcp_schema(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "description": f"[{self.category.upper()} | {self.permission.value}] {self.description}",
            "inputSchema": self.input_model.model_json_schema(),
        }


class ToolRegistry:
    """Central registry enabling modular tool discovery without modifying core server code."""

    def __init__(self) -> None:
        self._tools: Dict[str, RegisteredTool] = {}

    def register(self, tool: RegisteredTool) -> None:
        if tool.name in self._tools:
            raise ValueError(f"Duplicate MCP tool registration attempted: '{tool.name}'")
        self._tools[tool.name] = tool

    def get(self, name: str) -> RegisteredTool:
        if name not in self._tools:
            raise KeyError(f"Unknown MCP tool: '{name}'")
        return self._tools[name]

    def list_tools(self, category: str | None = None) -> List[RegisteredTool]:
        tools = list(self._tools.values())
        if category:
            tools = [t for t in tools if t.category == category]
        return sorted(tools, key=lambda t: (t.category, t.name))


tool_registry = ToolRegistry()
`,
  },
  {
    path: 'D:\\ML-MCP-HUB\\backend\\app\\mcp_server\\executor.py',
    language: 'python',
    summary: 'Validated async tool executor with Pydantic I/O checks, permission gating, timeouts, and structured JSON logging.',
    content: `import asyncio
import json
import logging
import time
from typing import Any, Dict
from pydantic import ValidationError
from backend.app.mcp_server.registry import ToolRegistry
from backend.app.security.permissions import PermissionDeniedError, enforce_permission

logger = logging.getLogger("ml_mcp_hub.executor")


class ToolExecutor:
    """Executes registered MCP tools with strict validation, permissions, timeouts, and logging."""

    def __init__(self, registry: ToolRegistry) -> None:
        self.registry = registry

    async def execute(self, tool_name: str, arguments: Dict[str, Any] | None = None) -> Dict[str, Any]:
        started = time.perf_counter()
        raw_args = arguments or {}

        try:
            tool = self.registry.get(tool_name)
            enforce_permission(tool.name, tool.permission)
            validated_input = tool.input_model.model_validate(raw_args)
            validated_output = await asyncio.wait_for(
                tool.handler(validated_input),
                timeout=tool.timeout_seconds,
            )
            payload = validated_output.model_dump(mode="json")
            duration_ms = round((time.perf_counter() - started) * 1000, 2)
            logger.info(
                json.dumps(
                    {
                        "event": "tool_executed",
                        "tool": tool.name,
                        "category": tool.category,
                        "permission": tool.permission.value,
                        "status": "success",
                        "duration_ms": duration_ms,
                    }
                )
            )
            return {
                "ok": True,
                "tool": tool.name,
                "duration_ms": duration_ms,
                "data": payload,
            }
        except (KeyError, PermissionDeniedError, ValidationError, asyncio.TimeoutError) as exc:
            duration_ms = round((time.perf_counter() - started) * 1000, 2)
            logger.warning(
                json.dumps(
                    {
                        "event": "tool_failed",
                        "tool": tool_name,
                        "status": "error",
                        "error_type": type(exc).__name__,
                        "error": str(exc),
                        "duration_ms": duration_ms,
                    }
                )
            )
            return {
                "ok": False,
                "tool": tool_name,
                "duration_ms": duration_ms,
                "error": f"{type(exc).__name__}: {exc}",
            }
`,
  },
  {
    path: 'D:\\ML-MCP-HUB\\backend\\app\\mcp_server\\tools\\system\\system_tools.py',
    language: 'python',
    summary: 'Phase 1 System Tools implementation: system_info, cpu_usage, and memory_usage using psutil + Pydantic v2.',
    content: `import asyncio
import platform
import socket
import time
from typing import List
import psutil
from pydantic import BaseModel, Field
from backend.app.mcp_server.registry import RegisteredTool, ToolRegistry
from backend.app.security.permissions import PermissionLevel


class SystemInfoInput(BaseModel):
    include_boot_time: bool = Field(default=True, description="Include system boot epoch and uptime.")


class SystemInfoOutput(BaseModel):
    hostname: str
    os_name: str
    os_release: str
    os_version: str
    architecture: str
    processor: str
    python_version: str
    logical_cores: int
    uptime_seconds: float | None = None


class CpuUsageInput(BaseModel):
    interval_seconds: float = Field(
        default=0.25,
        ge=0.0,
        le=2.0,
        description="Sampling window in seconds (0.0 to 2.0).",
    )
    per_core: bool = Field(default=True, description="Return utilization per logical CPU core.")


class CpuUsageOutput(BaseModel):
    overall_percent: float
    physical_cores: int | None
    logical_cores: int
    frequency_mhz: float | None
    per_core_percent: List[float]


class MemoryUsageInput(BaseModel):
    include_swap: bool = Field(default=True, description="Include swap / pagefile usage metrics.")


class MemoryUsageOutput(BaseModel):
    total_gb: float
    available_gb: float
    used_gb: float
    usage_percent: float
    swap_total_gb: float | None = None
    swap_used_gb: float | None = None
    swap_percent: float | None = None


def _bytes_to_gb(value: int) -> float:
    return round(value / (1024 ** 3), 2)


async def handle_system_info(params: SystemInfoInput) -> SystemInfoOutput:
    uptime = round(time.time() - psutil.boot_time(), 1) if params.include_boot_time else None
    return SystemInfoOutput(
        hostname=socket.gethostname(),
        os_name=platform.system(),
        os_release=platform.release(),
        os_version=platform.version(),
        architecture=platform.machine(),
        processor=platform.processor() or "Unknown CPU",
        python_version=platform.python_version(),
        logical_cores=psutil.cpu_count(logical=True) or 1,
        uptime_seconds=uptime,
    )


async def handle_cpu_usage(params: CpuUsageInput) -> CpuUsageOutput:
    def _sample() -> tuple[float, List[float]]:
        if params.per_core:
            per_core = psutil.cpu_percent(interval=params.interval_seconds, percpu=True)
            overall = round(sum(per_core) / max(1, len(per_core)), 2)
            return overall, [round(v, 2) for v in per_core]
        overall = round(psutil.cpu_percent(interval=params.interval_seconds, percpu=False), 2)
        return overall, []

    overall, per_core = await asyncio.to_thread(_sample)
    freq = psutil.cpu_freq()
    return CpuUsageOutput(
        overall_percent=overall,
        physical_cores=psutil.cpu_count(logical=False),
        logical_cores=psutil.cpu_count(logical=True) or 1,
        frequency_mhz=round(freq.current, 1) if freq else None,
        per_core_percent=per_core,
    )


async def handle_memory_usage(params: MemoryUsageInput) -> MemoryUsageOutput:
    vm = psutil.virtual_memory()
    swap = psutil.swap_memory() if params.include_swap else None
    return MemoryUsageOutput(
        total_gb=_bytes_to_gb(vm.total),
        available_gb=_bytes_to_gb(vm.available),
        used_gb=_bytes_to_gb(vm.used),
        usage_percent=round(vm.percent, 2),
        swap_total_gb=_bytes_to_gb(swap.total) if swap else None,
        swap_used_gb=_bytes_to_gb(swap.used) if swap else None,
        swap_percent=round(swap.percent, 2) if swap else None,
    )


def register_system_tools(registry: ToolRegistry) -> None:
    """Register all Phase 1 read-only system monitoring tools."""
    registry.register(
        RegisteredTool(
            name="system_info",
            category="system",
            description="Returns Windows 11 OS metadata, CPU architecture, Python version, and uptime.",
            permission=PermissionLevel.READ_ONLY,
            input_model=SystemInfoInput,
            output_model=SystemInfoOutput,
            handler=handle_system_info,
        )
    )
    registry.register(
        RegisteredTool(
            name="cpu_usage",
            category="system",
            description="Samples overall and per-core CPU utilization and active clock frequency.",
            permission=PermissionLevel.READ_ONLY,
            input_model=CpuUsageInput,
            output_model=CpuUsageOutput,
            handler=handle_cpu_usage,
        )
    )
    registry.register(
        RegisteredTool(
            name="memory_usage",
            category="system",
            description="Reports physical RAM and Windows pagefile/swap utilization in GB and percentage.",
            permission=PermissionLevel.READ_ONLY,
            input_model=MemoryUsageInput,
            output_model=MemoryUsageOutput,
            handler=handle_memory_usage,
        )
    )
`,
  },
  {
    path: 'D:\\ML-MCP-HUB\\backend\\app\\mcp_server\\server.py',
    language: 'python',
    summary: 'Official Python MCP SDK stdio server wiring tool discovery (list_tools) and execution (call_tool).',
    content: `import asyncio
import json
import logging
import sys
from typing import Any, Dict, List
import mcp.types as types
from mcp.server import Server
from mcp.server.stdio import stdio_server
from backend.app.config import settings
from backend.app.mcp_server.executor import ToolExecutor
from backend.app.mcp_server.registry import ToolRegistry, tool_registry
from backend.app.mcp_server.tools.system.system_tools import register_system_tools


def configure_logging() -> None:
    """Log strictly to stderr + file so stdout remains pristine for MCP JSON-RPC frames."""
    log_file = settings.logs_dir / "mcp_server.log"
    logging.basicConfig(
        level=getattr(logging, settings.log_level.upper(), logging.INFO),
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        handlers=[
            logging.StreamHandler(sys.stderr),
            logging.FileHandler(log_file, encoding="utf-8"),
        ],
    )


def create_mcp_server(registry: ToolRegistry | None = None) -> tuple[Server, ToolExecutor]:
    active_registry = registry or tool_registry
    if not active_registry.list_tools():
        register_system_tools(active_registry)

    executor = ToolExecutor(active_registry)
    server = Server("ml-mcp-hub")

    @server.list_tools()
    async def handle_list_tools() -> List[types.Tool]:
        return [
            types.Tool(
                name=tool.name,
                description=f"[{tool.category} | {tool.permission.value}] {tool.description}",
                inputSchema=tool.input_model.model_json_schema(),
            )
            for tool in active_registry.list_tools()
        ]

    @server.call_tool()
    async def handle_call_tool(
        name: str, arguments: Dict[str, Any] | None
    ) -> List[types.TextContent]:
        result = await executor.execute(name, arguments or {})
        return [types.TextContent(type="text", text=json.dumps(result, indent=2))]

    return server, executor


async def main() -> None:
    configure_logging()
    server, _ = create_mcp_server()
    async with stdio_server() as (read_stream, write_stream):
        await server.run(
            read_stream,
            write_stream,
            server.create_initialization_options(),
        )


if __name__ == "__main__":
    asyncio.run(main())
`,
  },
  {
    path: 'D:\\ML-MCP-HUB\\backend\\tests\\test_phase1_mcp.py',
    language: 'python',
    summary: 'End-to-end pytest suite verifying MCP tool discovery and execution of system_info, cpu_usage, and memory_usage.',
    content: `import json
import sys
import pytest
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from backend.app.mcp_server.executor import ToolExecutor
from backend.app.mcp_server.registry import ToolRegistry
from backend.app.mcp_server.tools.system.system_tools import register_system_tools


@pytest.mark.asyncio
async def test_registry_and_executor_phase1_tools() -> None:
    registry = ToolRegistry()
    register_system_tools(registry)
    executor = ToolExecutor(registry)

    names = [t.name for t in registry.list_tools()]
    assert names == ["cpu_usage", "memory_usage", "system_info"]

    sys_res = await executor.execute("system_info", {"include_boot_time": True})
    assert sys_res["ok"] is True
    assert sys_res["data"]["logical_cores"] >= 1

    cpu_res = await executor.execute("cpu_usage", {"interval_seconds": 0.1, "per_core": True})
    assert cpu_res["ok"] is True
    assert 0.0 <= cpu_res["data"]["overall_percent"] <= 100.0

    mem_res = await executor.execute("memory_usage", {"include_swap": True})
    assert mem_res["ok"] is True
    assert mem_res["data"]["total_gb"] > 0


@pytest.mark.asyncio
async def test_mcp_stdio_client_end_to_end() -> None:
    """Spawns the real MCP server over stdio and invokes all 3 Phase 1 tools via Official MCP Client."""
    server_params = StdioServerParameters(
        command=sys.executable,
        args=["-m", "backend.app.mcp_server.server"],
    )

    async with stdio_client(server_params) as (read, write):
        async with ClientSession(read, write) as session:
            await session.initialize()

            tools_response = await session.list_tools()
            tool_names = sorted([t.name for t in tools_response.tools])
            assert tool_names == ["cpu_usage", "memory_usage", "system_info"]

            for tool_name, payload in [
                ("system_info", {"include_boot_time": True}),
                ("cpu_usage", {"interval_seconds": 0.1, "per_core": True}),
                ("memory_usage", {"include_swap": True}),
            ]:
                call_result = await session.call_tool(tool_name, payload)
                parsed = json.loads(call_result.content[0].text)
                assert parsed["ok"] is True
                assert parsed["tool"] == tool_name
`,
  },
];

export function buildWindowsBootstrapScript(): string {
  const lines: string[] = [
    PHASE1_POWERSHELL_COMMANDS,
    '',
    '# ============================================================',
    '# Write all Phase 1 Python & Config files into D:\\ML-MCP-HUB',
    '# ============================================================',
    '',
  ];

  for (const file of PHASE1_FILES) {
    lines.push(`# Writing ${file.path}`);
    lines.push(`@'\n${file.content.trimEnd()}\n'@ | Set-Content -Path "${file.path}" -Encoding UTF8`);
    lines.push('');
  }

  lines.push('Write-Host "ML-MCP HUB Phase 1 Foundation created successfully at D:\\ML-MCP-HUB" -ForegroundColor Green');
  return lines.join('\n');
}
