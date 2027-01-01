/**
 * Persisted session tabs — the tab bar resurfaces after a kill/restart
 * exactly as it was left: ids, prompt-derived labels, per-tab
 * provider/model, conversation, and the in-flight objective so an
 * interrupted turn can continue where it was killed.
 *
 * Storage lives beside the machine-local config (~/.cod3x/sessions.json,
 * or data/sessions.json in portable mode), written atomically
 * (tmp + rename) so a kill mid-write cannot corrupt the last good state.
 */
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import os from 'os';
const MAX_MESSAGES = 400;
const MAX_CONTENT = 12000;
const MAX_PENDING = 4000;
const MAX_EVIDENCE = 12;
const MAX_EVIDENCE_EACH = 1200;
const MAX_TURN_TOOLS = 40;
const MAX_TURN_TOOL_LABEL = 220;
const MAX_TURN_TOOL_DETAIL = 600;
function sanitizeTurnTools(raw) {
    if (!Array.isArray(raw))
        return undefined;
    const statuses = new Set(['ok', 'error', 'duplicate', 'running']);
    const out = [];
    for (const t of raw.slice(0, MAX_TURN_TOOLS)) {
        if (!t || typeof t !== 'object')
            continue;
        const label = String(t.label || '').trim();
        const status = String(t.status || '');
        if (!label || !statuses.has(status))
            continue;
        const detail = String(t.detail || '').trim();
        out.push({
            label: label.slice(0, MAX_TURN_TOOL_LABEL),
            status: status,
            ...(detail ? { detail: detail.slice(0, MAX_TURN_TOOL_DETAIL) } : {}),
        });
    }
    return out.length ? out : undefined;
}
export function sessionsFilePath() {
    const dataHome = process.env.COD3X_HOME || path.join(os.homedir(), '.cod3x');
    return path.join(dataHome, 'sessions.json');
}
function sanitizeMessages(raw) {
    if (!Array.isArray(raw))
        return [];
    const roles = new Set(['system', 'user', 'assistant', 'tool']);
    const out = [];
    for (const m of raw.slice(-MAX_MESSAGES)) {
        if (!m || typeof m !== 'object')
            continue;
        const role = String(m.role || '');
        const content = String(m.content ?? '');
        if (!roles.has(role) || !content.trim())
            continue;
        const turnTools = role === 'assistant' ? sanitizeTurnTools(m.turnTools) : undefined;
        out.push({
            role: role,
            content: content.slice(0, MAX_CONTENT),
            ...(turnTools ? { turnTools } : {}),
        });
    }
    return out;
}
/** Validate/normalize untrusted on-disk state (kill-corrupt or hand-edited). */
export function normalizePersistedTabs(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tabs) || raw.tabs.length === 0)
        return null;
    const tabs = [];
    for (const t of raw.tabs) {
        if (!t || typeof t !== 'object')
            continue;
        const id = Number(t.id);
        if (!Number.isFinite(id) || id <= 0)
            continue;
        tabs.push({
            id,
            label: String(t.label || `S${id}`).slice(0, 80) || `S${id}`,
            provider: String(t.provider || 'custom'),
            model: String(t.model || ''),
            messages: sanitizeMessages(t.messages),
            ...(typeof t.pendingPrompt === 'string' && t.pendingPrompt.trim()
                ? { pendingPrompt: String(t.pendingPrompt).slice(0, MAX_PENDING) }
                : {}),
            ...(Array.isArray(t.pendingEvidence)
                ? { pendingEvidence: t.pendingEvidence.slice(-MAX_EVIDENCE).map((e) => String(e).slice(0, MAX_EVIDENCE_EACH)).filter((e) => e.trim()) }
                : {}),
            ...(t.interrupted === true ? { interrupted: true } : {}),
            ...(t.disposable === true ? { disposable: true } : {}),
            ...(typeof t.updatedAt === 'string' ? { updatedAt: String(t.updatedAt) } : {}),
        });
    }
    if (tabs.length === 0)
        return null;
    const ai = Number(raw.activeIndex);
    const activeIndex = Number.isFinite(ai) ? Math.max(0, Math.min(Math.floor(ai), tabs.length - 1)) : 0;
    return { version: 1, activeIndex, tabs, updatedAt: String(raw.updatedAt || new Date().toISOString()) };
}
export async function loadPersistedTabs(file = sessionsFilePath()) {
    try {
        const raw = JSON.parse(await fs.readFile(file, 'utf-8'));
        return normalizePersistedTabs(raw);
    }
    catch {
        return null;
    }
}
export function loadPersistedTabsSync(file = sessionsFilePath()) {
    try {
        return normalizePersistedTabs(JSON.parse(fsSync.readFileSync(file, 'utf-8')));
    }
    catch {
        return null;
    }
}
/** Atomic save: write tmp sibling, then rename over the live file. */
export async function savePersistedTabs(state, file = sessionsFilePath()) {
    const payload = {
        version: 1,
        activeIndex: state.activeIndex,
        tabs: state.tabs.map((t) => ({
            ...t,
            messages: sanitizeMessages(t.messages),
            ...(t.pendingPrompt ? { pendingPrompt: t.pendingPrompt.slice(0, MAX_PENDING) } : {}),
            ...(t.pendingEvidence?.length
                ? { pendingEvidence: t.pendingEvidence.slice(-MAX_EVIDENCE).map((e) => String(e).slice(0, MAX_EVIDENCE_EACH)) }
                : {}),
        })),
        updatedAt: new Date().toISOString(),
    };
    const dir = path.dirname(file);
    await fs.mkdir(dir, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(payload, null, 2) + '\n', 'utf-8');
    await fs.rename(tmp, file);
}
//# sourceMappingURL=session-tabs.js.map