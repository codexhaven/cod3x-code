import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * ═══════════════════════════════════════════════════════════════
 * Cod3x Main App Component - Cod3x Code v4.0
 * Developed by CodexHaven
 *
 * Enhanced React Ink terminal UI with swarm support,
 * browser integration, and debug trail visualization
 * ═══════════════════════════════════════════════════════════════
 */
import { useState, useCallback, useEffect, useRef } from 'react';
import { Box, Text, useInput, useApp, useStdout } from 'ink';
import { ChatInterface, inputRowsForHeight } from '../ui/chat.js';
import { filterCommands, SLASH_COMMANDS } from '../ui/slash-commands.js';
import { StatusBar } from '../ui/status-bar.js';
import { Tabs, sessionLabelFromPrompt, computeTabRects } from '../ui/tabs.js';
import { fitText } from '../ui/header-utils.js';
import { useConversation } from '../hooks/use-conversation.js';
import { useTools } from '../hooks/use-tools.js';
import { useStreaming } from '../hooks/use-streaming.js';
import { useTrail } from '../hooks/use-trail.js';
import { installedSummary, toolRequirements } from '../tools/availability.js';
import { mkdirSync } from 'fs';
import { resolve as resolvePath } from 'path';
import { extractFirstToolCall, stripToolCallMarkup, promptNeedsMap, looksLikeMap } from '../utils/tool-call.js';
import { loadPersistedTabsSync, savePersistedTabs } from './session-tabs.js';
const THEMES = {
    codexhaven: { user: 'cyan', assistant: 'magenta', muted: 'gray', codexhaven: '#00D4AA', primary: '#00D4AA' },
    midnight: { user: 'blue', assistant: 'cyan', muted: 'gray', codexhaven: '#3b82f6', primary: '#3b82f6' },
    mono: { user: 'white', assistant: 'white', muted: 'dim', codexhaven: '#9ca3af', primary: '#9ca3af' },
};
function applyTheme(config, name) {
    Object.assign(config.ui.colors, THEMES[name]);
    config._themeName = name;
}
function toolCategory(name) {
    if (['bash', 'spawn', 'eval_code'].includes(name) || name.startsWith('git_'))
        return 'commands';
    if (['write_file', 'write_json', 'edit_file', 'generate_tests', 'refactor_code'].includes(name))
        return 'edits';
    if (['read_file', 'read_json', 'list_directory', 'glob_search', 'grep_search', 'find_files', 'file_stat', 'search_code', 'semantic_search', 'file_search', 'count_tokens', 'extract_imports', 'analyze_code', 'lint_code', 'find_dead_code'].includes(name))
        return 'reads';
    return 'other';
}
/** OpenCode-style masked activity summary: "+ 3 commands, 7 edits". */
function formatActivity(c) {
    const parts = [
        ['commands', 'command'], ['edits', 'edit'], ['reads', 'read'], ['other', 'tool'],
    ];
    const strs = parts.filter(([k]) => c[k] > 0).map(([k, s]) => `${c[k]} ${s}${c[k] === 1 ? '' : 's'}`);
    return strs.length ? '+ ' + strs.join(', ') : '';
}
/** Remove tool-call markup (complete or partial) from model text for display. */
function stripToolMarkup(text) {
    // Unwrap <plan> narration (keep its text, drop the tags) and drop
    // any <thinking> blocks the model echoes into content.
    let s = text
        .replace(/<plan>([\s\S]*?)<\/plan>/gi, '$1')
        .replace(/<thinking>[\s\S]*?(?:<\/thinking>|$)/gi, '');
    // Tool-call markup (complete, orphaned, typo'd variants) via shared util.
    s = stripToolCallMarkup(s);
    // Models sometimes echo the previous turn's injected blocks back —
    // never display them as chat text.
    s = s.replace(/<tool_result>[\s\S]*?(?:<\/tool_result>|$)/g, '');
    s = s.replace(/<tool_error>[\s\S]*?(?:<\/tool_error>|$)/g, '');
    s = s.replace(/^\s*Continue or give final answer\.\s*$/gm, '');
    return s.trimEnd();
}
/**
 * Human-readable one-line summary of a tool call for failure display:
 * prefers the meaningful param (command/path/file/url) over raw JSON,
 * so errors read like 'bash: cd $TMPDIR && unzip -o ...' instead of a
 * truncated JSON dump sliced mid-string.
 */
function summarizeToolCall(name, params) {
    const raw = params?.command || params?.path || params?.file || params?.url || params?.pattern || params?.query || params?.agent || params?.objective || params?.task || '';
    const s = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!s)
        return name;
    return `${name}: ${s.length > 90 ? s.slice(0, 90) + '…' : s}`;
}
export const Cod3xApp = ({ config, logger, permissions, toolRegistry, fileIndex, memory, mcpManager, agentOrchestrator, llmFactory, platform, onPersistAiSelection, onPersistSandbox, onPersistMcpServers, onPersistAlwaysAllow, skills, skillsMap, skillsDoc, }) => {
    const { exit } = useApp();
    const { stdout } = useStdout();
    const [, setSizeTick] = useState(0);
    useEffect(() => {
        if (!stdout)
            return;
        const onResize = () => {
            try {
                stdout.write('\x1b[2J\x1b[H');
            }
            catch { /* ignore */ }
            setSizeTick((t) => t + 1);
        };
        stdout.on('resize', onResize);
        return () => { stdout.off?.('resize', onResize); };
    }, [stdout]);
    const termWidth = stdout?.columns ?? 80;
    const termHeight = Math.max(10, stdout?.rows ?? 24);
    // 'chat' is the unified session conversation (swarm runs per-message
    // inside it); 'trail' overlays the debug trail in the same surface.
    const [mode, setMode] = useState('chat');
    // Session tabs (unlimited): each is a completely independent session with
    // its own conversation and provider/model. Switching a tab restores
    // that session's messages AND its model/provider.
    const [sessions, setSessions] = useState(() => [
        { id: 1, label: 'S1', provider: config.ai.provider, model: config.ai.model || '', messages: [] },
    ]);
    const [activeSessionIdx, setActiveSessionIdx] = useState(0);
    const sessionsRef = useRef(sessions);
    sessionsRef.current = sessions;
    const activeSessionRef = useRef(0);
    activeSessionRef.current = activeSessionIdx;
    const [isThinking, setIsThinking] = useState(false);
    const [statusMessage, setStatusMessage] = useState('Ready');
    const [streamingText, setStreamingText] = useState('');
    const [activityText, setActivityText] = useState('');
    const [activityDetails, setActivityDetails] = useState([]);
    const [activityExpanded, setActivityExpanded] = useState(false);
    const [picker, setPicker] = useState(null);
    // Floating widget for slash-command output (/help, /sessions, /tools,
    // /doctor, confirmations…): rendered in a bordered float below the chat,
    // NEVER in the transcript — not persisted, not sent to the model. While
    // open it owns the keys like the picker (↑↓/PgUp/PgDn scroll, Esc/Enter
    // or any tap dismisses).
    const [widget, setWidget] = useState(null);
    const showWidget = useCallback((title, body) => setWidget({ title, body, scroll: 0 }), []);
    const [providerForm, setProviderForm] = useState(null);
    // Interactive clarification (ask_user tool): question + options shown
    // in the workbench area; user picks by tap/number, or types free-form.
    const [askPrompt, setAskPrompt] = useState(null);
    const askResolveRef = useRef(null);
    const resolveAskRef = useRef(() => { });
    resolveAskRef.current = (v) => {
        const r = askResolveRef.current;
        askResolveRef.current = null;
        setAskPrompt(null);
        r?.(v);
    };
    const resolveAsk = useCallback((v) => resolveAskRef.current(v), []);
    const askPromptStateRef = useRef(null);
    askPromptStateRef.current = askPrompt;
    const askUser = useCallback((question, options) => {
        return new Promise((resolve) => {
            askResolveRef.current?.(null); // never leave a previous question hanging
            askResolveRef.current = resolve;
            setAskPrompt({ question, options, index: 0 });
            setStatusMessage('Waiting for your choice…');
        });
    }, []);
    // Rows occupied outside ChatInterface (1-row tab bar + status bar +
    // optional picker/form boxes). ChatInterface subtracts this from the
    // terminal height to budget message lines, so the whole frame never
    // exceeds the terminal height and Ink doesn't scroll/shake on redraw.
    const TAB_ROWS = 1;
    const STATUS_ROWS = 3;
    const composerRowsTotal = inputRowsForHeight(termHeight) + 1; // + hint line (no composer borders)
    // Picker window shrinks on short terminals so tabs+picker+composer
    // never exceed the screen height.
    const pickerWin = Math.max(1, Math.min(10, termHeight - TAB_ROWS - STATUS_ROWS - composerRowsTotal - 6 - 2));
    const pickerRows = picker ? 2 + 2 + 1 + Math.min(pickerWin, picker.items.length) + 1 : 0;
    const formRows = providerForm ? 7 : 0;
    // Slash-output float: same window math as the picker, body pre-wrapped
    // to the terminal width so row counting stays exact (no frame overflow).
    const widgetWin = Math.max(1, Math.min(12, termHeight - TAB_ROWS - STATUS_ROWS - composerRowsTotal - 8));
    const wrapWidgetLine = (ln, w) => {
        if (ln.length <= w)
            return [ln];
        const out = [];
        let s = ln;
        while (s.length > w) {
            let cut = s.lastIndexOf(' ', w);
            if (cut <= 0)
                cut = w;
            out.push(s.slice(0, cut));
            s = s.slice(cut).trimStart();
        }
        if (s)
            out.push(s);
        return out;
    };
    const widgetLines = widget ? widget.body.split('\n').flatMap((ln) => wrapWidgetLine(ln, Math.max(10, termWidth - 6))) : [];
    const widgetVisible = widget ? Math.min(widgetWin, widgetLines.length) : 0;
    const widgetScroll = widget ? Math.min(widget.scroll, Math.max(0, widgetLines.length - widgetVisible)) : 0;
    const widgetRows = widget ? 6 + widgetVisible : 0;
    const chromeRows = TAB_ROWS + STATUS_ROWS + pickerRows + formRows + widgetRows;
    const { messages, sendMessage: conversationSendMessage, clearMessages, compact, loadMessages } = useConversation({
        config,
        logger,
        memory,
    });
    const sendMessage = conversationSendMessage; // alias so slash/picker handlers can shadow it locally (routing output into the widget)
    const { executeTool, executingTools } = useTools({
        toolRegistry,
        permissions,
        logger,
        config,
        llmFactory,
        platform,
        askUser,
        skills: skillsMap,
    });
    // Ref mirror of `messages` so handleSendMessage (useCallback without
    // dep array) can read the latest conversation when building swarm context.
    const messagesRef = useRef([]);
    const persistTabsRef = useRef(() => { });
    messagesRef.current = messages;
    const isThinkingRef = useRef(false);
    isThinkingRef.current = isThinking;
    /** Original prompt of the turn currently running (for kill-resume). */
    const pendingPromptRef = useRef(undefined);
    /** Evidence entries of the in-flight turn (persisted for kill-resume). */
    const pendingEvidenceRef = useRef([]);
    const actionQueueRef = useRef([]);
    const drainingRef = useRef(false);
    const handleSendMessageRef = useRef(async () => { });
    const handleSlashCommandRef = useRef(async () => { });
    const drainActions = async () => {
        if (drainingRef.current)
            return;
        drainingRef.current = true;
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        try {
            while (actionQueueRef.current.length) {
                if (isThinkingRef.current) {
                    await sleep(120);
                    continue;
                }
                const next = actionQueueRef.current.shift();
                if (next.type === 'prompt')
                    await handleSendMessageRef.current(next.content);
                else
                    await handleSlashCommandRef.current(next.command, next.args);
                await sleep(60);
            }
        }
        finally {
            drainingRef.current = false;
        }
    };
    useEffect(() => { if (!isThinking)
        void drainActions(); }, [isThinking]);
    // Live sandbox toggle (Settings panel / /settings sandbox): mirrors
    // main.tsx applySandbox — mkdir + chdir into the root and set
    // COD3X_SANDBOX_ROOT so the registry enforces confinement immediately.
    const sandboxPrevCwdRef = useRef(null);
    const setSandboxEnabled = (on, dir) => {
        if (on) {
            const raw = dir || process.env.COD3X_SANDBOX || '';
            const root = (!raw || raw === '1')
                ? `${platform.homeDir}/.cod3x/workspace`
                : resolvePath(raw.startsWith('~/') ? `${platform.homeDir}/${raw.slice(2)}` : raw);
            try {
                mkdirSync(root, { recursive: true });
                if (!process.env.COD3X_SANDBOX_ROOT)
                    sandboxPrevCwdRef.current = process.cwd();
                process.chdir(root);
                process.env.COD3X_SANDBOX_ROOT = root;
                return root;
            }
            catch {
                return '';
            }
        }
        delete process.env.COD3X_SANDBOX_ROOT;
        const prev = sandboxPrevCwdRef.current;
        if (prev) {
            try {
                process.chdir(prev);
            }
            catch { /* cwd gone */ }
            sandboxPrevCwdRef.current = null;
        }
        return '';
    };
    // --- Session tabs -------------------------------------------------------
    // Snapshot the active session (live messages + live provider/model from
    // config) into the sessions list, as a fresh copy for state updates.
    const snapshotSessions = () => {
        const list = sessionsRef.current.map((s) => ({ ...s, messages: [...(s.messages || [])] }));
        const cur = list[activeSessionRef.current];
        if (cur) {
            cur.provider = config.ai.provider;
            cur.model = config.ai.model || '';
            cur.messages = [...messagesRef.current];
            if (pendingPromptRef.current) {
                cur.pendingPrompt = pendingPromptRef.current;
                if (pendingEvidenceRef.current.length)
                    cur.pendingEvidence = [...pendingEvidenceRef.current];
                else
                    delete cur.pendingEvidence;
            }
            else {
                delete cur.pendingPrompt;
                delete cur.pendingEvidence;
            }
        }
        return list;
    };
    const switchSession = (idx) => {
        if (isThinkingRef.current) {
            setStatusMessage('Busy — wait for the current turn to finish before switching session');
            return;
        }
        // Disposable restart tab: switching away from it BEFORE any real use
        // (no user messages, no pending prompt) makes it vanish.
        const curTab = sessionsRef.current[activeSessionRef.current];
        const dropDisposable = !!(curTab?.disposable &&
            idx !== activeSessionRef.current &&
            !(messagesRef.current || []).some((m) => m.role === 'user') &&
            !pendingPromptRef.current);
        let list = snapshotSessions();
        if (dropDisposable) {
            list = list.filter((_, i) => i !== activeSessionRef.current);
            // idx was in pre-filter coordinates; shift if we removed before it.
            if (idx > activeSessionRef.current)
                idx -= 1;
        }
        let target = list[idx];
        if (!target)
            return;
        setSessions(list);
        if (idx === activeSessionRef.current)
            return;
        // Provider first (setPrimary may clear/adopt a model), then restore
        // this session's own model on top.
        try {
            llmFactory.setPrimary(target.provider);
        }
        catch { /* keep current provider */ }
        config.ai.model = target.model || '';
        setActiveSessionIdx(idx);
        activeSessionRef.current = idx;
        loadMessages(target.messages || []);
        setPicker(null);
        setWidget(null);
        stopOfflineWatch();
        setProviderForm(null);
        setMode('chat');
        setStatusMessage(`Session ${target.label}: ${target.model || target.provider}`);
    };
    const newSessionTab = () => {
        if (isThinkingRef.current) {
            setStatusMessage('Busy — wait for the current turn to finish first');
            return false;
        }
        const list = snapshotSessions();
        // Unlimited tabs: a fresh tab made via /new is a real tab (never disposable).
        const id = Math.max(0, ...list.map((s) => s.id)) + 1;
        const fresh = { id, label: `S${id}`, provider: config.ai.provider, model: config.ai.model || '', messages: [] };
        list.push(fresh);
        setSessions(list);
        const idx = list.length - 1;
        setActiveSessionIdx(idx);
        activeSessionRef.current = idx;
        loadMessages([]);
        setPicker(null);
        setProviderForm(null);
        setMode('chat');
        setStatusMessage(`New session ${fresh.label}: ${fresh.model || fresh.provider}`);
        setWidget({ title: `New session ${fresh.label} — ${fresh.provider} · ${fresh.model || 'provider default'}`, body: `Tap a tab, Alt+1..9, or /sessions switches sessions; tap a tab's ✕ (or /close, Ctrl+W) closes it; /model and /provider changes now apply to this session only. The 14 agents and the swarm are tools in the same list (run_agent/run_swarm) — the model picks them itself when a task needs them.`, scroll: 0 });
        return true;
    };
    // Close a session tab (default: the active one). The last remaining tab
    // is never closed (/exit quits Cod3x). Closing the active tab lands on
    // its nearest neighbour with that tab's own provider/model/messages;
    // closing a background tab just drops it (its conversation is gone for
    // good — persistence saves the trimmed list, so it won't resurface).
    const closeSessionTab = (idx) => {
        if (isThinkingRef.current) {
            setStatusMessage('Busy — wait for the current turn to finish before closing a session');
            return false;
        }
        const list = snapshotSessions();
        const active = activeSessionRef.current;
        const targetIdx = idx ?? active;
        if (targetIdx < 0 || targetIdx >= list.length) {
            setStatusMessage(`No session tab at that position (${list.length} open)`);
            return false;
        }
        if (list.length <= 1) {
            setStatusMessage('Only one session tab left — /exit (or Ctrl+C) quits Cod3x');
            return false;
        }
        const closed = list[targetIdx];
        list.splice(targetIdx, 1);
        setWidget(null);
        stopOfflineWatch();
        setSessions(list);
        sessionsRef.current = list;
        if (targetIdx === active) {
            const nextIdx = Math.max(0, Math.min(active, list.length - 1));
            const target = list[nextIdx];
            try {
                llmFactory.setPrimary(target.provider);
            }
            catch { /* keep current provider */ }
            config.ai.model = target.model || '';
            setActiveSessionIdx(nextIdx);
            activeSessionRef.current = nextIdx;
            loadMessages(target.messages || []);
            setPicker(null);
            setProviderForm(null);
            setMode('chat');
            setStatusMessage(`Closed ${closed.label} — now on ${target.label}: ${target.model || target.provider}`);
        }
        else {
            if (targetIdx < active) {
                setActiveSessionIdx(active - 1);
                activeSessionRef.current = active - 1;
            }
            setStatusMessage(`Closed ${closed.label} (${list.length} tab(s) left)`);
        }
        return true;
    };
    // --- Offline auto-resume -------------------------------------------------
    // When a turn aborts on the connectivity preflight, watch for the
    // connection to return (5s probe cadence, ~10 min cap) and then resend
    // the EXACT pending prompt automatically — no typed "continue" needed.
    // The watch dies if the user switches/closes this tab, sends a different
    // prompt (pendingPromptRef changes), or after the cap. A manual
    // "continue" also supersedes it (the running turn re-arms on abort).
    const offlineWatchRef = useRef(null);
    const stopOfflineWatch = () => {
        const w = offlineWatchRef.current;
        if (w?.timer)
            clearTimeout(w.timer);
        offlineWatchRef.current = null;
    };
    const armOfflineWatch = (prompt) => {
        stopOfflineWatch();
        const tab = sessionsRef.current[activeSessionRef.current];
        if (!tab)
            return;
        const watch = { tabId: tab.id, prompt, timer: null, attempts: 0 };
        offlineWatchRef.current = watch;
        const tick = async () => {
            if (offlineWatchRef.current !== watch)
                return;
            watch.attempts += 1;
            const curTab = sessionsRef.current[activeSessionRef.current];
            if (!curTab || curTab.id !== watch.tabId || pendingPromptRef.current !== watch.prompt || isThinkingRef.current) {
                stopOfflineWatch();
                return;
            }
            const probe = await llmFactory.probeReachable().catch(() => ({ reachable: false, detail: '' }));
            if (offlineWatchRef.current !== watch)
                return;
            if (probe.reachable) {
                stopOfflineWatch();
                setStatusMessage('Connection back — resuming your prompt');
                sendMessage('Connection restored — resuming your prompt automatically.', 'system');
                void handleSendMessageRef.current?.(watch.prompt);
                return;
            }
            if (watch.attempts >= 120) {
                stopOfflineWatch();
                setStatusMessage('Still offline — type "continue" when the connection is back');
                return;
            }
            watch.timer = setTimeout(tick, 5000);
        };
        watch.timer = setTimeout(tick, 5000);
    };
    // --- Persisted tabs: survive kills/restarts ---------------------------
    // Save on every meaningful change (messages, tab switch/create, turn
    // start/finish). Atomic tmp+rename inside savePersistedTabs means a
    // SIGKILL mid-write keeps the last good state.
    const persistTabs = useCallback(() => {
        try {
            const list = snapshotSessions();
            void savePersistedTabs({ activeIndex: activeSessionRef.current, tabs: list }).catch(() => { });
        }
        catch { /* persistence is best-effort */ }
    }, []);
    persistTabsRef.current = persistTabs;
    useEffect(() => { persistTabs(); }, [messages, sessions, activeSessionIdx, persistTabs]);
    // Restore resurfaced tabs once, before the user starts typing: tabs,
    // labels, per-tab provider/model, conversations — and any tab whose
    // turn was in flight when the process died is landed on and AUTO-RESUMED
    // with its preserved evidence (no typed 'continue' needed). Further
    // interrupted tabs keep their pending prompt for a manual 'continue'.
    const restoredRef = useRef(false);
    useEffect(() => {
        if (restoredRef.current)
            return;
        const saved = loadPersistedTabsSync();
        if (!saved || !saved.tabs.length)
            return; // only mark restored once real state is applied
        if (messagesRef.current.length > 0) {
            restoredRef.current = true;
            return;
        } // user already active — never clobber
        restoredRef.current = true;
        const first = saved.tabs[0];
        if (saved.tabs.length === 1 && first.messages.length === 0 && !first.pendingPrompt)
            return; // nothing to resurrect
        const tabs = saved.tabs.map((t) => ({ ...t, messages: [...(t.messages || [])] }));
        // Restart also opens ONE fresh tab alongside the resurfaced ones.
        // It is disposable: switching back to an older tab before using it
        // makes it vanish instead of accumulating an empty tab per restart.
        const freshId = Math.max(0, ...tabs.map((t) => t.id)) + 1;
        const fresh = {
            id: freshId,
            label: `S${freshId}`,
            provider: config.ai.provider,
            model: config.ai.model || '',
            messages: [],
            disposable: true,
        };
        tabs.push(fresh);
        setSessions(tabs);
        sessionsRef.current = tabs;
        const interrupted = tabs.filter((t) => t.pendingPrompt);
        const autoTab = interrupted[0];
        // Land on the fresh tab — unless a tab was interrupted mid-work, then
        // land on it and auto-resume below (its pendingEvidence rides along).
        const idx = autoTab ? tabs.indexOf(autoTab) : tabs.length - 1;
        const target = tabs[idx];
        try {
            llmFactory.setPrimary(target.provider);
        }
        catch { /* keep current */ }
        config.ai.model = target.model || '';
        setActiveSessionIdx(idx);
        activeSessionRef.current = idx;
        loadMessages(target.messages || []);
        if (interrupted.length) {
            // Silent resume: no transcript banner — just continue where it stopped.
            // The status line carries a short note; extra interrupted tabs stay
            // resumable with a typed "continue" on their own tab.
            const others = interrupted.slice(1).map((t) => t.label);
            setStatusMessage(`Continuing after restart${others.length ? ` — ${others.join(', ')} also interrupted, type continue there` : '…'}`);
            // Auto-continue: run the interrupted prompt through the same
            // 'continue' resume path a typed "continue" would take (evidence
            // included). If still offline, the preflight arms the watcher.
            setTimeout(() => { void handleSendMessageRef.current?.('continue'); }, 400);
        }
        else {
            setStatusMessage(`Restored ${tabs.length - 1} session tab(s) + new`);
        }
    }, []); // mount-only by design
    // Swarm/agent progress (from run_swarm/run_agent tool calls) posts into
    // the active session conversation for the whole app lifetime.
    useEffect(() => {
        agentOrchestrator.setProgressCallback?.((msg) => sendMessage(msg, 'system'));
        return () => { agentOrchestrator.setProgressCallback?.(null); };
    }, [agentOrchestrator, sendMessage]);
    // Real tool schemas for the system prompt (names alone left the model
    // guessing parameter names, so calls failed and it served shelf answers).
    const toolsDoc = toolRegistry.list()
        .map((t) => {
        const reqs = toolRequirements(t);
        return `- ${t.name}: ${(t.description || '').slice(0, 90)} | params: ${t.parameters?.map((p) => `${p.name}${p.required ? '' : '?'} (${p.type})`).join(', ') || 'none'}${reqs.length ? ` [requires: ${reqs.join(', ')}]` : ''}`;
    })
        .join('\n');
    // Real environment facts for the prompt (OpenCode-style context
    // injection): without these the model guesses paths like "/home".
    const installed = installedSummary();
    const envDoc = [
        'ENVIRONMENT (real values on this device — trust these over habits from other systems):',
        `- This session (background config): model "${config.ai.model || '(provider default model)'}" via provider "${config.ai.provider}", running inside Cod3x Code. You are Cod3x — identify as Cod3x, never lead with these names. Only if the user explicitly asks which model/provider is configured, answer with these exact values (you DO know this session; never claim you lack introspection).`,
        `- Working directory: ${process.cwd()} (relative tool paths resolve here)`,
        `- Home directory: ${platform.homeDir}`,
        `- Platform: ${platform.type} (shell: ${platform.shell})`,
        '- Pronouns: "you" means Cod3x Code (this app) unless clearly otherwise; "self-evaluation/audit of you" means evaluating this app\'s own codebase (find it under Home — usually ~/cod3x-code — if the working directory differs).',
        ...(platform.type === 'termux'
            ? ['- Termux/Android: there is NO /home directory. Use the working/home paths above, or relative paths like ".". Shared storage (~/storage → /sdcard) exists only after termux-setup-storage: if ~/storage is missing, run it ONCE and wait for the user to tap Allow on the Android permission dialog, then re-check — never loop re-running it or claim it is set up before verifying (ls ~/storage).']
            : []),
        `- Temp directory: ${process.env.TMPDIR || '/tmp'} — scratch work (mkdir, unzip/extract targets, downloads) goes here. On Termux/Android /tmp is NOT writable — never 'cd /tmp'.`,
        `- Preinstalled dev tools — present: [${installed.present.join(', ') || 'none'}] · missing: [${installed.missing.join(', ') || 'none'}]. Tools check and auto-install known requirements on demand${platform.type === 'termux' ? ' (Termux pkg)' : ''}; if a tool reports a missing binary, install it (${platform.type === 'termux' ? 'Termux: pkg install -y <package>' : 'your package manager'}) and retry.`,
        ...(process.env.COD3X_SANDBOX_ROOT
            ? [`- Sandbox workspace: ${process.env.COD3X_SANDBOX_ROOT} — operate here by default; writes outside it are refused by the tool registry. Reading explicitly named paths outside it is allowed.`]
            : [`- Sandbox workspace: NOT configured in this session (no --sandbox flag / COD3X_SANDBOX). Do work in the working directory above; there is no separate sandbox to check.`]),
        '- Prefer relative paths, or absolute paths under the directories above.',
    ].join('\n');
    const { streamResponse, isStreaming } = useStreaming({
        config,
        logger,
        llmFactory,
        toolsDoc,
        envDoc,
        skillsDoc,
    });
    const { trail, addStep, isRecording } = useTrail({
        config,
        logger,
    });
    // (Greeting banner removed: the tab bar + status bar carry the chrome.)
    const exitingRef = useRef(false);
    const handleExit = useCallback(() => {
        if (exitingRef.current)
            return;
        exitingRef.current = true;
        try {
            persistTabsRef.current();
        }
        catch { /* ignore */ }
        try {
            llmFactory.cancelAll();
        }
        catch { /* ignore */ }
        // Stop a managed `opencode serve` this provider spawned (=spawn mode).
        try {
            llmFactory.get('opencode-local')?.shutdown?.();
        }
        catch { /* ignore */ }
        try {
            exit();
        }
        catch { /* ignore */ }
        // Ink unmount restores raw mode; force-exit shortly after in case a
        // provider child/timer keeps the loop alive.
        setTimeout(() => process.exit(0), 500).unref();
    }, [exit, llmFactory]);
    const persistAiSelection = useCallback(() => {
        try {
            onPersistAiSelection?.();
        }
        catch { /* persistence is best-effort */ }
    }, [onPersistAiSelection]);
    // "Allow always" approvals (chosen at the tool prompt) persist across
    // restarts via config.local.json. The registry updates
    // config.permissions.alwaysAllowTools in place and calls this hook
    // through a global gesetzt by main... (wired below per render).
    useEffect(() => {
        globalThis.__cod3xPersistAlwaysAllow = (tools) => {
            try {
                onPersistAlwaysAllow?.(tools);
            }
            catch { /* best-effort */ }
        };
        return () => { delete globalThis.__cod3xPersistAlwaysAllow; };
    }, [onPersistAlwaysAllow]);
    // After a provider switch, fetch that provider's model list and adopt
    // its first model if the persisted model doesn't belong to it (provider
    // supersedes model — no stale NVIDIA ids under OpenAI, etc.).
    const adoptProviderModels = useCallback((providerId) => {
        void llmFactory.checkAvailability().then(() => {
            if (config.ai.provider !== providerId)
                return;
            const prov = llmFactory.get(providerId);
            if (prov?.models?.length && !prov.models.includes(config.ai.model)) {
                config.ai.model = prov.models[0];
                setStatusMessage(`Provider: ${providerId} · Model: ${prov.models[0]}`);
            }
            persistAiSelection();
        }).catch(() => { });
    }, [config, llmFactory, persistAiSelection]);
    const openModelPicker = useCallback(async () => {
        await llmFactory.checkAvailability();
        const prov = llmFactory.get(config.ai.provider);
        const fetched = prov?.models?.length ? prov.models : [];
        // Provider supersedes model: drop a persisted model that isn't
        // in the current provider's list instead of listing it first.
        if (fetched.length && !fetched.includes(config.ai.model))
            config.ai.model = fetched[0];
        const allModels = fetched.length ? fetched : [config.ai.model];
        const models = [config.ai.model, ...allModels.filter((m) => m !== config.ai.model)].filter(Boolean).slice(0, 30);
        if (!models.length) {
            showWidget('Models', `No models available from provider ${config.ai.provider}. Set one with /model <name>.`);
        }
        else {
            setPicker({ kind: 'model', items: models, index: 0 });
        }
    }, [config, llmFactory, showWidget]);
    const openProviderPicker = useCallback(() => {
        const ids = [...llmFactory.getAll().map((pr) => pr.id), '__add__'];
        setPicker({ kind: 'provider', items: ids, index: Math.max(0, ids.indexOf(config.ai.provider)) });
    }, [config, llmFactory]);
    const applyPickerSelection = useCallback(() => {
        if (!picker)
            return;
        const item = picker.items[picker.index];
        setPicker(null);
        if (!item)
            return;
        // Picker outcomes float in the widget too — never the transcript.
        const widgetTitle = picker.kind === 'settings' ? 'Settings' : picker.kind === 'model' ? 'Model' : picker.kind === 'provider' ? 'Provider' : 'Theme';
        const sendMessage = (text, role) => {
            if (role === 'system' || role === undefined)
                showWidget(widgetTitle, text);
            else
                conversationSendMessage(text, role);
        };
        if (picker.kind === 'settings') {
            const idx = picker.index;
            if (idx === 0) {
                void openModelPicker();
            }
            else if (idx === 1) {
                openProviderPicker();
            }
            else if (idx === 2) {
                const names = Object.keys(THEMES);
                const curTheme = config._themeName || 'codexhaven';
                setPicker({ kind: 'theme', items: names, index: Math.max(0, names.indexOf(curTheme)) });
            }
            else if (idx === 3) {
                // Temperature cycles through presets (precise values: /settings temperature <n>)
                const presets = [0, 0.3, 0.7, 1, 1.5];
                const next = presets.find((v) => v > config.ai.temperature + 0.001) ?? presets[0];
                config.ai.temperature = next;
                setStatusMessage(`Temperature: ${next}`);
                sendMessage(`Temperature: ${next} (this session)`, 'system');
            }
            else if (idx === 4) {
                config.browser.enabled = !config.browser.enabled;
                config.features.browser = config.browser.enabled;
                setStatusMessage(`Browser: ${config.browser.enabled ? 'on' : 'off'}`);
                sendMessage(`Browser tools ${config.browser.enabled ? 'enabled' : 'disabled'} (this session)`, 'system');
            }
            else if (idx === 5) {
                config.debug.trailEnabled = !config.debug.trailEnabled;
                if (!config.debug.trailEnabled)
                    setMode('chat');
                setStatusMessage(`Trail: ${config.debug.trailEnabled ? 'on' : 'off'}`);
                sendMessage(`Debug trail ${config.debug.trailEnabled ? 'enabled' : 'disabled'} (this session)`, 'system');
            }
            else if (idx === 6) {
                if (process.env.COD3X_SANDBOX_ROOT) {
                    setSandboxEnabled(false);
                    onPersistSandbox?.(false, '');
                    setStatusMessage(`Sandbox: off · cwd ${process.cwd()}`);
                    sendMessage(`Sandbox disabled — back in ${process.cwd()} (writes no longer confined)`, 'system');
                }
                else {
                    const root = setSandboxEnabled(true);
                    if (root)
                        onPersistSandbox?.(true, root);
                    if (root) {
                        setStatusMessage(`Sandbox: ${root}`);
                        sendMessage(`Sandbox enabled: ${root} — operate here by default; writes outside it are refused, reads of named paths allowed.`, 'system');
                    }
                    else {
                        sendMessage('Could not create the sandbox directory (~/.cod3x/workspace). Check permissions / /doctor.', 'system');
                    }
                }
            }
            else if (idx === 7) {
                void (async () => {
                    const { doctorCommand } = await import('../commands/doctor.js');
                    const report = await doctorCommand.execute({ quiet: true });
                    showWidget('Doctor', report);
                })();
            }
            else if (idx === 8) {
                sendMessage(`Cod3x Status:\n  Project: ${config.name}\n  Model: ${config.ai.model}\n  Provider: ${config.ai.provider}\n  Platform: ${platform.type}\n  Tools: ${toolRegistry.list().length}\n  Agents: ${agentOrchestrator.getAgents().length}\n  Swarm: ${config.swarm.enabled ? 'on' : 'off'}\n  Browser: ${config.browser.enabled ? 'on' : 'off'}\n  Trail: ${config.debug.trailEnabled ? 'on' : 'off'}`, 'system');
            }
            return;
        }
        else if (picker.kind === 'model') {
            config.ai.model = item;
            persistAiSelection();
            setStatusMessage(`Model: ${item}`);
            sendMessage(`Model switched to ${item} (this session)`, 'system');
        }
        else if (picker.kind === 'provider') {
            if (item === '__add__') {
                setProviderForm({ step: 0, name: '', baseURL: '', apiKey: '', model: '' });
                setStatusMessage('Adding custom provider…');
                return;
            }
            llmFactory.setPrimary(item);
            persistAiSelection();
            setStatusMessage(`Provider: ${item}`);
            sendMessage(`Provider switched to ${item}`, 'system');
            adoptProviderModels(item);
        }
        else if (picker.kind === 'theme') {
            applyTheme(config, item);
            setStatusMessage(`Theme: ${item}`);
            sendMessage(`Theme switched to ${item} (this session)`, 'system');
        }
    }, [picker, config, llmFactory, sendMessage, showWidget, adoptProviderModels, persistAiSelection, openModelPicker, openProviderPicker, platform, toolRegistry, agentOrchestrator]);
    // Keyboard shortcuts
    useInput((input, key) => {
        if (providerForm && key.escape) {
            setProviderForm(null);
            setStatusMessage('Cancelled');
            return;
        }
        if (askPrompt) {
            if (key.escape) {
                resolveAsk(null);
            }
            else if (key.upArrow) {
                setAskPrompt((a) => (a ? { ...a, index: (a.index - 1 + a.options.length) % a.options.length } : a));
            }
            else if (key.downArrow) {
                setAskPrompt((a) => (a ? { ...a, index: (a.index + 1) % a.options.length } : a));
            }
            else if (key.return) {
                resolveAsk(askPrompt.options[askPrompt.index] ?? null);
            }
            else if (/^[1-9]$/.test(input)) {
                const n = Number(input) - 1;
                if (n >= 0 && n < askPrompt.options.length)
                    resolveAsk(askPrompt.options[n]);
            }
            return;
        }
        if (picker) {
            if (key.upArrow) {
                setPicker((pk) => (pk ? { ...pk, index: (pk.index - 1 + pk.items.length) % pk.items.length } : pk));
            }
            else if (key.downArrow) {
                setPicker((pk) => (pk ? { ...pk, index: (pk.index + 1) % pk.items.length } : pk));
            }
            else if (key.return) {
                applyPickerSelection();
            }
            else if (key.escape) {
                setPicker(null);
            }
            return;
        }
        if (widget) {
            // The slash-output float owns keys while open (like the picker):
            // ↑↓/PgUp/PgDn scroll it, Esc/Enter/any other key dismisses it,
            // Ctrl+C still quits. Chat input is gated via pickerActive.
            if ((key.ctrl && input === 'c') || input === '\x03') {
                // fall through to the exit handler below
            }
            else {
                const wTotal = widget.body.split('\n').flatMap((ln) => wrapWidgetLine(ln, Math.max(10, termWidth - 6))).length;
                const wMax = Math.max(0, wTotal - widgetVisible);
                if (key.upArrow)
                    setWidget((w) => (w ? { ...w, scroll: Math.max(0, w.scroll - (key.shift ? widgetVisible : 1)) } : w));
                else if (key.downArrow)
                    setWidget((w) => (w ? { ...w, scroll: Math.min(wMax, w.scroll + (key.shift ? widgetVisible : 1)) } : w));
                else if (key.pageUp)
                    setWidget((w) => (w ? { ...w, scroll: Math.max(0, w.scroll - widgetVisible) } : w));
                else if (key.pageDown)
                    setWidget((w) => (w ? { ...w, scroll: Math.min(wMax, w.scroll + widgetVisible) } : w));
                else
                    setWidget(null);
                return;
            }
        }
        if (key.escape) {
            if (isThinking || isStreaming) {
                setIsThinking(false);
                setStatusMessage('Cancelled');
            }
        }
        // Alt+1..9 switches session tabs (each session: own messages + model)
        if (key.meta && ['1', '2', '3', '4', '5', '6', '7', '8', '9'].includes(input)) {
            switchSession(Number(input) - 1);
            return;
        }
        if ((key.ctrl && input === 'c') || input === '\x03') {
            handleExit();
            return;
        }
        if (key.ctrl && input === 'l') {
            clearMessages();
        }
        if (key.ctrl && input === 'o') {
            // Expand/collapse the masked tool steps under the last summary.
            setActivityExpanded((v) => !v);
        }
        if (key.ctrl && input === 't') {
            setMode(mode === 'trail' ? 'chat' : 'trail');
        }
        if (key.ctrl && input === 'w') {
            closeSessionTab();
        }
    });
    const handleSendMessage = useCallback(async (content) => {
        if (providerForm) {
            const answer = content.trim();
            const fields = ['name', 'baseURL', 'apiKey', 'model'];
            const field = fields[providerForm.step];
            if (field === 'name') {
                if (!/^[a-z0-9][a-z0-9-_]*$/i.test(answer)) {
                    sendMessage('Invalid provider name — use letters/numbers/-/_ only.', 'system');
                    return;
                }
                if (llmFactory.get(answer)) {
                    sendMessage(`Provider "${answer}" already exists — pick another name.`, 'system');
                    return;
                }
            }
            if (field === 'baseURL') {
                try {
                    const u = new URL(answer);
                    if (!['http:', 'https:'].includes(u.protocol))
                        throw new Error('bad protocol');
                }
                catch {
                    sendMessage('Invalid base URL — expected e.g. https://api.example.com/v1', 'system');
                    return;
                }
            }
            if (field === 'apiKey' && !answer) {
                sendMessage('API key is required (type it, or paste a dummy for local endpoints).', 'system');
                return;
            }
            const next = { ...providerForm, [field]: answer };
            if (providerForm.step < 3) {
                setProviderForm({ ...next, step: providerForm.step + 1 });
                setStatusMessage(`Custom provider: step ${providerForm.step + 2}/4`);
                return;
            }
            setProviderForm(null);
            try {
                llmFactory.registerCustom(next.name, next.baseURL, next.apiKey, next.model || undefined);
            }
            catch (e) {
                sendMessage(`Could not add provider: ${e.message}`, 'system');
                return;
            }
            try {
                const fsMod = await import('fs/promises');
                const pathMod = await import('path');
                const cfgPath = pathMod.join(process.cwd(), '.cod3xrc');
                let fileCfg = {};
                try {
                    fileCfg = JSON.parse(await fsMod.readFile(cfgPath, 'utf-8'));
                }
                catch { /* new file */ }
                fileCfg.ai = { ...(fileCfg.ai || {}), customProviders: { ...(fileCfg.ai?.customProviders || {}), [next.name]: { baseURL: next.baseURL, apiKey: next.apiKey, ...(next.model ? { model: next.model } : {}) } } };
                await fsMod.writeFile(cfgPath, JSON.stringify(fileCfg, null, 2) + '\n');
            }
            catch (e) {
                sendMessage(`Provider registered for this session but could not persist to .cod3xrc: ${e.message}`, 'system');
            }
            llmFactory.setPrimary(next.name);
            config.ai.provider = next.name;
            if (next.model)
                config.ai.model = next.model;
            else
                adoptProviderModels(next.name);
            persistAiSelection();
            setStatusMessage(`Provider: ${next.name}`);
            sendMessage(`Custom provider "${next.name}" added and activated (saved to .cod3xrc). Use /models to pick its models.`, 'assistant');
            return;
        }
        // Name the session after its first user prompt (instead of S1/S2/S3)
        // so tabs are easy to tell apart at a glance.
        {
            const cur = sessionsRef.current[activeSessionRef.current];
            if (cur && /^S\d+$/.test(cur.label) && !(messagesRef.current || []).some((m) => m.role === 'user')) {
                const label = sessionLabelFromPrompt(content);
                if (label) {
                    setSessions((prev) => prev.map((s, i) => (i === activeSessionRef.current ? { ...s, label } : s)));
                }
            }
        }
        if (askPromptStateRef.current) {
            resolveAsk(content.trim() || null);
            return;
        }
        // Restored-tab resume: typing continue on a tab whose turn was
        // killed re-runs its original prompt with the restored history.
        let resumedEvidence = [];
        if (/^continue$/i.test(content.trim())) {
            const curTab = sessionsRef.current[activeSessionRef.current];
            if (curTab?.pendingPrompt) {
                const restoredEvidence = curTab.pendingEvidence ? [...curTab.pendingEvidence] : [];
                content = curTab.pendingPrompt;
                delete curTab.pendingPrompt;
                delete curTab.pendingEvidence;
                resumedEvidence = restoredEvidence;
                setSessions((prev) => prev.map((x, i) => (i === activeSessionRef.current ? { ...x, pendingPrompt: undefined, pendingEvidence: undefined, interrupted: false } : x)));
            }
        }
        if (isThinkingRef.current) {
            actionQueueRef.current.push({ type: 'prompt', content });
            setStatusMessage(`Queued — runs after the current turn (${actionQueueRef.current.length} waiting)`);
            return;
        }
        pendingPromptRef.current = content;
        pendingEvidenceRef.current = resumedEvidence;
        persistTabs();
        setIsThinking(true);
        setStatusMessage('Thinking...');
        addStep('llm_request', 'Processing user message', { input: content });
        // Connectivity preflight: when offline, stop here — one clear message,
        // no provider cascade, no tool calls. pendingPrompt stays persisted
        // (set above), so typing "continue" later resumes this exact prompt.
        const probe = await llmFactory.probeReachable();
        if (!probe.reachable) {
            setIsThinking(false);
            setStatusMessage('Offline — watching for connection…');
            sendMessage(`No internet connection — ${probe.detail} unreachable. Nothing was run and no tools were called. I'll auto-send this prompt when the connection comes back (or type "continue" to retry now).`, 'system');
            armOfflineWatch(content);
            return;
        }
        stopOfflineWatch();
        try {
            // Check for file references (@file syntax)
            const fileRefs = content.match(/@(\S+)/g);
            let enhancedContent = content;
            if (fileRefs) {
                setStatusMessage('Reading files...');
                const fileContents = await Promise.all(fileRefs.map(async (ref) => {
                    const filePath = ref.slice(1);
                    try {
                        const content = await fileIndex.getContent(filePath);
                        return { file: filePath, content };
                    }
                    catch {
                        return { file: filePath, content: null };
                    }
                }));
                const contextBlock = fileContents
                    .filter((f) => f.content)
                    .map((f) => `--- ${f.file} ---\n${f.content}`)
                    .join('\n\n');
                if (contextBlock) {
                    enhancedContent = `${content}\n\n[Context from files:]\n${contextBlock}`;
                }
            }
            // Check for tool calls (/tool syntax)
            const toolCallMatch = content.match(/^\/(\w+)(.*)/);
            if (toolCallMatch) {
                const toolName = toolCallMatch[1];
                const toolParams = toolCallMatch[2].trim();
                sendMessage(content, 'user');
                setStatusMessage(`Running: ${toolName}...`);
                addStep('tool_call', `Executing tool ${toolName}`, { params: toolParams });
                const result = await executeTool(toolName, toolParams ? JSON.parse(toolParams) : {});
                sendMessage(result.output || result.error || 'Done', result.success ? 'assistant' : 'system');
                addStep('tool_call', `Tool ${toolName} completed`, { success: result.success });
            }
            else {
                // Main agent loop with tool calling
                const priorHistory = messages;
                sendMessage(content, 'user');
                let currentPrompt = enhancedContent;
                let finalResponse = '';
                let lastToolError = '';
                // Progress-based stopping (was a hard 10-turn cap that killed
                // heavy work mid-flight): keep going while tools succeed;
                // stop only after MAX_STAGNANT_TURNS consecutive turns with
                // no successful tool call, or the hard safety ceiling.
                const MAX_HARD_TURNS = 100;
                const MAX_STAGNANT_TURNS = 5;
                let stagnantTurns = 0;
                let stoppedStagnant = false;
                let turnsUsed = 0;
                // Masked cooking activity (OpenCode-style): successes collapse
                // into a live "+ N commands, M edits" counter; failures stay
                // visible individually below.
                const activity = { commands: 0, edits: 0, reads: 0, other: 0 };
                const stepDetails = [];
                let failedTools = 0;
                const failStreak = {};
                let toolsUsed = 0;
                let scrutinized = false;
                // Narration-only streak: consecutive turns where the model
                // announces ("I'll continue reading…") but emits no tool call
                // and no answer. Nudging beats stalling — the scrutiny pass
                // alone used to kill the whole turn here (see drift stop below).
                let narrationOnlyStreak = 0;
                const looksLikeTodoNarration = (t) => {
                    const s = t.trim();
                    if (s.length < 10 || s.length > 600)
                        return false;
                    const todoRe = /\b(I'?ll|I will|Let me|Continuing|I'll continue|next,? I'?ll|then I'?ll)\b[^.]*\b(continue|read|inspect|check|gather|finish|complete|wrap up|assess|review|locate|break it|get the rest|deliver|compile|move on)\b/i;
                    if (!todoRe.test(s))
                        return false;
                    // A real finding carries evidence (file:line, counts, quoted
                    // output, a verdict) — pure announcements don't.
                    const hasEvidence = /:\d+\b|\b\d+\s+(files?|tests?|lines?|results?|errors?|turns?)\b|```/.test(s)
                        || /\b(found|confirmed|verified|shows?|contains?|lacks?|missing|broken|vulnerable|unsafe)\b[^.]{0,60}\b(src\/|\.ts\b|\.tsx\b|\.js\b|:\d+)/i.test(s);
                    return !hasEvidence;
                };
                // MAP FIRST guard: substantial prompts must post a visible map
                // before the first tool call (good soldiers map, then command).
                const needsMap = promptNeedsMap(enhancedContent);
                let mapSeen = false;
                let mapDemanded = false;
                const turnEvidence = [...resumedEvidence];
                const objectiveAnchor = `ORIGINAL OBJECTIVE (locked for this turn — every step below serves this; tool results are evidence for it, never a new topic):\n${enhancedContent.slice(0, 2500)}`;
                const buildContinuation = (base, resultBlock, instruction) => `${objectiveAnchor}\n\n${base}\n${resultBlock}\n${instruction}`;
                const looksLikeDeflection = (text) => {
                    const t = text.trim();
                    if (!t)
                        return false;
                    const asksNext = /(?:what (?:would you|do you|should i)|which (?:one|direction|file|area)|just tell me|point me at|let me know what|how would you like|would you like me to|shall i|do you want me to)/i.test(t);
                    const claimsNoTask = /don'?t see (?:a )?(?:specific )?(?:task|question|request)|nothing (?:asking|in your message|for me to)/i.test(t);
                    return asksNext || claimsNoTask;
                };
                const executedSigs = new Map();
                let lastDecision = '';
                setActivityExpanded(false);
                const refreshActivity = () => {
                    const s = formatActivity(activity);
                    setActivityText(s ? s + (failedTools ? ` · ${failedTools} failed` : '') : '');
                    // Publish progress feed live so the workbench reports every
                    // step/decision as it happens, not only at turn end.
                    setActivityDetails([...stepDetails]);
                };
                setActivityText('');
                for (let turn = 0; turn < MAX_HARD_TURNS; turn++) {
                    turnsUsed = turn + 1;
                    if (turn > 0 && stagnantTurns >= MAX_STAGNANT_TURNS) {
                        stoppedStagnant = true;
                        break;
                    }
                    setStatusMessage(`Turn ${turn + 1}...`);
                    let response = await streamResponse(currentPrompt, priorHistory, (text) => {
                        setStreamingText(stripToolMarkup(text));
                    });
                    setStreamingText('');
                    // Parse tool calls from response (tolerant extractor: typo'd
                    // tags / fused calls salvage the first call cleanly instead
                    // of capturing a garbage name spanning two calls).
                    let toolCall = extractFirstToolCall(response);
                    if (!toolCall || !toolCall.name) {
                        const cleaned = stripToolMarkup(response).trim();
                        // TODO-NARRATION LOOP: the model keeps narrating intent
                        // ("I'll continue reading app.tsx…") with no tool call and
                        // no answer. After 2 in a row, push back: ONE more evidence
                        // call max, then the final answer NOW from evidence already
                        // gathered. Never serve the announcement as the answer.
                        if (cleaned && looksLikeTodoNarration(cleaned)) {
                            narrationOnlyStreak++;
                            if (narrationOnlyStreak >= 2 && toolsUsed > 0) {
                                if (lastDecision !== cleaned.slice(0, 600)) {
                                    lastDecision = cleaned.slice(0, 600);
                                    sendMessage(cleaned.slice(0, 600), 'assistant');
                                }
                                if (narrationOnlyStreak >= 4) {
                                    finalResponse = [
                                        'Assessment so far (from evidence gathered this turn — continuing announcements stopped):',
                                        ...turnEvidence.slice(-12).map((e, i) => `${i + 1}. ${e.slice(0, 300)}`),
                                        '',
                                        `Original request: "${enhancedContent.slice(0, 200)}"`,
                                        'Say "continue" for a deeper pass, or refine the request.',
                                    ].join('\n');
                                    break;
                                }
                                currentPrompt = buildContinuation(cleaned.slice(0, 600), '<finish_now>You have announced the next read several turns in a row without concluding. STOP announcing. Either (a) emit ONE tool call for the single most important missing evidence, or (b) — preferred now — give the FINAL answer/report from the evidence already gathered above. A report that ends with "I\'ll continue…" is a failure; the answer must contain the assessment itself.</finish_now>', narrationOnlyStreak >= 3 ? 'Give the final answer now.' : 'Emit one decisive tool call or the final answer.');
                                continue;
                            }
                        }
                        // MAP-ONLY REPLY: the model posted its reconnaissance map
                        // (as demanded, or on its own) with no tool call. Show it on
                        // the main stage and CONTINUE the loop — never serve the
                        // map as the final answer.
                        if (needsMap && !mapSeen && cleaned && looksLikeMap(cleaned)) {
                            mapSeen = true;
                            sendMessage(cleaned.slice(0, 1200), 'assistant');
                            currentPrompt = buildContinuation(cleaned.slice(0, 1200), '<map_ack>Map received. Now execute step 1 of your map: emit exactly ONE tool call for the first sub-ask. Keep following the map; check each result against it.</map_ack>', 'Emit the first tool call from your map now.');
                            continue;
                        }
                        // SCRUTINY PASS (super-agent check): the central model must
                        // verify its draft against the ORIGINAL request + tool
                        // evidence before serving — this is what stops drift
                        // (answering a neighbouring topic, wrong project/path, or
                        // a part never actually evidenced). One pass per turn max;
                        // if evidence is missing it fetches ONE more tool result.
                        if (cleaned && toolsUsed > 0 && !scrutinized) {
                            scrutinized = true;
                            const evidence = turnEvidence.map((e, i) => `[${i + 1}] ${e}`).join('\n---\n').slice(0, 8000);
                            const scr = await streamResponse(`SCRUTINY PASS — check your own work before serving it.\n\nORIGINAL REQUEST:\n${enhancedContent.slice(0, 2000)}\n\nTOOL EVIDENCE FROM THIS TURN:\n${evidence || '(none)'}\n\nYOUR DRAFT ANSWER:\n${cleaned.slice(0, 3000)}\n\nCheck the draft SENTENCE BY SENTENCE against the ORIGINAL request: list each sub-ask (one per sentence/clause) and verify the draft answers every one, about the right subject/path, using only this evidence — no invented listings/results, no tool that doesn't exist. Does it fully pass? A draft mostly about YOURSELF (your nature, limits, configuration, or why you cannot/should not do something) instead of the requested subject is a FAIL — treat it as NO and fetch evidence about the actual subject. A draft that ends by asking the user what to inspect/do next — when the original request asked for a deduction, study, or report — is also a FAIL: the answer itself must contain the deduction/report from the evidence.\n- If YES: output the draft answer unchanged, nothing else.\n- If NO (a part is missing, the subject/path is wrong, or evidence is insufficient): output ONLY one tool call (the usual <cod3x-tool> format) that gets the missing evidence. No prose.`, priorHistory);
                            // Deterministic backstop: a deflected draft can never be
                            // served. (A scrutiny reply that is a tool call is fine —
                            // deflection is judged on answer text, not narration.)
                            const scrHasCall = !!extractFirstToolCall(scr)?.name;
                            if (looksLikeDeflection(cleaned) || (!scrHasCall && looksLikeDeflection(scr))) {
                                // Deflection with evidence already gathered: synthesize
                                // the answer from that evidence NOW instead of ending
                                // the turn with "say continue" (the self-review stall).
                                if (turnEvidence.length > 0 && toolsUsed > 0) {
                                    const synth = await streamResponse(`Write the FINAL answer to the ORIGINAL REQUEST now, using ONLY the evidence below. No tool calls, no narration about continuing, no questions back to the user.\n\nORIGINAL REQUEST:\n${enhancedContent.slice(0, 2000)}\n\nEVIDENCE:\n${turnEvidence.map((e, i) => `[${i + 1}] ${e}`).join('\n---\n').slice(0, 8000)}`, priorHistory).catch(() => '');
                                    const synthClean = stripToolMarkup(synth).trim();
                                    if (synthClean && synthClean.length > 40) {
                                        finalResponse = synthClean;
                                        break;
                                    }
                                }
                                finalResponse = `I drifted from the task there — resuming it now. (${turnsUsed} turns used, ${turnEvidence.length} tool result(s) gathered.) Say "continue" and I will finish "${content.slice(0, 80)}" from that evidence instead of asking again.`;
                                break;
                            }
                            const scrCall = extractFirstToolCall(scr);
                            if (scrCall?.name) {
                                toolCall = scrCall;
                                response = scr;
                            }
                            else {
                                const scrCleaned = stripToolMarkup(scr).trim();
                                finalResponse = scrCleaned || cleaned;
                                break;
                            }
                        }
                        else {
                            finalResponse = !response.trim() ? '__EMPTY_RESPONSE__' : (cleaned || '__EMPTY_RESPONSE__');
                            break;
                        }
                    }
                    // MAP-FIRST GUARD: first tool call on a substantial prompt
                    // without a preceding visible map is refused (not executed);
                    // the model must post its map, then re-issue the call.
                    if (needsMap && !mapSeen && toolsUsed === 0) {
                        const preMap = stripToolMarkup(response).trim();
                        if (looksLikeMap(preMap)) {
                            mapSeen = true;
                        }
                        else if (!mapDemanded) {
                            mapDemanded = true;
                            currentPrompt = buildContinuation('', `<map_required>MAP FIRST: before any tool call on this substantial request, post your reconnaissance map on the main stage — (1) digest of the whole prompt sentence-by-sentence: exact subject/target and every sub-ask; (2) evidence each sub-ask needs; (3) which listed tools actually serve each (exact names/params; unavailable → closest available or honest gap); (4) the execution sequence. A good soldier maps, then commands. Output ONLY the map text now — no tool call in this response. After the map, in the NEXT response emit your first tool call.</map_required>`, 'Post the map now.');
                            continue;
                        }
                        else {
                            mapSeen = true; // demanded once already; don't loop forever
                        }
                    }
                    toolsUsed++;
                    narrationOnlyStreak = 0;
                    // Show the cook's plan/narration (text around the tool call)
                    // instead of discarding it and serving only the final answer.
                    // Cap it: reasoning models can ramble for tens of thousands of
                    // chars around a call, which then balloons every later prompt
                    // (log showed a 22k narration carried into each next turn).
                    // Narration cleaning: sub-agent/tool dumps ('subagent X
                    // reporting...', raw listings, truncated splices) must never
                    // reach the user verbatim — the lead synthesizes its own
                    // clean step report from them before posting.
                    const cleanNarration = (t) => t
                        .replace(/\b(sub-?agent|worker|spawned agent)\s+\w+\s+(report(s|ing)?|says?|found|returned|completed)\b[^.]*\.?/gi, '')
                        .replace(/\s{2,}/g, ' ')
                        .trim();
                    const narrationRaw = stripToolMarkup(response).trim();
                    const narration = cleanNarration(narrationRaw);
                    const narrationShort = narration.length > 600 ? narration.slice(0, 600) + '…' : narration;
                    // Main-stage narration: post the FULL lead narration block in
                    // transcript flow order (scroll follows down as work proceeds).
                    // Only skip a block identical to the immediately previous one —
                    // genuine repeats elsewhere stay visible. Tool execution and
                    // result digests stay in the workbench feed below; the full
                    // narration also goes back to the model via contBase.
                    if (narrationShort && narrationShort !== lastDecision) {
                        lastDecision = narrationShort;
                        refreshActivity();
                        sendMessage(narrationShort, 'assistant');
                    }
                    const contBase = `${narrationShort ? narrationShort + '\n' : ''}${toolCall.raw}`;
                    let toolNameForMsg = toolCall.name;
                    let toolParamsForMsg = toolCall.paramsJson.slice(0, 120);
                    try {
                        const toolName = toolCall.name;
                        const toolParams = JSON.parse(toolCall.paramsJson);
                        toolNameForMsg = toolName;
                        toolParamsForMsg = JSON.stringify(toolParams).slice(0, 120);
                        // Expand ~ in paths
                        if (toolParams.path && toolParams.path.startsWith('~')) {
                            toolParams.path = toolParams.path.replace('~', platform.homeDir);
                        }
                        if (toolParams.file && toolParams.file.startsWith('~')) {
                            toolParams.file = toolParams.file.replace('~', platform.homeDir);
                        }
                        // Duplicate-call guard: identical successful calls in one
                        // turn (model re-reading the same file 4x) waste every turn.
                        // Skip re-execution and hand back the earlier result.
                        const sig = toolName + '\n' + JSON.stringify(toolParams);
                        const priorOut = executedSigs.get(sig);
                        if (priorOut !== undefined) {
                            stepDetails.push(`${summarizeToolCall(toolName, toolParams)} → duplicate (skipped)`);
                            refreshActivity();
                            currentPrompt = buildContinuation(contBase, '<tool_result>Duplicate call skipped: you already ran this EXACT call this turn and got: ' + priorOut.slice(0, 800) + '. Use that evidence — do something NEW (different file/range/tool) or give the final answer. Do not repeat identical calls.</tool_result>', 'Continue or give final answer.');
                            continue;
                        }
                        setStatusMessage(`Running: ${toolName}...`);
                        addStep('tool_call', `Executing ${toolName}`, { params: toolParams });
                        const result = await executeTool(toolName, toolParams);
                        // Combine stdout+stderr: `output || error` hid the actual
                        // failure reason from both the model and the user.
                        const outText = String(result.output || '');
                        const errText = result.error ? String(result.error) : '';
                        const combined = [outText, errText && errText !== outText ? `STDERR: ${errText}` : '']
                            .filter(Boolean).join('\n') || 'Done';
                        turnEvidence.push(`${toolName}: ${combined.slice(0, 1200)}`);
                        pendingEvidenceRef.current = turnEvidence.slice(-12);
                        persistTabs();
                        if (result.success)
                            executedSigs.set(sig, combined.slice(0, 800));
                        const streak = result.success ? 0 : (failStreak[toolName] = (failStreak[toolName] || 0) + 1);
                        if (result.success)
                            failStreak[toolName] = 0;
                        const continuation = result.success
                            ? 'Continue or give final answer.'
                            : streak >= 2
                                ? `STOP retrying ${toolName} the same way — it has now failed ${streak} times in a row; repeating it will not work. Switch strategy entirely: diagnose the root cause from STDERR above, then take a DIFFERENT route (different directory/tool/method — e.g. unwritable dir -> TMPDIR/workspace, missing binary -> alternate tool or python fallback, missing path -> locate procedure, permission/tool limits -> another approach). If no route works, report blocked: what you tried and the exact error.`
                                : 'The tool FAILED. Diagnose the STDERR above, fix the ROOT CAUSE (paths/cwd/TMPDIR from ENVIRONMENT, missing binary, wrong tool), and retry DIFFERENTLY — never resend the identical failing call. Do not give a final answer yet.';
                        currentPrompt = buildContinuation(contBase, '<tool_result>' + combined.substring(0, 3000) + '</tool_result>', continuation);
                        // Mask successes into the activity counter; keep failures
                        // visible individually (they need attention/retry).
                        const toolOut = combined.replace(/\s+/g, ' ').trim();
                        if (result.success) {
                            stagnantTurns = 0;
                            activity[toolCategory(toolName)]++;
                            const digest = (outText || '').split('\n').map((l) => l.trim()).filter(Boolean)[0] || '';
                            stepDetails.push(`${summarizeToolCall(toolName, toolParams)} → OK${digest ? ` · ${digest.slice(0, 60)}` : ''}`);
                            refreshActivity();
                        }
                        else {
                            failedTools++;
                            stagnantTurns++;
                            lastToolError = toolOut.slice(0, 200);
                            stepDetails.push(`${summarizeToolCall(toolName, toolParams)} → ERROR`);
                            refreshActivity();
                            sendMessage(`⚙ ${summarizeToolCall(toolName, toolParams)} failed\n${toolOut.slice(0, 300)}`, 'tool');
                        }
                        addStep('tool_call', `${toolName} result`, { success: result.success, outputLength: result.output?.length });
                    }
                    catch (e) {
                        failedTools++;
                        stagnantTurns++;
                        const errMsg = e.message || '';
                        lastToolError = errMsg.slice(0, 200);
                        stepDetails.push(`${toolNameForMsg} → ERROR`);
                        refreshActivity();
                        sendMessage(`⚙ ${toolNameForMsg} failed\n${errMsg.slice(0, 300)}`, 'tool');
                        const isJsonErr = /JSON|Unexpected|Unterminated|invalid/i.test(errMsg);
                        currentPrompt = buildContinuation(contBase, '<tool_error>' + errMsg + '</tool_error>', (isJsonErr
                            ? 'Your previous tool call was truncated or had invalid JSON — it never ran. Resend ONE complete, SHORT tool call: properly closed <cod3x-tool>...</cod3x-tool> and <cod3x-params>{...}</cod3x-params> with valid JSON. If the command is long, split it into several shorter calls instead of one long string.'
                            : 'Try again with correct parameters — but change the approach/cause, do not resend the identical failing call.'));
                        addStep('error', `Tool execution error`, { error: e.message });
                    }
                }
                if (finalResponse === '__EMPTY_RESPONSE__') {
                    finalResponse = 'The model returned an empty response. Check /models and /provider — the model name may be invalid for this provider, or the provider rejected the request (see /doctor).';
                }
                else if (!finalResponse) {
                    finalResponse = stoppedStagnant
                        ? `Stopped after ${turnsUsed} turns with no progress${lastToolError ? ` — last tool error: ${lastToolError}` : ''}. Say "continue" with a hint, or redirect me to a different approach.`
                        : `Stopped after ${MAX_HARD_TURNS} turns without finishing${lastToolError ? ` — last tool error: ${lastToolError}` : ''}. Say "continue" to keep going, or tell me a different approach (e.g. a different directory).`;
                }
                const activitySummary = formatActivity(activity);
                // Clear the workbench feed at turn end so it collapses away;
                // the '+ N commands' summary line in the transcript remains.
                setActivityDetails([]);
                if (activitySummary) {
                    sendMessage(activitySummary + (failedTools ? ` (${failedTools} failed)` : ''), 'system');
                }
                setActivityText('');
                sendMessage(finalResponse, 'assistant');
                addStep('llm_request', 'Response complete', { responseLength: finalResponse.length });
            }
        }
        catch (error) {
            logger.error('Error processing message', error);
            const errorMsg = `Error: ${error instanceof Error ? error.message : String(error)}`;
            sendMessage(errorMsg, 'system');
            addStep('error', 'Message processing failed', { error: errorMsg });
        }
        finally {
            pendingPromptRef.current = undefined;
            pendingEvidenceRef.current = [];
            persistTabs();
            setIsThinking(false);
            setStreamingText('');
            setActivityText('');
            setActivityDetails([]);
            setStatusMessage('Ready');
        }
    }, [fileIndex, executeTool, streamResponse, sendMessage, logger, agentOrchestrator, platform, addStep, providerForm, llmFactory, persistAiSelection, messages, mode]);
    const handleSlashCommand = useCallback(async (command, args) => {
        if (isThinkingRef.current && command !== 'exit' && command !== 'quit') {
            actionQueueRef.current.push({ type: 'slash', command, args });
            setStatusMessage(`Queued /${command} — runs when the current turn finishes`);
            return;
        }
        // Slash output floats in a widget, never the transcript: not persisted,
        // not fed to the model as context. Every 'system' post below lands in
        // the float titled with the command that produced it.
        const sendMessage = (text, role) => {
            if (role === 'system' || role === undefined)
                setWidget({ title: `/${command}`, body: text, scroll: 0 });
            else
                conversationSendMessage(text, role);
        };
        switch (command) {
            case 'exit':
            case 'quit':
                handleExit();
                break;
            case 'version':
                sendMessage(`Cod3x Code v4.0.0 by CodexHaven\nNode: ${process.version}\nPlatform: ${platform.type}\nProvider: ${config.ai.provider}\nModel: ${config.ai.model}`, 'system');
                break;
            case 'tokens':
            case 'usage': {
                const toks = memory.getTokenCount?.() || 0;
                sendMessage(`Usage this session:\n  Messages: ${messages.length}\n  Approx tokens in memory: ${toks.toLocaleString()}\n  Provider: ${config.ai.provider}\n  Model: ${config.ai.model}`, 'system');
                break;
            }
            case 'new':
            case 'newtab':
                // Open a new session tab (unlimited); /clear clears the current tab.
                newSessionTab();
                break;
            case 'close':
            case 'closetab': {
                // /close [index|label] — no argument closes the current tab.
                const list = snapshotSessions();
                let idx;
                if (args.length) {
                    const a = args.join(' ');
                    idx = /^\d+$/.test(a) ? Number(a) - 1 : list.findIndex((s) => s.label === a);
                    if (idx < 0 || idx >= list.length) {
                        sendMessage(`No session tab "${a}". Open tabs: ${list.map((s, i) => `${i + 1}:${s.label}`).join(' · ')} — /close with no argument closes the current tab.`, 'system');
                        break;
                    }
                }
                closeSessionTab(idx);
                break;
            }
            case 'doctor': {
                const { doctorCommand } = await import('../commands/doctor.js');
                const report = await doctorCommand.execute({ quiet: true });
                sendMessage(report, 'system');
                break;
            }
            case 'model':
            case 'models': {
                if (!args.length) {
                    await openModelPicker();
                }
                else {
                    config.ai.model = args.join(' ');
                    persistAiSelection();
                    setStatusMessage(`Model: ${config.ai.model}`);
                    sendMessage(`Model switched to ${config.ai.model} (this session)`, 'system');
                }
                break;
            }
            case 'sessions': {
                const list = snapshotSessions();
                const lines = list.map((s, i) => {
                    const isActive = i === activeSessionRef.current;
                    const msgCount = isActive ? messagesRef.current.length : (s.messages || []).length;
                    return `  ${isActive ? '▶' : ' '} ${s.label}: ${s.provider} · ${s.model || '(provider default)'} — ${msgCount} messages`;
                });
                sendMessage(`Session tabs (${list.length}, unlimited) — tap or Alt+1..9 switches; tap a tab's ✕ to close it; each tab keeps its own conversation + model/provider:\n${lines.join('\n')}\n\n/new opens a new tab · /close [index|label] closes a tab · /clear clears the current tab`, 'system');
                break;
            }
            case 'theme': {
                const names = Object.keys(THEMES);
                const curTheme = config._themeName || 'codexhaven';
                if (!args.length) {
                    setPicker({ kind: 'theme', items: names, index: Math.max(0, names.indexOf(curTheme)) });
                }
                else if (THEMES[args[0]]) {
                    applyTheme(config, args[0]);
                    setStatusMessage(`Theme: ${args[0]}`);
                    sendMessage(`Theme switched to ${args[0]} (this session)`, 'system');
                }
                else {
                    sendMessage(`Unknown theme: ${args[0]}\nAvailable: ${names.join(', ')}`, 'system');
                }
                break;
            }
            case 'provider':
            case 'providers': {
                if (!args.length) {
                    openProviderPicker();
                }
                else {
                    const target = args[0];
                    if (!llmFactory.get(target)) {
                        sendMessage(`Unknown provider: ${target}\nAvailable: ${llmFactory.getAll().map((pr) => pr.id).join(', ')}`, 'system');
                    }
                    else {
                        llmFactory.setPrimary(target);
                        persistAiSelection();
                        setStatusMessage(`Provider: ${target}`);
                        sendMessage(`Provider switched to ${target}`, 'system');
                        adoptProviderModels(target);
                    }
                }
                break;
            }
            case 'clear':
                setWidget(null);
                clearMessages();
                break;
            case 'compact':
                setStatusMessage('Compacting...');
                await compact();
                setStatusMessage('Compacted');
                break;
            case 'tools':
                const tools = toolRegistry.list();
                sendMessage(`Cod3x Tools (${tools.length}):\n${tools
                    .map((t) => `  [${t.category}] ${t.name} - ${t.description}`)
                    .join('\n')}`, 'system');
                break;
            case 'agents':
                const agents = agentOrchestrator.getAgents();
                sendMessage(`Cod3x Agents (${agents.length}):\n${agents
                    .map((a) => `  • ${a.name} (${a.role}) - ${a.description}`)
                    .join('\n')}\n\nSwarm: ${config.swarm.enabled ? 'enabled' : 'disabled'}`, 'system');
                break;
            case 'mcp': {
                if (args[0] === 'add') {
                    const name = args[1] || '';
                    const target = args[2] || '';
                    if (!name || !target) {
                        sendMessage('Usage: /mcp add <name> <command> [args…]  (stdio)\n       /mcp add <name> <http(s)-url>  (HTTP)\nExample: /mcp add fs npx -y @modelcontextprotocol/server-filesystem /data', 'system');
                        break;
                    }
                    const isUrl = /^https?:\/\//.test(target);
                    const server = isUrl
                        ? { name, url: target, tools: [] }
                        : { name, command: target, args: args.slice(3), tools: [] };
                    const added = mcpManager.addServerConfig?.(server) ?? false;
                    if (!added) {
                        sendMessage(`MCP server "${name}" already exists — nothing changed. Configured: ${config.mcp.servers.map((s) => s.name).join(', ')}. Use /mcp to list closer detail.`, 'system');
                        break;
                    }
                    onPersistMcpServers?.(config.mcp.servers);
                    const conn = await mcpManager.connectOne?.(name, toolRegistry).catch((e) => ({ ok: false, detail: String(e?.message || e), tools: [] }));
                    const what = isUrl ? target : `${target} ${args.slice(3).join(' ')}`.trim();
                    sendMessage(conn?.ok
                        ? `Added MCP server "${name}" (${what}) — saved to config and connected now${conn.tools?.length ? `: tools ${conn.tools.join(', ')}` : ': no tools reported'}. Remote tools appear as mcp__${name}__<tool>.`
                        : `Added MCP server "${name}" (${what}) and saved it to config, but connecting now failed (${conn?.detail || 'unknown error'}). Check the command/endpoint, then restart Cod3x to retry.`, 'system');
                    break;
                }
                const statuses = mcpManager.getStatuses?.() || [];
                if (!statuses.length) {
                    sendMessage(`MCP: no servers configured — nothing is connected yet. Add one right here:\n  /mcp add <name> <command> [args…]   (stdio, e.g. /mcp add fs npx -y @modelcontextprotocol/server-filesystem /data)\n  /mcp add <name> <http(s)-url>       (HTTP)\nIt is saved to config and connected immediately (restarting also reconnects it). CLI equivalent: cod3x mcp add <name> <command-or-url> [args…]`, 'system');
                }
                else {
                    const lines = statuses.map((x) => `  ${x.name}: ${x.status} (${x.transport})${x.detail ? ` — ${x.detail}` : ''}${x.tools?.length ? ` tools: ${x.tools.join(', ')}` : ''}`);
                    sendMessage(`MCP servers:\n${lines.join('\n')}\n\nRemote tools appear in the central list as mcp__<server>__<tool>. Add another anytime with /mcp add <name> <command-or-url>.`, 'system');
                }
                break;
            }
            case 'skills': {
                if (args[0] === 'add') {
                    const name = (args[1] || '').trim();
                    if (!name || !/^[a-z0-9][a-z0-9-_]*$/i.test(name)) {
                        sendMessage('Usage: /skills add <name>  (letters/numbers/-/_ — creates ~/.cod3x/skills/<name>/SKILL.md)', 'system');
                        break;
                    }
                    const fsMod = await import('fs/promises');
                    const pathMod = await import('path');
                    const osMod = await import('os');
                    const dir = pathMod.join(osMod.homedir(), '.cod3x', 'skills', name);
                    const file = pathMod.join(dir, 'SKILL.md');
                    try {
                        await fsMod.mkdir(dir, { recursive: true });
                        const scaffold = `---\nname: ${name}\ndescription: Describe in one line when the lead should load this skill.\n---\n# ${name}\n\nInstructions for the lead model when this skill applies.\nWrite them here in plain language: the workflow to follow, the tools to prefer, the pitfalls to avoid.\n`;
                        await fsMod.writeFile(file, scaffold, { flag: 'wx' });
                        sendMessage(`Skill "${name}" scaffolded at ${file}.\nFill in the description + instructions, then restart Cod3x — it joins the catalog and the lead can load it with use_skill when a task matches.`, 'system');
                    }
                    catch (e) {
                        sendMessage(e?.code === 'EEXIST'
                            ? `Skill "${name}" already exists at ${file} — edit that SKILL.md; restart Cod3x after changes so it reloads.`
                            : `Could not create skill "${name}": ${e?.message || e}`, 'system');
                    }
                    break;
                }
                const list = skills || [];
                if (!list.length) {
                    sendMessage(`Skills: none loaded — the lead has no instruction packs beyond its system prompt right now. Create one right here:\n  /skills add <name>   → scaffolds ~/.cod3x/skills/<name>/SKILL.md\nFill it in, restart Cod3x, and it appears in the catalog (loaded on demand with use_skill). You can also drop your own SKILL.md into ~/.cod3x/skills/<name>/ or ./.cod3x/skills/<name>/ (optional name/description front-matter).`, 'system');
                }
                else {
                    const lines = list.map((x) => `  • ${x.name} — ${x.description} [${x.source}]`);
                    sendMessage(`Skills (${list.length}):\n${lines.join('\n')}\n\nAdd another anytime with /skills add <name>.`, 'system');
                }
                break;
            }
            case 'settings':
            case 'setting': {
                // Settings hub: /settings [model|provider|theme|doctor|status|temperature]
                const section = (args[0] || '').toLowerCase();
                if (section === 'model' || section === 'models') {
                    if (args.length > 1) {
                        config.ai.model = args.slice(1).join(' ');
                        persistAiSelection();
                        setStatusMessage(`Model: ${config.ai.model}`);
                        sendMessage(`Model switched to ${config.ai.model} (this session)`, 'system');
                    }
                    else {
                        await openModelPicker();
                    }
                    break;
                }
                if (section === 'provider' || section === 'providers') {
                    if (args.length > 1) {
                        const target = args[1];
                        if (!llmFactory.get(target)) {
                            sendMessage(`Unknown provider: ${target}\nAvailable: ${llmFactory.getAll().map((pr) => pr.id).join(', ')}`, 'system');
                        }
                        else {
                            llmFactory.setPrimary(target);
                            persistAiSelection();
                            setStatusMessage(`Provider: ${target}`);
                            sendMessage(`Provider switched to ${target}`, 'system');
                            adoptProviderModels(target);
                        }
                    }
                    else {
                        openProviderPicker();
                    }
                    break;
                }
                if (section === 'theme') {
                    const names = Object.keys(THEMES);
                    if (args.length > 1 && THEMES[args[1]]) {
                        applyTheme(config, args[1]);
                        setStatusMessage(`Theme: ${args[1]}`);
                        sendMessage(`Theme switched to ${args[1]} (this session)`, 'system');
                    }
                    else if (args.length > 1) {
                        sendMessage(`Unknown theme: ${args[1]}\nAvailable: ${names.join(', ')}`, 'system');
                    }
                    else {
                        const curTheme = config._themeName || 'codexhaven';
                        setPicker({ kind: 'theme', items: names, index: Math.max(0, names.indexOf(curTheme)) });
                    }
                    break;
                }
                if (section === 'temperature' || section === 'temp') {
                    const t = Number(args[1]);
                    if (args.length > 1 && Number.isFinite(t)) {
                        config.ai.temperature = t;
                        setStatusMessage(`Temperature: ${t}`);
                        sendMessage(`Temperature set to ${t} (this session)`, 'system');
                    }
                    else {
                        sendMessage(`Temperature: ${config.ai.temperature} — set with /settings temperature <0..2>`, 'system');
                    }
                    break;
                }
                if (section === 'sandbox') {
                    const arg = (args[1] || '').toLowerCase();
                    if (arg === 'off') {
                        setSandboxEnabled(false);
                        onPersistSandbox?.(false, '');
                        setStatusMessage('Sandbox: off');
                        sendMessage(`Sandbox disabled — working directory: ${process.cwd()}. Re-enable anytime with /settings sandbox on (or /settings sandbox <dir>).`, 'system');
                    }
                    else {
                        const dir = args.length > 1 && arg !== 'on' ? args.slice(1).join(' ') : undefined;
                        const root = setSandboxEnabled(true, dir);
                        if (root)
                            onPersistSandbox?.(true, root);
                        if (root) {
                            setStatusMessage(`Sandbox: ${root}`);
                            sendMessage(`Sandbox enabled: ${root} — writes outside it are refused; reads of explicitly named paths remain allowed.`, 'system');
                        }
                        else {
                            sendMessage('Could not create the sandbox directory. Check permissions / /doctor.', 'system');
                        }
                    }
                    break;
                }
                if (section === 'browser') {
                    const arg = (args[1] || '').toLowerCase();
                    if (arg === 'on' || arg === 'off' || arg === '') {
                        config.browser.enabled = arg === '' ? !config.browser.enabled : arg === 'on';
                        config.features.browser = config.browser.enabled;
                        setStatusMessage(`Browser: ${config.browser.enabled ? 'on' : 'off'}`);
                        sendMessage(`Browser tools ${config.browser.enabled ? 'enabled' : 'disabled'} (this session)`, 'system');
                    }
                    else {
                        sendMessage('Usage: /settings browser on|off', 'system');
                    }
                    break;
                }
                if (section === 'doctor') {
                    const { doctorCommand } = await import('../commands/doctor.js');
                    const report = await doctorCommand.execute({ quiet: true });
                    sendMessage(report, 'system');
                    break;
                }
                if (section === 'status') {
                    sendMessage(`Cod3x Status:\n  Project: ${config.name}\n  Model: ${config.ai.model}\n  Provider: ${config.ai.provider}\n  Platform: ${platform.type}\n  Tools: ${toolRegistry.list().length}\n  Agents: ${agentOrchestrator.getAgents().length}\n  Browser: ${config.browser.enabled ? 'on' : 'off'}\n  Trail: ${config.debug.trailEnabled ? 'on' : 'off'}`, 'system');
                    break;
                }
                if (section) {
                    sendMessage(`Unknown settings section: ${args[0]}\nSections: model, provider, theme, temperature, sandbox, browser, doctor, status — or /settings with no args for the hub.`, 'system');
                    break;
                }
                const sandboxLine = process.env.COD3X_SANDBOX_ROOT ? process.env.COD3X_SANDBOX_ROOT : 'NOT configured';
                sendMessage(`Settings:\n  Provider: ${config.ai.provider}\n  Model: ${config.ai.model}\n  Theme: ${config._themeName || 'codexhaven'}\n  Temperature: ${config.ai.temperature}\n  Sandbox: ${sandboxLine}\n  Browser: ${config.browser.enabled ? 'on' : 'off'} · Trail: ${config.debug.trailEnabled ? 'on' : 'off'}\n  Tools: ${toolRegistry.list().length} · Agents: ${agentOrchestrator.getAgents().length}\n  Skills: ${(skills || []).length ? (skills || []).map((x) => x.name).join(', ') : 'none'} · MCP: ${(mcpManager.getStatuses?.() || []).map((x) => `${x.name}:${x.status}`).join(', ') || 'none'}\n  Sessions: ${snapshotSessions().map((x) => x.label).join(', ')}`, 'system');
                setPicker({
                    kind: 'settings',
                    items: [
                        `Model: ${config.ai.model || '(provider default)'}`,
                        `Provider: ${config.ai.provider}`,
                        `Theme: ${config._themeName || 'codexhaven'}`,
                        `Temperature: ${config.ai.temperature} (Enter cycles 0/.3/.7/1/1.5)`,
                        `Browser tools: ${config.browser.enabled ? 'on' : 'off'} (Enter toggles)`,
                        `Debug trail: ${config.debug.trailEnabled ? 'on' : 'off'} (Enter toggles)`,
                        `Sandbox: ${process.env.COD3X_SANDBOX_ROOT || 'NOT configured'} (Enter ${process.env.COD3X_SANDBOX_ROOT ? 'disables' : 'enables'})`,
                        'Diagnostics (doctor)',
                        'Status',
                    ],
                    index: 0,
                });
                break;
            }
            case 'status':
                sendMessage(`Cod3x Status:\n  Project: ${config.name}\n  Model: ${config.ai.model}\n  Provider: ${config.ai.provider}\n  Platform: ${platform.type}\n  Tools: ${toolRegistry.list().length}\n  Agents: ${agentOrchestrator.getAgents().length}\n  Swarm: ${config.swarm.enabled ? 'on' : 'off'}\n  Browser: ${config.browser.enabled ? 'on' : 'off'}\n  Trail: ${config.debug.trailEnabled ? 'on' : 'off'}`, 'system');
                break;
            case 'trail':
                setMode(mode === 'trail' ? 'chat' : 'trail');
                break;
            case 'help':
                sendMessage(`Cod3x Code v4.0 by CodexHaven\n\nCommands:\n  /exit, /quit    - Exit Cod3x (Ctrl+C also exits)\n  /clear          - Clear conversation\n  /new            - Open a new session tab (unlimited)\n  /close [tab]    - Close a session tab (current by default; tap a tab's ✕ too)\n  /compact        - Compact conversation\n  /tools          - List all tools\n  /agents         - List all agents\n  /trail          - Toggle trail view\n  /status         - Show status\n  /model, /models - Show or switch model (session)\n  /settings       - Settings hub (model/provider/theme/temperature/doctor/status)\n  /sessions       - Show session info\n  /theme [name]   - Show or switch theme\n  /provider [n]   - Show providers or switch\n  /doctor         - Run diagnostics\n  /version        - Show version info\n  /tokens, /usage - Show usage this session\n  /help           - Show this help\n\nTerminal commands (outside chat):\n  cod3x chat              - Interactive chat (default)\n  cod3x run <prompt>      - Run one prompt non-interactively\n  cod3x init              - Initialize in current directory\n  cod3x doctor            - System diagnostics\n  cod3x tool <name> <json>- Execute a tool directly\n  cod3x mcp               - MCP server management\n  cod3x resume <id>       - Resume a session\n\nShortcuts:\n  Ctrl+C   - Exit\n  Ctrl+W   - Close current session tab\n  Ctrl+L   - Clear\n  Ctrl+O   - Expand/collapse masked tool steps\n  Alt+1..9  - Switch session tabs (tap works too; unlimited tabs, each keeps its own conversation + model)\n  PgUp/PgDn - Scroll conversation (complete responses stay reachable)\n  Ctrl+T   - Trail view (same session, debug overlay)\n  Esc      - Cancel\n\nSyntax:\n  @file      - Reference a file`, 'system');
                break;
            default:
                if (!command) {
                    sendMessage('Type a command name after / — press Tab or ↑↓ to pick from the list, or /help.', 'system');
                }
                else {
                    const lev = (a, b) => {
                        const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
                        for (let j = 0; j <= b.length; j++)
                            dp[0][j] = j;
                        for (let i = 1; i <= a.length; i++) {
                            for (let j = 1; j <= b.length; j++) {
                                dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
                            }
                        }
                        return dp[a.length][b.length];
                    };
                    const fuzzy = SLASH_COMMANDS.filter((c) => lev(command, c.name) <= 2 || c.aliases?.some((al) => lev(command, al) <= 2));
                    const sugg = filterCommands('/' + command).concat(fuzzy)
                        .filter((c, i, arr) => arr.findIndex((x) => x.name === c.name) === i)
                        .slice(0, 3)
                        .map((c) => '/' + c.name);
                    sendMessage(`Unknown command: ${command}.${sugg.length ? ` Did you mean ${sugg.join(', ')}?` : ''} Type /help for available commands.`, 'system');
                }
        }
    }, [exit, clearMessages, compact, toolRegistry, agentOrchestrator, config, platform, sendMessage, mode, adoptProviderModels, persistAiSelection, openModelPicker, openProviderPicker]);
    handleSendMessageRef.current = handleSendMessage;
    handleSlashCommandRef.current = handleSlashCommand;
    const displayTabs = sessions.map((s, i) => i === activeSessionIdx
        ? { ...s, provider: config.ai.provider, model: config.ai.model || '' }
        : s);
    const tabRects = computeTabRects(displayTabs, termWidth, activeSessionIdx);
    return (_jsxs(Box, { flexDirection: "column", height: Math.max(1, termHeight), children: [_jsx(Tabs, { tabs: displayTabs, activeIndex: activeSessionIdx, model: config.ai.model, provider: config.ai.provider, width: termWidth }), _jsx(Box, { flexDirection: "column", flexGrow: 1, children: _jsx(ChatInterface, { chromeRows: chromeRows, streamingText: streamingText, activityText: activityText, activityDetails: activityDetails, activityExpanded: activityExpanded, onToggleActivity: () => setActivityExpanded((v) => !v), tabRects: tabRects, onTapSession: switchSession, onCloseSession: (i) => { closeSessionTab(i); }, askPrompt: askPrompt, onAskPick: (i) => { if (askPrompt)
                        resolveAsk(askPrompt.options[i] ?? null); }, onAskAnswer: (text) => resolveAsk(text || null), pickerActive: !!picker || !!widget, onWidgetDismiss: () => setWidget(null), messages: messages, onSendMessage: handleSendMessage, onSlashCommand: handleSlashCommand, isThinking: isThinking, isStreaming: isStreaming, config: config, trail: mode === 'trail' ? trail : undefined }) }), picker && (_jsxs(Box, { flexDirection: "column", borderStyle: "single", borderColor: "cyan", paddingX: 1, marginY: 1, children: [_jsx(Text, { bold: true, color: "cyan", children: picker.kind === 'model' ? 'Select model' : picker.kind === 'provider' ? 'Select provider' : picker.kind === 'settings' ? 'Settings' : 'Select theme' }), (() => {
                        const winSize = pickerWin;
                        // Keep the highlighted item inside the window: centre it when
                        // possible (the old fixed "-4" offset assumed a 10-item window
                        // and let the selection scroll out of view on small windows).
                        const winStart = Math.max(0, Math.min(picker.index - Math.floor(winSize / 2), Math.max(0, picker.items.length - winSize)));
                        return picker.items.slice(winStart, winStart + winSize).map((item, vi) => {
                            const i = winStart + vi;
                            return (_jsxs(Text, { color: i === picker.index ? 'green' : 'gray', children: [i === picker.index ? '❯ ' : '  ', item === '__add__' ? '+ Add custom provider…' : fitText(item, Math.max(8, termWidth - 8)), (picker.kind === 'model' && item === config.ai.model) || (picker.kind === 'provider' && item === config.ai.provider) ? ' ✓' : ''] }, item));
                        });
                    })(), _jsx(Text, { dimColor: true, children: "\u2191\u2193 navigate \u00B7 Enter select \u00B7 Esc cancel" })] })), widget && (_jsxs(Box, { flexDirection: "column", borderStyle: "single", borderColor: "cyan", paddingX: 1, marginY: 1, children: [_jsx(Text, { bold: true, color: "cyan", children: fitText(widget.title, Math.max(10, termWidth - 6)) }), widgetLines.slice(widgetScroll, widgetScroll + widgetVisible).map((ln, i) => (_jsx(Text, { children: ln || ' ' }, i))), _jsx(Text, { dimColor: true, children: widgetLines.length > widgetVisible ? `↑↓/PgDn scroll (${widgetScroll + 1}–${widgetScroll + widgetVisible}/${widgetLines.length}) · Esc close` : 'Esc / Enter / tap to close' })] })), providerForm && (_jsxs(Box, { flexDirection: "column", borderStyle: "single", borderColor: "yellow", paddingX: 1, marginY: 1, children: [_jsx(Text, { bold: true, color: "yellow", children: fitText(`Add custom provider — step ${providerForm.step + 1}/4: ${['Provider name (e.g. nvidia)', 'Base URL (e.g. https://api.example.com/v1)', 'API key', 'Model (blank = auto-detect via /models)'][providerForm.step]}`, Math.max(10, termWidth - 6)) }), _jsx(Text, { dimColor: true, children: fitText(`Name: ${providerForm.name || '—'} · URL: ${providerForm.baseURL || '—'} · Key: ${providerForm.apiKey ? '••••' + providerForm.apiKey.slice(-4) : '—'} · Model: ${providerForm.model || '—'}`, Math.max(10, termWidth - 6)) }), _jsx(Text, { dimColor: true, children: "Type the answer below + Enter \u00B7 Esc cancel" })] })), _jsx(StatusBar, { status: statusMessage, model: config.ai.model, tools: toolRegistry.list().length, agents: agentOrchestrator.getAgents().length, files: fileIndex.getStats?.().totalFiles || 0, tokens: memory.getTokenCount?.() || 0, platform: platform.type, mode: mode })] }));
};
export default Cod3xApp;
//# sourceMappingURL=app.js.map