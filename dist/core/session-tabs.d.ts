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
import type { ChatMessage } from '@codex-types/index';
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
export declare function sessionsFilePath(): string;
/** Validate/normalize untrusted on-disk state (kill-corrupt or hand-edited). */
export declare function normalizePersistedTabs(raw: any): PersistedTabsState | null;
export declare function loadPersistedTabs(file?: string): Promise<PersistedTabsState | null>;
export declare function loadPersistedTabsSync(file?: string): PersistedTabsState | null;
/** Atomic save: write tmp sibling, then rename over the live file. */
export declare function savePersistedTabs(state: {
    activeIndex: number;
    tabs: PersistedSessionTab[];
}, file?: string): Promise<void>;
//# sourceMappingURL=session-tabs.d.ts.map