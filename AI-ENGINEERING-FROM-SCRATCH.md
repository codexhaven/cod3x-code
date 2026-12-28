# AI Engineering From Scratch — Cod3x Blueprint

**Status:** blueprint, not a rewrite in progress. The current tree (v4.0, ~12.3k lines TS, 102 source files) keeps running while this plan is executed in slices. Nothing here deletes working code before its replacement passes tests.

**Why from scratch:** Cod3x grew by prompting — features landed fast, seams didn't. The valuable parts (central tool dispatch, agent loop, session model, sandbox, tool-call salvage) are buried inside a 1,200-line TUI component and a 700-line orchestrator. A clean rebuild keeps the *behaviour we proved in production use* and deletes the accretion.

---

## 1. Audit of what exists (keep / fix / drop)

| Area | Files / lines | Verdict |
|---|---|---|
| `src/tools/` | 69 files, ~3.5k lines | **Keep, re-home.** One file per tool is right; keep the registry contract (`ToolDefinition`, `requires`, sandbox/permission gating in `execute`). Extract shared helpers (path checks are currently copy-pasted into read/write/edit). |
| `src/agents/` + `src/swarm/` | orchestrator 501, engine+decomposer ~700 | **Keep behaviour, split.** Agent loop, intent capture, synthesis-with-subject-guard are proven. Split orchestrator into `loop`, `profiles` (14 agents as data), `synthesis`. |
| `src/llm/` | 6 files, ~1.3k lines | **Keep.** Provider factory + fallback chain + `setPrimary` supersession is the right shape. One clean `LLMProvider` interface, adapters per endpoint. |
| `src/core/app.tsx` | ~1,200 lines in one component | **Split.** This is the accretion core: session tabs, queue, pickers, settings hub, slash commands, chat loop, scrutiny pass, resize handling all in one file. Target: `core/session.ts` (state), `core/loop.ts` (turn engine), `core/commands.ts`, thin `app.tsx` composition only. |
| `src/ui/` | 5 files, ~1.2k lines | **Keep renderer, shrink.** ChatInterface owns layout *and* input parsing *and* frame budgeting. Split into `render/` (transcript, workbench, composer) and `input/` (stdin tokenizer, taps, keys) behind a small `Surface` interface — this is also the seam a future touch frontend plugs into. |
| `src/hooks/` | 4 files, 334 lines | **Mostly drop.** Conversation/tools mostly move into core services; keep only genuinely React-bound glue (trail, streaming forwarding). |
| `src/config/` | 749 lines | **Keep, simplify.** 3-level merge + persisted selection + persisted sandbox works. Collapse loader internals; one `loadConfig()` + `saveLocal(patch)`. |
| `src/memory/`, `src/context/`, `src/platform/`, `src/mcp/`, `src/utils/` | ~1k lines | **Keep.** Small, single-purpose, already testable. |
| `src/types/index.ts` | 675 lines, one file | **Split by domain** (`types/tool.ts`, `types/agent.ts`, `types/config.ts`, `types/session.ts`) with a barrel re-export so imports don't churn. |
| `server.mjs`, `register-paths.mjs`, `scripts/*` | build glue | **Keep during migration**, fold into `scripts/` properly at the end; `dist/` tracking is a wart to revisit (CI builds it). |
| Tests | 1 file, 47 tests | **Grow.** Smoke tests saved us repeatedly (tool-call salvage, tab naming). Target: unit per core service + 2–3 PTY integration tests. |

**Proven behaviours that must survive any rebuild** (regression list):
central dispatch (`run_agent`/`run_swarm` as tools) · tolerant tool-call extraction · pre-tool narration→main stage + workbench feed · duplicate-call guard · anti-wall fail-streak escalation · scrutiny pass · `ask_user` (tap/number/free-form) · session tabs (max 3, prompt-named, per-tab model) + unified prompt/slash queue · `/settings` hub · persisted sandbox (incl. legacy `{enabled,path}`) · TMPDIR rewriting + allowed dirs · progress-based turn limits · resize reflow anchoring tabs top / status on keyboard line · collapsible workbench.

## 2. Target architecture (from scratch)

```
src/
  core/        session store · turn loop · command router · queue · scrutiny
  tools/       registry + one file per tool (unchanged contract)
  agents/      profiles (data) · agent loop · swarm engine · decomposer · synthesis
  llm/         provider interface · factory/fallback · adapters
  ui/          surface interface · render (transcript/workbench/composer)
               input (stdin tokenizer · keys · taps) · tabs · status · pickers
  config/      load/merge/persist (3 levels)
  platform/    detection · sandbox apply · binary availability/install
  memory/ context/ mcp/ utils/ types/
  main.tsx     composition only: build services, hand to UI
```

Rules: (1) UI never imports tools/agents directly — it talks to services.
(2) The turn loop is UI-free and unit-testable with a fake LLM.
(3) Every prompt string lives with the behaviour it governs (loop prompts in `core/`, agent prompts in `agents/`), so “taming the model” is a code review, not archeology.
(4) No file over ~400 lines; if it grows past, split by the seam that hurt.

## 3. Migration order (each step shippable, tests green)

1. **Types split** (barrel re-export, zero behaviour change).
2. **Extract turn loop** from `app.tsx` into `core/loop.ts` (scrutiny, streaks, duplicate guard, evidence) — biggest risk, do it with existing tests as net.
3. **Extract sessions + queue + commands** into `core/session.ts` / `core/commands.ts`; `app.tsx` becomes composition (<300 lines).
4. **Split ChatInterface** into render/input with the `Surface` seam; tap/key handling moves behind it. Verify with screenshots.
5. **Split orchestrator** (profiles as data, loop, synthesis separate).
6. **Config loader simplification** + shared fs-path guard for tools.
7. **Tests:** loop unit tests with fake LLM (scrutiny/queue/streak paths), PTY smoke for tabs/settings/ask.
8. **Docs/build hygiene:** fold `server.mjs`/`register-paths.mjs` into `scripts/`, decide `dist/` (prefer CI-built artifacts + release tarballs), README architecture diagram = actual tree.

## 4. Engineering rules learned the hard way (bake into the rebuild)

- **Parse before acting:** read the prompt sentence-by-sentence; choose tool vs direct answer per sub-ask; verify the tool exists with exact params — never invent tools/results.
- **Hosts don't defend themselves:** Cod3x is the identity; model/provider named only when asked. Limitations = one factual line, then findings/options.
- **Synthesize, don't forward:** worker/tool output is raw material; user sees the lead's own reports.
- **Progress, not quotas:** stop on stagnation, not turn counts; switch routes after 2 same-cause failures.
- **Real config or it didn't happen:** hand-written config the loader doesn't read is a bug class — persisted settings go through one tested `saveLocal`.
- **Environment facts over habits:** TMPDIR, HOME, storage, sandbox are injected from the machine, never assumed from Linux habits.
- **Every fix ships a test:** the salvage/queue/scrutiny bugs were all model-visible; if there's no regression test, it will recur.

## 5. Definition of done

- `app.tsx` and `chat.tsx` each <400 lines acting as composition/render only.
- Turn loop runnable headless with a fake LLM in unit tests (no Ink).
- Same 47+ tests green, plus loop/session unit coverage; CI green.
- `cod3x serve`, API, sandbox, sessions, settings, taps — unchanged behaviour, screenshot-verified once at the end.
