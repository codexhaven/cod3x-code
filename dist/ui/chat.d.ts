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
        index?: number;
        closeStart?: number;
    }[];
    /** Switch session by tab tap (touch terminals). */
    onTapSession?: (index: number) => void;
    /** Close a session by tapping its tab's ✕ zone (touch terminals). */
    onCloseSession?: (index: number) => void;
    /** Dismiss the floating slash-output widget (any tap while it's open). */
    onWidgetDismiss?: () => void;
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
type ParsedKey = {
    upArrow?: boolean;
    downArrow?: boolean;
    leftArrow?: boolean;
    rightArrow?: boolean;
    return?: boolean;
    tab?: boolean;
    backspace?: boolean;
    delete?: boolean;
    escape?: boolean;
    ctrl?: boolean;
    meta?: boolean;
    shift?: boolean;
    home?: boolean;
    end?: boolean;
    pageUp?: boolean;
    pageDown?: boolean;
    mouse?: boolean;
    mouseButton?: number;
    mouseX?: number;
    mouseY?: number;
    mouseRelease?: boolean;
    pasteStart?: boolean;
    pasteEnd?: boolean;
};
/**
 * Split a raw stdin chunk into individual key tokens.
 *
 * Ink's useInput parses a whole chunk as ONE keypress (see its docs:
 * pasted text arrives as a single callback), so fast typing, tmux
 * send-keys, or a terminal coalescing reads loses keys after the first.
 * Worse, Ink maps '\x7f' — the Backspace/DEL key on Termux and most
 * terminals — to forward-delete, so at end-of-line "Del" did nothing.
 * Reading raw stdin lets us process every token and tell '\x7f'
 * (backspace) apart from ESC[3~ (forward delete).
 * A trailing incomplete escape sequence is returned as `rest` to be
 * prepended to the next chunk.
 */
/** Paste-like unbracketed input: one physical chunk that is long or
 *  contains a newline. Ordinary keystrokes arrive as tiny chunks without
 *  newlines, so they keep their existing per-key behaviour. */
export declare function isBulkPasteChunk(text: string): boolean;
export declare function tokenizeChunk(text: string, inPaste?: boolean): {
    tokens: {
        raw: string;
        key: ParsedKey;
    }[];
    rest: string;
    inPaste: boolean;
};
export declare const ChatInterface: React.FC<ChatInterfaceProps>;
export default ChatInterface;
//# sourceMappingURL=chat.d.ts.map