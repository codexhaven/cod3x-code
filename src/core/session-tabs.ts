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
import type { ChatMessage, TurnToolEntry } from '@codex-types/index';

export interface PersistedSessionTab {
  id: number;
  label: string;
  provider: string;
  model: string;
  messages: ChatMessage[];
  /** Fresh tab appended on restart; vanishes unused if the user switches back. */
  disposable?: boolean;
  /** Original user prompt of the turn that was running when killed. */
  pendingPrompt?: string;
  /** Evidence gathered by that in-flight turn (survives kill/restart). */
  pendingEvidence?: string[];
  interrupted?: boolean;
  updatedAt?: string;
}

export interface PersistedTabsState {
  version: 1;
  activeIndex: number;
  tabs: PersistedSessionTab[];
  updatedAt: string;
}

const MAX_MESSAGES = 400;
const MAX_CONTENT = 12000;
const MAX_PENDING = 4000;
const MAX_EVIDENCE = 12;
const MAX_EVIDENCE_EACH = 1200;
const MAX_TURN_TOOLS = 40;
const MAX_TURN_TOOL_LABEL = 220;
const MAX_TURN_TOOL_DETAIL = 600;

function sanitizeTurnTools(raw: unknown): TurnToolEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const statuses = new Set(['ok', 'error', 'duplicate', 'running']);
  const out: TurnToolEntry[] = [];
  for (const t of raw.slice(0, MAX_TURN_TOOLS)) {
    if (!t || typeof t !== 'object') continue;
    const label = String((t as any).label || '').trim();
    const status = String((t as any).status || '');
    if (!label || !statuses.has(status)) continue;
    const detail = String((t as any).detail || '').trim();
    out.push({
      label: label.slice(0, MAX_TURN_TOOL_LABEL),
      status: status as TurnToolEntry['status'],
      ...(detail ? { detail: detail.slice(0, MAX_TURN_TOOL_DETAIL) } : {}),
    });
  }
  return out.length ? out : undefined;
}

export function sessionsFilePath(): string {
  const dataHome = process.env.COD3X_HOME || path.join(os.homedir(), '.cod3x');
  return path.join(dataHome, 'sessions.json');
}

function sanitizeMessages(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) return [];
  const roles = new Set(['system', 'user', 'assistant', 'tool']);
  const out: ChatMessage[] = [];
  for (const m of raw.slice(-MAX_MESSAGES)) {
    if (!m || typeof m !== 'object') continue;
    const role = String((m as any).role || '');
    const content = String((m as any).content ?? '');
    if (!roles.has(role) || !content.trim()) continue;
    const turnTools = role === 'assistant' ? sanitizeTurnTools((m as any).turnTools) : undefined;
    out.push({
      role: role as ChatMessage['role'],
      content: content.slice(0, MAX_CONTENT),
      ...(turnTools ? { turnTools } : {}),
    });
  }
  return out;
}

/** Validate/normalize untrusted on-disk state (kill-corrupt or hand-edited). */
export function normalizePersistedTabs(raw: any): PersistedTabsState | null {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tabs) || raw.tabs.length === 0) return null;
  const tabs: PersistedSessionTab[] = [];
  for (const t of raw.tabs) {
    if (!t || typeof t !== 'object') continue;
    const id = Number(t.id);
    if (!Number.isFinite(id) || id <= 0) continue;
    tabs.push({
      id,
      label: String(t.label || `S${id}`).slice(0, 80) || `S${id}`,
      provider: String(t.provider || 'custom'),
      model: String(t.model || ''),
      messages: sanitizeMessages((t as any).messages),
      ...(typeof (t as any).pendingPrompt === 'string' && (t as any).pendingPrompt.trim()
        ? { pendingPrompt: String((t as any).pendingPrompt).slice(0, MAX_PENDING) }
        : {}),
      ...(Array.isArray((t as any).pendingEvidence)
        ? { pendingEvidence: (t as any).pendingEvidence.slice(-MAX_EVIDENCE).map((e: unknown) => String(e).slice(0, MAX_EVIDENCE_EACH)).filter((e: string) => e.trim()) }
        : {}),
      ...((t as any).interrupted === true ? { interrupted: true } : {}),
      ...((t as any).disposable === true ? { disposable: true } : {}),
      ...(typeof (t as any).updatedAt === 'string' ? { updatedAt: String((t as any).updatedAt) } : {}),
    });
  }
  if (tabs.length === 0) return null;
  const ai = Number(raw.activeIndex);
  const activeIndex = Number.isFinite(ai) ? Math.max(0, Math.min(Math.floor(ai), tabs.length - 1)) : 0;
  return { version: 1, activeIndex, tabs, updatedAt: String(raw.updatedAt || new Date().toISOString()) };
}

export async function loadPersistedTabs(file = sessionsFilePath()): Promise<PersistedTabsState | null> {
  try {
    const raw = JSON.parse(await fs.readFile(file, 'utf-8'));
    return normalizePersistedTabs(raw);
  } catch {
    return null;
  }
}

export function loadPersistedTabsSync(file = sessionsFilePath()): PersistedTabsState | null {
  try {
    return normalizePersistedTabs(JSON.parse(fsSync.readFileSync(file, 'utf-8')));
  } catch {
    return null;
  }
}

/** Atomic save: write tmp sibling, then rename over the live file. */
export async function savePersistedTabs(
  state: { activeIndex: number; tabs: PersistedSessionTab[] },
  file = sessionsFilePath(),
): Promise<void> {
  const payload: PersistedTabsState = {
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
