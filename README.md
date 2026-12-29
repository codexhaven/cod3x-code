# Cod3x Code v4.0

> **An experimental, AI-built terminal coding assistant** — 66 tools, 14 specialist agents, and a multi-agent swarm in one TUI, Termux-first. Built by [CodexHaven](https://github.com/codexhaven) by prompting Claude + Codex; honest provenance, rough edges, feedback wanted.

[![Version](https://img.shields.io/badge/version-4.0.0-00D4AA.svg)](https://github.com/codexhaven/cod3x-code)
[![CI](https://github.com/codexhaven/cod3x-code/actions/workflows/ci.yml/badge.svg)](https://github.com/codexhaven/cod3x-code/actions/workflows/ci.yml)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](https://nodejs.org/)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue.svg)](https://www.typescriptlang.org/)
[![Platform](https://img.shields.io/badge/platform-Termux%20%7C%20Linux%20%7C%20Windows%20%7C%20macOS-blue.svg)](#installation)

## Overview

Cod3x Code is an **experimental** open-source coding assistant for the terminal, built primarily with AI assistance (Claude + Codex under human direction). It is **not production-ready** — expect rough edges, and please file issues when you find them. What it explores: a React Ink terminal UI with **66 tools** across **13 categories** (+2 agent-dispatch tools), **14 specialized agents** and multi-agent swarm orchestration the model invokes itself, Model Context Protocol (MCP) support, built-in web browsing/scraping (including an Obscura engine backend), debug trail tracking, per-session provider/model selection (unlimited independent session tabs, restored after restarts), and three-level configuration management — for **Termux (default), Linux, Windows, and macOS**.

![Cod3x terminal demo](demo.gif)

### Key Features

| Feature | Cod3x Code v4.0 | Claude Code |
|---------|----------------|-------------|
| Tools | **66 across 13 categories** | 40+ |
| Terminal UI | React Ink | React Ink |
| Agents | **14 specialized** | Subagent support |
| Swarm Mode | **Multi-agent orchestration** | Limited |
| MCP Support | Full support | Full support |
| Web Browsing | **Built-in scraping** | External |
| Debug Trail | **Execution tracing** | Basic |
| Open Source | **MIT License** | Proprietary |
| Multi-Provider | **Custom (default), Anthropic, OpenAI, Google, OpenRouter, local OpenCode** | Anthropic only |
| Platforms | **Termux, Linux, Windows, macOS, Android** | Desktop only |
| Configuration | 3-level hierarchy | 3-level hierarchy |
| File References | @filename | @filename |
| Streaming | Yes | Yes |
| Non-Interactive | Yes (CI/CD) | Yes |
| API Server | **Headless `cod3x serve`** (terminal/API only) | No |
| Cost | **Your endpoint's cost (free tiers/local models work)** | $20-200/month |

## Quick Start

### Installation

#### Termux (Default / Primary Target)

```bash
# Download and run the Termux installer
curl -fsSL https://raw.githubusercontent.com/codexhaven/cod3x-code/main/install/termux.sh | bash

# Or manually:
pkg update && pkg install nodejs git
npm install -g cod3x-code
cod3x init
```

#### Linux

```bash
curl -fsSL https://raw.githubusercontent.com/codexhaven/cod3x-code/main/install/linux.sh | bash
```

#### Windows (PowerShell Admin)

```powershell
irm https://raw.githubusercontent.com/codexhaven/cod3x-code/main/install/windows.ps1 | iex
```

#### macOS

```bash
curl -fsSL https://raw.githubusercontent.com/codexhaven/cod3x-code/main/install/macos.sh | bash
```

### Configuration

Cod3x supports multiple LLM providers with automatic fallback:

**Option 1: Custom Endpoint (Default)**
```bash
# Any OpenAI-compatible API — NVIDIA NIM, your own hosted endpoint,
# or a local Ollama (http://localhost:11434/v1)
export COD3X_CUSTOM_BASE_URL=https://integrate.api.nvidia.com/v1
export COD3X_CUSTOM_API_KEY=your-key
# Then in chat: /models picks a model from the endpoint (auto-picks the first if unset)
```

**Option 2: Direct API Keys**
```bash
# Create .env file in your project directory
echo "ANTHROPIC_API_KEY=your-key" > .env
# OR
echo "OPENROUTER_API_KEY=your-key" > .env
# OR
echo "OPENAI_API_KEY=your-key" > .env
```

**Option 3: Custom OpenAI-compatible endpoint (Ollama, LM Studio, etc.)**
```bash
echo "COD3X_CUSTOM_BASE_URL=http://localhost:11434/v1" >> .env
```

### Usage

```bash
# Start interactive session (default)
cod3x

# Or use the alias
c3

# One Cod3x: just talk to it — the model picks the tool it needs
# (plain tools, run_agent for a specialist, run_swarm for big multi-part work).
# e.g. "Refactor the auth module with proper error handling and add tests"

# Single prompt (CI/CD)
cod3x run "Generate README for this project" --json

# Start web UI server
node server.mjs 9000

# Diagnostics
cod3x doctor
```

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Cod3x Code v4.0                          │
├─────────────────────────────────────────────────────────────┤
│  Entry: src/main.tsx (Commander CLI + Ink React TUI)        │
│  API: server.mjs (headless HTTP API on localhost:9000)    │
├─────────────┬───────────────┬───────────────────────────────┤
│   Core      │   Agents      │   Tools (66 across 13 cats)   │
│   ────      │   ──────      │   ─────────────────────────   │
│   app.tsx   │ orchestrator  │ 📁 filesystem (13)            │
│   tool-     │   (14 agents) │ ⚡ execution (3)              │
│   registry  │   swarm       │ 🌿 git (9)                    │
│   non-      │   engine      │ 💻 code (8)                   │
│   interactive│  decomposer  │ 🔍 search (3)                 │
│             │               │ 🌐 network (3)                │
│             │               │ 🗄️ database (2)               │
├─────────────┼───────────────┼───────────────────────────────┤
│   LLM       │   Platform    │   Utilities                   │
│   ────      │   ────────    │   ─────────                   │
│   opencode- │   detector    │   logger, permissions         │
│   proxy     │   (5 OS)      │   file-index, config-loader   │
│   anthropic │               │   memory (SQLite+JSON)        │
│   openai    │               │   mcp-manager                 │
│   openrouter│               │                               │
│   custom    │               │                               │
└─────────────┴───────────────┴───────────────────────────────┘
```

## The 14 Specialized Agents

| Agent | Role | Description |
|-------|------|-------------|
| Code Generator | `code-generator` | Generate production-ready code from specifications |
| Code Reviewer | `code-reviewer` | Review code for quality, security, and best practices |
| Debugger | `debugger` | Debug errors and fix issues with root cause analysis |
| Architect | `architect` | Design system architecture and patterns |
| Tester | `tester` | Generate comprehensive tests and verify coverage |
| Documenter | `documenter` | Generate comprehensive documentation |
| Git Manager | `git-manager` | Manage git workflows and version control |
| Security Auditor | `security-auditor` | Audit code for security vulnerabilities |
| Optimizer | `optimizer` | Optimize code performance and resource usage |
| Web Browser | `browser` | Browse web pages and extract information |
| Swarm Leader | `swarm-leader` | Coordinate multi-agent swarm execution |
| Task Decomposer | `task-decomposer` | Break down complex tasks into subtasks |
| Error Analyst | `error-analyst` | Analyze errors and provide detailed diagnostics |
| Trail Runner | `trail-runner` | Execute and trace code with detailed logging |

## API Server

Cod3x includes a headless API server (terminal/API clients only — no web UI):

```bash
# Start the API server (default port 9000)
cod3x serve

# Custom port / bind
cod3x serve --port 8080 --host 127.0.0.1
```

Endpoints: `GET /api/health`, `GET /api/status`, `GET /api/tools`,
`GET /api/agents`, `POST /api/chat`, `POST /api/tool/:name`,
`GET /api/config`, `GET /api/sessions`. Chat goes through the same
central dispatch as the TUI: the model picks tools (including
`run_agent`/`run_swarm`) itself — there are no separate modes.

## Tool Categories

### Filesystem (13 tools)
`read_file`, `write_file`, `edit_file`, `list_directory`, `glob_search`, `grep_search`, `find_files`, `copy_file`, `move_file`, `remove_file`, `file_stat`, `read_json`, `write_json`

### Execution (3 tools)
`bash` (cross-platform), `spawn`, `eval_code`

### Git (9 tools)
`git_status`, `git_commit`, `git_branch`, `git_diff`, `git_log`, `git_checkout`, `git_stash`, `git_merge`, `git_remote`

### Code Analysis (8 tools)
`analyze_code`, `lint_code`, `format_code`, `generate_tests`, `refactor_code`, `count_tokens`, `extract_imports`, `find_dead_code`

### Search (3 tools)
`search_code`, `semantic_search`, `file_search`

### Network (3 tools)
`fetch_url`, `download_file`, `web_search`

### Browser (6 tools)
`browse_page`, `scrape_content`, `screenshot_page`, `click_element`, `fill_form`, `obscura_fetch` (Obscura headless browser engine)

### AI (5 tools)
`think`, `complex_prompt`, `multi_step`, `run_agent` (delegate to one of the 14 specialist agents), `run_swarm` (decompose a complex objective across agents, synthesized)

### Project (3 tools)
`project_info`, `project_dependencies`, `project_scripts`

### Documentation (3 tools)
`generate_docs`, `update_changelog`, `readme_generator`

### Database (2 tools)
`db_query`, `db_migrate`

### Testing (3 tools)
`run_tests`, `coverage_report`, `snapshot_test`

### Utility (7 tools)
`compress`, `decompress`, `calculate_hash`, `notebook`, `clipboard`, `env_manager`, `parse_data`

## Configuration

Cod3x uses a 3-level configuration hierarchy:

1. **Global**: `~/.cod3xrc` - User-level defaults
2. **Local**: `~/.cod3x/config.local.json` - Machine-specific (not in git)
3. **Project**: `./.cod3xrc` - Project-specific settings

Provider/model selections made in the TUI (`/provider`, `/models`) are saved to the Local file and restored on every start until changed there again — for `provider`/`model` they take precedence over the Project level. Environment variables still override everything for a single run.

Environment variables override all levels:

| Variable | Description |
|----------|-------------|
| `COD3X_PROVIDER` | LLM provider (custom, anthropic, openai, openrouter, opencode-local) |
| `COD3X_MODEL` | Model name |
| `COD3X_TEMPERATURE` | Temperature (0-1) |
| `COD3X_MAX_TOKENS` | Max tokens |
| `COD3X_CUSTOM_BASE_URL` | Custom API base URL |
| `COD3X_CUSTOM_API_KEY` | Custom API key |
| `ANTHROPIC_API_KEY` | Anthropic API key |
| `OPENAI_API_KEY` | OpenAI API key |
| `OPENROUTER_API_KEY` | OpenRouter API key |
| `COD3X_SWARM_ENABLED` | Enable swarm mode |
| `COD3X_BROWSER_ENABLED` | Enable browser tools |
| `PLATFORM` | Override platform detection |

## Agents & Swarm (central dispatch)

There are no separate chat/swarm/agent modes or commands. The model sits in
the center with every tool around it — the 66 regular tools, the 14
specialist agents, and the multi-agent swarm — and picks based on demand:

- `run_agent` — delegate one focused subtask to a specialist agent
  (code-generator, debugger, tester, git-manager, security-auditor, ...).
- `run_swarm` — decompose a complex objective across agents in parallel
  (intent capture → parallel subtasks → synthesis).

Just ask in chat; delegation is the model's choice, not a mode you manage.

## Sessions, Settings & Touch

- **Session tabs (unlimited)** replace the old Chat/Swarm/Trail/MCP tabs. Each
  session is fully independent — its own conversation **and** provider/model.
  Tabs are named after their first prompt. Switch by tapping the tab
  (Termux forwards touches as mouse events) or Alt+1..9; the bar windows
  around the active tab when many tabs overflow. Open tabs with `/new`
  (unlimited); `/clear` clears only the current tab. Tabs persist across
  kills/restarts (`~/.cod3x/sessions.json`): a restart resurfaces them plus
  one fresh tab that vanishes unused if you switch back to an older one,
  and a turn in flight when killed can be resumed by typing `continue`.
- **`/settings`** (alias `/setting`) is the single settings hub: summary +
  panel with live values for model, provider, theme, temperature (Enter
  cycles presets), browser and trail toggles, sandbox on/off, diagnostics,
  and status — or direct forms like `/settings sandbox <dir>`,
  `/settings browser on`.
- **Sandbox** can run per-launch (`--sandbox [dir]` / `COD3X_SANDBOX=1`) or
  persistently via the Settings toggle (saved to `~/.cod3x/config.local.json`
  as `{enabled, root}`; the hand-written `{enabled, path}` shape is also
  honoured). Writes outside the root are refused; named reads are allowed.
- **Workbench layout**: tool calls, streaming, and masked step counters run
  in a fixed borrowed-space area below the transcript; the formatted final
  answer lands in the transcript. Tap the `+ N commands` line (or Ctrl+O) to
  expand masked steps; tap in the prompt to place the cursor.
- **Turn limits are progress-based**: no fixed turn cap while tools keep
  succeeding (100-turn safety ceiling; stops after 5 stagnant turns), with
  anti-repeat escalation — a failing route is abandoned for a different
  tool/method instead of being retried blindly.

## Agent Chaining

Chain agents together where the output of one feeds into the next:

```javascript
// Programmatically via the orchestrator
await orchestrator.executeChain([
  { task: { id: '1', description: 'Analyze the codebase' }, agentId: 'code-review', usePreviousOutput: false },
  { task: { id: '2', description: 'Fix issues found' }, agentId: 'debugger', usePreviousOutput: true },
  { task: { id: '3', description: 'Write tests for fixes' }, agentId: 'tester', usePreviousOutput: true },
]);
```

## Cross-Platform Support

| Platform | Shell | Puppeteer | Notes |
|----------|-------|-----------|-------|
| Termux | bash | Disabled | curl fallback for web tools |
| Linux | bash | Enabled | Full support |
| Windows | cmd.exe | Disabled | Auto command translation |
| macOS | zsh | Enabled | Full support |
| Android | sh | Disabled | Via Termux recommended |

The bash tool automatically:
- Translates Unix commands to Windows equivalents (`ls` → `dir`, etc.)
- Sets correct PATH on Termux
- Uses appropriate shell (bash/cmd/zsh)
- Handles path separators (`/` → `\` on Windows)

## API Endpoints

When running `node server.mjs`, the following API endpoints are available:

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/status` | Server status and configuration |
| GET | `/api/tools` | List all tools |
| GET | `/api/agents` | List all agents |
| POST | `/api/chat` | Send a chat message |
| POST | `/api/tool/:name` | Execute a specific tool |
| GET | `/api/config` | Get current configuration |

## Development

```bash
# Clone
git clone https://github.com/codexhaven/cod3x-code.git
cd cod3x-code

# Install dependencies
npm install

# Development mode
npm run dev

# Build
npm run build

# Type check
npm run typecheck

# Lint
npm run lint

# Test
npm run test
```

## Project Structure

```
cod3x-code/
├── src/
│   ├── main.tsx              # CLI entry point
│   ├── core/
│   │   ├── app.tsx           # Main React Ink app
│   │   ├── tool-registry.ts  # Tool registration system
│   │   └── non-interactive.ts # CI/CD mode
│   ├── agents/
│   │   └── orchestrator.ts   # 14-agent orchestration
│   ├── llm/
│   │   ├── provider.ts       # Multi-provider factory
│   │   ├── anthropic-provider.ts # Anthropic direct API
│   │   ├── openai-provider.ts    # OpenAI direct API
│   │   ├── openrouter-provider.ts # OpenRouter API
│   │   └── custom-provider.ts    # Generic OpenAI-compatible
│   ├── swarm/
│   │   ├── engine.ts         # Swarm execution engine
│   │   └── decomposer.ts     # Task decomposition
│   ├── tools/                # 66 tools in 13 categories
│   ├── ui/                   # React Ink components
│   ├── hooks/                # React hooks
│   ├── memory/
│   │   └── conversation.ts   # SQLite + JSON persistence
│   ├── platform/
│   │   └── detector.ts       # Cross-platform detection
│   ├── config/
│   │   ├── loader.ts         # 3-level config loader
│   │   └── defaults.ts       # Default configuration
│   ├── utils/
│   │   ├── logger.ts         # Structured logging
│   │   └── permissions.ts    # Permission management
│   ├── context/
│   │   └── file-index.ts     # File indexing
│   ├── mcp/
│   │   └── manager.ts        # MCP server management
│   ├── commands/
│   │   └── doctor.ts         # Diagnostics command
│   └── types/
│       └── index.ts          # TypeScript definitions
├── server.mjs                # Web server
├── register-paths.mjs        # Node.js path resolver
├── scripts/
│   ├── postinstall.js        # Post-install setup
│   └── fix-dist-paths.js     # Build post-processor
├── install/                  # Platform install scripts
├── .cod3xrc                  # Example configuration
├── .env.example              # Environment variables template
└── tsconfig.json             # TypeScript configuration
```

## License

MIT License - see [LICENSE](LICENSE) file.

## Credits

Developed by [CodexHaven](https://github.com/codexhaven). Special thanks to the open-source community for the tools and libraries that make this project possible.

## Support

- GitHub Issues: [github.com/codexhaven/cod3x-code/issues](https://github.com/codexhaven/cod3x-code/issues)
- Documentation: [github.com/codexhaven/cod3x-code#readme](https://github.com/codexhaven/cod3x-code#readme)
