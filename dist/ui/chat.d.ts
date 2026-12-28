/**
 * ═══════════════════════════════════════════════════════════════
 * Enhanced Chat Interface - Cod3x Code v4.0
 * Developed by CodexHaven
 *
 * Enhanced React Ink terminal UI with swarm support,
 * browser integration, and debug trail visualization
 * ═══════════════════════════════════════════════════════════════
 */
import React from 'react';
import { ChatMessage, Config, DebugTrail } from '@codex-types/index';
interface ChatInterfaceProps {
    messages: ChatMessage[];
    onSendMessage: (content: string) => Promise<void>;
    onSlashCommand: (command: string, args: string[]) => Promise<void>;
    isThinking: boolean;
    isStreaming: boolean;
    config: Config;
    trail?: DebugTrail;
    pickerActive?: boolean;
    /** Rows used outside this component (header/banner/status/picker). */
    chromeRows?: number;
    /** Live assistant text while streaming (tool markup already stripped). */
    streamingText?: string;
    /** Masked cooking counter while tools run ("+ 2 commands, 1 edit"). */
    activityText?: string;
    /** Per-step details revealed under the masked summary (Ctrl+O). */
    activityDetails?: string[];
    activityExpanded?: boolean;
    /** Toggle masked-step details (tap on the '+ N commands' line). */
    onToggleActivity?: () => void;
    /** Tap hit-rects (1-based columns) for session tabs on the top row. */
    tabRects?: {
        start: number;
        end: number;
    }[];
    /** Switch session by tab tap (touch terminals). */
    onTapSession?: (index: number) => void;
    /** Pending ask_user clarification (question + options) while a turn waits. */
    askPrompt?: {
        question: string;
        options: string[];
        index: number;
    } | null;
    /** Pick an ask_user option by index (tap). */
    onAskPick?: (index: number) => void;
    /** Free-form typed answer to a pending ask_user question. */
    onAskAnswer?: (text: string) => void;
}
/** Composer is always exactly this many content rows tall (plus borders),
 *  so typing more lines scrolls inside the box instead of growing it and
 *  reflowing the whole frame (the twitch/shake users saw). The height
 *  adapts to small terminals via inputRowsForHeight(). */
export declare const inputRowsForHeight: (rows: number) => number;
export declare const ChatInterface: React.FC<ChatInterfaceProps>;
export default ChatInterface;
//# sourceMappingURL=chat.d.ts.map