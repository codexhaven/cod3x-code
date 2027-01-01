import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/**
 * ═══════════════════════════════════════════════════════════════
 * Enhanced Chat Interface - Cod3x Code v4.0
 * Developed by CodexHaven
 *
 * Enhanced React Ink terminal UI with swarm support,
 * browser integration, and debug trail visualization
 * ═══════════════════════════════════════════════════════════════
 */
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Box, Text, useInput, useStdout, useStdin } from 'ink';
import { filterCommands } from './slash-commands.js';
import { fitText } from './header-utils.js';
/** Composer is always exactly this many content rows tall (plus borders),
 *  so typing more lines scrolls inside the box instead of growing it and
 *  reflowing the whole frame (the twitch/shake users saw). The height
 *  adapts to small terminals via inputRowsForHeight(). */
export const inputRowsForHeight = (rows) => (rows < 26 ? 2 : rows < 34 ? 3 : 4);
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
export function isBulkPasteChunk(text) {
    // A chunk of ONLY line terminators/whitespace is a bare Enter (or
    // Ctrl+J), not paste — it must reach the normal submit/newline path,
    // otherwise Enter silently dies and nothing can be sent.
    const hasContent = text.replace(/[\r\n]/g, '').trim().length > 0;
    if (!hasContent)
        return false;
    return text.length >= 24 || /[\r\n]/.test(text);
}
export function tokenizeChunk(text, inPaste = false) {
    return tokenizeChunkInternal(text, inPaste);
}
function tokenizeChunkInternal(text, inPaste) {
    const tokens = [];
    let rest = '';
    let i = 0;
    while (i < text.length) {
        if (inPaste) {
            const end = text.indexOf('\x1b[201~', i);
            if (end === -1) {
                // A trailing partial end marker must survive to the next chunk.
                let keep = 0;
                for (let k = Math.max(i, text.length - 6); k < text.length; k++) {
                    if ('\x1b[201~'.startsWith(text.slice(k)))
                        keep = text.length - k;
                }
                const textEnd = text.length - keep;
                if (textEnd > i)
                    tokens.push({ raw: text.slice(i, textEnd), key: { pasteStart: true } });
                rest = keep ? text.slice(textEnd) : '';
                i = text.length;
                break;
            }
            if (end > i)
                tokens.push({ raw: text.slice(i, end), key: { pasteStart: true } });
            tokens.push({ raw: '\x1b[201~', key: { pasteEnd: true } });
            inPaste = false;
            i = end + '\x1b[201~'.length;
            continue;
        }
        const ch = text[i];
        const code = text.charCodeAt(i);
        if (ch === '\x1b') {
            if (i + 1 >= text.length) {
                rest = text.slice(i);
                break;
            }
            const next = text[i + 1];
            if (next === '[') {
                let j = i + 2;
                while (j < text.length && !(text.charCodeAt(j) >= 0x40 && text.charCodeAt(j) <= 0x7e))
                    j++;
                if (j >= text.length) {
                    rest = text.slice(i);
                    break;
                }
                const final = text[j];
                const rawParams = text.slice(i + 2, j);
                if (rawParams.startsWith('<')) {
                    // SGR mouse event: ESC[<button;x;yM (press/move) or m (release)
                    const mp = rawParams.slice(1).split(';').map((p) => parseInt(p, 10) || 0);
                    tokens.push({
                        raw: text.slice(i, j + 1),
                        key: { mouse: true, mouseButton: mp[0] || 0, mouseX: mp[1] || 0, mouseY: mp[2] || 0, mouseRelease: final === 'm' },
                    });
                    i = j + 1;
                    continue;
                }
                const parts = rawParams.split(';').map((p) => parseInt(p, 10) || 0);
                const mod = parts[1] || 0;
                const key = {};
                if (mod === 2)
                    key.shift = true;
                else if (mod === 3)
                    key.meta = true;
                else if (mod === 4) {
                    key.shift = true;
                    key.meta = true;
                }
                else if (mod === 5 || mod === 6) {
                    key.ctrl = true;
                    if (mod === 6)
                        key.shift = true;
                }
                else if (mod === 7) {
                    key.meta = true;
                    key.ctrl = true;
                }
                else if (mod >= 8) {
                    key.shift = true;
                    key.meta = true;
                    key.ctrl = true;
                }
                switch (final) {
                    case 'A':
                        key.upArrow = true;
                        break;
                    case 'B':
                        key.downArrow = true;
                        break;
                    case 'C':
                        key.rightArrow = true;
                        break;
                    case 'D':
                        key.leftArrow = true;
                        break;
                    case 'H':
                        key.home = true;
                        break;
                    case 'F':
                        key.end = true;
                        break;
                    case 'Z':
                        key.tab = true;
                        key.shift = true;
                        break;
                    case '~': {
                        const c = parts[0];
                        if (c === 200)
                            key.pasteStart = true;
                        else if (c === 201)
                            key.pasteEnd = true;
                        else if (c === 3)
                            key.delete = true;
                        else if (c === 1 || c === 7)
                            key.home = true;
                        else if (c === 4 || c === 8)
                            key.end = true;
                        else if (c === 5)
                            key.pageUp = true;
                        else if (c === 6)
                            key.pageDown = true;
                        break;
                    }
                    default: break; // bracketed-paste markers etc: token ignored downstream
                }
                tokens.push({ raw: text.slice(i, j + 1), key });
                if (key.pasteStart)
                    inPaste = true;
                i = j + 1;
                continue;
            }
            if (next === 'O') {
                if (i + 2 >= text.length) {
                    rest = text.slice(i);
                    break;
                }
                const f = text[i + 2];
                const key = {};
                if (f === 'A')
                    key.upArrow = true;
                else if (f === 'B')
                    key.downArrow = true;
                else if (f === 'C')
                    key.rightArrow = true;
                else if (f === 'D')
                    key.leftArrow = true;
                else if (f === 'H')
                    key.home = true;
                else if (f === 'F')
                    key.end = true;
                tokens.push({ raw: text.slice(i, i + 3), key });
                i += 3;
                continue;
            }
            // ESC + char = Alt/Meta+char (ESC+DEL = meta-backspace)
            tokens.push({
                raw: text.slice(i, i + 2),
                key: next === '\x7f' ? { meta: true, backspace: true } : { meta: true },
            });
            i += 2;
            continue;
        }
        if (ch === '\r') {
            tokens.push({ raw: ch, key: { return: true } });
            i++;
            continue;
        }
        if (ch === '\n') {
            tokens.push({ raw: ch, key: { return: true, ctrl: true } });
            i++;
            continue;
        }
        if (ch === '\t') {
            tokens.push({ raw: ch, key: { tab: true } });
            i++;
            continue;
        }
        if (ch === '\x7f' || ch === '\x08') {
            tokens.push({ raw: ch, key: { backspace: true } });
            i++;
            continue;
        }
        if (code < 0x20) {
            tokens.push({ raw: String.fromCharCode(code + 96), key: { ctrl: true } });
            i++;
            continue;
        }
        // Mouse-event residue: fragments of split SGR sequences that lost
        // their ESC prefix (e.g. '65;43;14M') must NEVER become draft text.
        // Drop ANY digits/; run ending in M/m at the current position —
        // including fused bursts ('...43M64;52;43M...') where the residue
        // does not run to end-of-chunk.
        const residue = text.slice(i).match(/^(?:\[?<)?[0-9]+(?:;[0-9]+)*[Mm]/);
        if (residue && /\d/.test(residue[0])) {
            tokens.push({ raw: residue[0], key: { mouse: true, mouseButton: 999 } });
            i += residue[0].length;
            continue;
        }
        // Printable run until the next control/escape byte (paste = one insert).
        let j = i + 1;
        while (j < text.length) {
            const c = text.charCodeAt(j);
            if (c < 0x20 || c === 0x7f)
                break;
            j++;
        }
        tokens.push({ raw: text.slice(i, j), key: {} });
        i = j;
    }
    return { tokens, rest, inPaste };
}
/** Approx rendered line count of text wrapped at `width` columns. */
function wrappedLineCount(text, width) {
    return wrapLines(text, Math.max(1, width)).length;
}
/** Word-aware wrap of one logical line: break at spaces (overflow flows
 *  to the next line intact); hard-break only overlong words. */
function wrapParagraph(line, width) {
    if (!line)
        return [''];
    const w = Math.max(1, width);
    const out = [];
    let rest = line;
    while (rest.length > w) {
        const cut = rest.lastIndexOf(' ', w);
        if (cut > 0) {
            out.push(rest.slice(0, cut));
            rest = rest.slice(cut + 1);
        }
        else {
            out.push(rest.slice(0, w));
            rest = rest.slice(w);
        }
    }
    out.push(rest);
    return out;
}
/** Last `maxLines` wrapped lines of `text` — used to clip one oversized
 *  message so the frame can never exceed the terminal height. */
function tailWrappedLines(text, width, maxLines) {
    const lines = [];
    for (const para of text.split('\n'))
        lines.push(...wrapParagraph(para, width));
    return lines.slice(-Math.max(1, maxLines)).join('\n');
}
/** Wrap text to display lines of at most `width` columns (word-aware). */
function wrapLines(text, width) {
    const lines = [];
    for (const para of text.split('\n'))
        lines.push(...wrapParagraph(para, width));
    return lines.length ? lines : [''];
}
export const ChatInterface = ({ messages, onSendMessage, onSlashCommand, isThinking, isStreaming, config, trail, pickerActive, chromeRows, streamingText, onToggleTurnTools, tabRects, onTapSession, onCloseSession, onWidgetDismiss, askPrompt, onAskPick, onAskAnswer: onAskAnswerProp, }) => {
    const [input, setInput] = useState('');
    const [cursor, setCursor] = useState(0);
    const [history, setHistory] = useState([]);
    const [historyIndex, setHistoryIndex] = useState(-1);
    const [paletteIndex, setPaletteIndex] = useState(0);
    // Transcript viewport: lines scrolled up from the tail (0 = follow).
    const [scrollOffset, setScrollOffset] = useState(0);
    useEffect(() => { setScrollOffset(0); }, [messages.length]);
    // Ref mirrors of the editing state. Ink can deliver several keypresses
    // from one stdin chunk before React re-renders, so a handler reading the
    // state values above sees the same stale cursor/input for every key in
    // the chunk (e.g. ←← collapsed to one move, making Delete remove the
    // wrong character). All mutations go through the refs synchronously and
    // mirror into state for rendering.
    const inputRef = useRef('');
    const cursorRef = useRef(0);
    const historyRef = useRef([]);
    const historyIndexRef = useRef(-1);
    const draftStashRef = useRef(null); // in-progress draft saved while browsing history
    const paletteIndexRef = useRef(0);
    // Raw-stdin token handling (see tokenizeChunk). rawHandledRef disables
    // the Ink useInput fallback once the raw listener is attached.
    const rawHandledRef = useRef(false);
    const escBufferRef = useRef('');
    const pasteBufferRef = useRef('');
    const inPasteRef = useRef(false);
    const escTimerRef = useRef(null);
    const processTokenRef = useRef(() => { });
    const insertTextRefs = useRef(() => { });
    const lastMouseYRef = useRef(null);
    const askPromptRef = useRef(askPrompt);
    askPromptRef.current = askPrompt;
    const onAskAnswerRef = useRef(null);
    onAskAnswerRef.current = onAskAnswerProp || null;
    const { stdout } = useStdout();
    const { stdin } = useStdin();
    const termWidth = stdout?.columns ?? 80;
    const termHeight = stdout?.rows ?? 24;
    const INPUT_ROWS = inputRowsForHeight(termHeight);
    const innerWidth = Math.max(10, termWidth - 6);
    const suggestions = filterCommands(input);
    const paletteOpen = suggestions.length > 0 && !pickerActive;
    // ----- wrapped-row layout for the multi-line input -----
    const rows = [];
    {
        let offset = 0;
        for (const logical of input.split('\n')) {
            if (logical.length === 0) {
                rows.push({ text: '', start: offset });
            }
            else {
                for (let i = 0; i < logical.length; i += innerWidth) {
                    rows.push({ text: logical.slice(i, i + innerWidth), start: offset + i });
                }
            }
            offset += logical.length + 1;
        }
        if (rows.length === 0)
            rows.push({ text: '', start: 0 });
    }
    let cursorRowIdx = rows.length - 1;
    for (let i = 0; i < rows.length; i++) {
        if (cursor >= rows[i].start && cursor <= rows[i].start + rows[i].text.length) {
            cursorRowIdx = i;
            break;
        }
    }
    const cursorCol = cursor - rows[cursorRowIdx].start;
    const winStart = rows.length > INPUT_ROWS
        ? Math.max(0, Math.min(cursorRowIdx - (INPUT_ROWS - 1), rows.length - INPUT_ROWS))
        : 0;
    const visibleRows = rows.slice(winStart, winStart + INPUT_ROWS);
    // ─── Frame budget ───
    // Everything rendered must fit inside termHeight. If messages (or the
    // palette/trail/thinking panels) push the frame past the terminal
    // height, the terminal scrolls and Ink's redraw shakes. So: fixed
    // composer height + a line budget for messages = remaining rows.
    // paletteOpen/suggestions here are render-state; the ref-state handler
    // below keeps editing correct regardless.
    const composerRows = INPUT_ROWS + 1; // hint line only (no composer box borders)
    // Per-turn grouping (OpenCode-style): each assistant narration carries
    // its own tool calls beneath it in the transcript. The only borrowed
    // rows left below the transcript are the ask_user prompt (and a single
    // live status line while thinking) — never a shared progress feed.
    const askRows = askPrompt ? 2 + askPrompt.options.length + 1 : 0;
    const liveLine = !askPrompt && (isThinking || isStreaming) && !streamingText?.trim() ? 1 : 0;
    const thinkingRows = askRows + liveLine;
    const askRowsRef = useRef(askRows);
    askRowsRef.current = askRows;
    // Panels (palette/trail) get only the rows actually left after chrome +
    // composer; otherwise opening the palette overflows small terminals
    // and the header scrolls off (shake). paletteItems additionally bounds
    // the rendered slice.
    const availForPanels = Math.max(0, termHeight - (chromeRows ?? 4) - composerRows - thinkingRows - 2);
    const paletteItems = paletteOpen ? Math.max(1, Math.min(8, suggestions.length, availForPanels - 4)) : 0;
    const paletteRows = paletteOpen ? paletteItems + 4 : 0;
    const trailItems = trail?.steps?.length
        ? Math.max(1, Math.min(5, trail.steps.length, availForPanels - paletteRows - 5))
        : 0;
    const trailRows = trail?.steps?.length ? trailItems + 5 : 0;
    const paletteStart = paletteOpen
        ? Math.max(0, Math.min(paletteIndex - (paletteItems - 1), Math.max(0, suggestions.length - paletteItems)))
        : 0;
    const rawLineBudget = Math.max(1, termHeight - (chromeRows ?? 4) - composerRows - paletteRows - trailRows - thinkingRows - 2);
    // Flatten the complete transcript to display lines and window it.
    // Nothing is elided or dropped: PgUp/PgDn moves the viewport,
    // new messages snap back to the tail (follow mode). Tool entries are
    // flattened with their narration: collapsed turns contribute ONE
    // "+ N tools" line; expanded turns contribute one line per entry.
    const msgWrapWidth = Math.max(10, termWidth - 8); // bubble padding (4) + margin so overflow wraps instead of clipping
    const turnToolsSummary = (m) => {
        const tools = m.turnTools || [];
        if (!tools.length)
            return '';
        const failed = tools.filter((t) => t.status === 'error').length;
        return `+ ${tools.length} tool${tools.length === 1 ? '' : 's'}${failed ? ` (${failed} failed)` : ''} · Ctrl+O`;
    };
    const allLines = [];
    messages.forEach((m, idx) => {
        for (const ln of wrapLines(m.content, msgWrapWidth))
            allLines.push({ text: ln, role: m.role, msgIdx: idx });
        if (m.role === 'assistant' && m.turnTools?.length) {
            if (m.turnToolsExpanded) {
                m.turnTools.forEach((t, ti) => {
                    const mark = t.status === 'ok' ? '✓' : t.status === 'error' ? '✗' : t.status === 'duplicate' ? '⧉' : '●';
                    const line = `${mark} ${t.label}${t.detail ? ` · ${t.detail}` : ''}`;
                    for (const ln of wrapLines(line, msgWrapWidth))
                        allLines.push({ text: ln, role: 'tool', msgIdx: idx, toolIdx: ti });
                });
            }
            else {
                allLines.push({ text: turnToolsSummary(m), role: 'tool', msgIdx: idx, isToolSummary: true });
            }
        }
    });
    const linesBudget = Math.max(1, rawLineBudget - (allLines.length > rawLineBudget ? 1 : 0));
    const maxScrollOffset = Math.max(0, allLines.length - linesBudget);
    const effScrollOffset = Math.min(scrollOffset, maxScrollOffset);
    const windowEnd = allLines.length - effScrollOffset;
    const windowStart = Math.max(0, windowEnd - linesBudget);
    const visibleMessages = [];
    {
        let lastIdx = -1;
        for (let li = windowStart; li < windowEnd; li++) {
            const e = allLines[li];
            if (e.msgIdx === lastIdx && visibleMessages.length && !e.isToolSummary && e.toolIdx === undefined) {
                visibleMessages[visibleMessages.length - 1].content += '\n' + e.text;
            }
            else if (e.msgIdx === lastIdx && visibleMessages.length && (e.isToolSummary || e.toolIdx !== undefined)) {
                const vm = visibleMessages[visibleMessages.length - 1];
                const src = messages[e.msgIdx];
                if (e.isToolSummary) {
                    vm.turnTools = src.turnTools;
                    vm.turnToolsExpanded = src.turnToolsExpanded;
                }
                else if (e.toolIdx !== undefined) {
                    // Expanded entry line: attach the single entry it came from.
                    const srcTool = src.turnTools?.[e.toolIdx];
                    if (srcTool) {
                        const existing = vm.turnTools || [];
                        if (!existing.some((t) => t === srcTool))
                            vm.turnTools = [...existing, srcTool];
                        vm.turnToolsExpanded = true;
                    }
                }
                vm._lastLineIdx = li;
            }
            else {
                const srcMsg = messages[e.msgIdx];
                visibleMessages.push({
                    role: e.role,
                    content: e.text,
                    turnTools: e.isToolSummary || e.toolIdx !== undefined ? srcMsg.turnTools : undefined,
                    turnToolsExpanded: e.isToolSummary || e.toolIdx !== undefined ? srcMsg.turnToolsExpanded : undefined,
                    _firstLineIdx: li,
                });
                lastIdx = e.msgIdx;
            }
        }
    }
    const hiddenLinesAbove = windowStart;
    const setCursorBoth = useCallback((pos) => {
        const clamped = Math.max(0, Math.min(pos, inputRef.current.length));
        cursorRef.current = clamped;
        setCursor(clamped);
    }, []);
    const setInputCursor = useCallback((v, pos) => {
        inputRef.current = v;
        const clamped = Math.max(0, Math.min(pos, v.length));
        cursorRef.current = clamped;
        paletteIndexRef.current = 0;
        setInput(v);
        setCursor(clamped);
        setPaletteIndex(0);
    }, []);
    const insertText = useCallback((t) => {
        const clean = t.replace(/\r/g, '');
        if (!clean)
            return;
        const cur = cursorRef.current;
        const v = inputRef.current;
        setInputCursor(v.slice(0, cur) + clean + v.slice(cur), cur + clean.length);
    }, [setInputCursor]);
    const lineStart = () => (cursorRef.current === 0 ? 0 : inputRef.current.lastIndexOf('\n', cursorRef.current - 1) + 1);
    const lineEnd = () => {
        const i = inputRef.current.indexOf('\n', cursorRef.current);
        return i === -1 ? inputRef.current.length : i;
    };
    const computeRows = useCallback((value) => {
        const out = [];
        let offset = 0;
        for (const logical of value.split('\n')) {
            if (logical.length === 0) {
                out.push({ text: '', start: offset });
            }
            else {
                for (let i = 0; i < logical.length; i += innerWidth) {
                    out.push({ text: logical.slice(i, i + innerWidth), start: offset + i });
                }
            }
            offset += logical.length + 1;
        }
        if (out.length === 0)
            out.push({ text: '', start: 0 });
        return out;
    }, [innerWidth]);
    const moveVertical = (dir) => {
        const curRows = computeRows(inputRef.current);
        const cur = cursorRef.current;
        let idx = curRows.length - 1;
        for (let i = 0; i < curRows.length; i++) {
            if (cur >= curRows[i].start && cur <= curRows[i].start + curRows[i].text.length) {
                idx = i;
                break;
            }
        }
        const target = curRows[idx + dir];
        if (!target)
            return false;
        const col = cur - curRows[idx].start;
        setCursorBoth(target.start + Math.min(col, target.text.length));
        return true;
    };
    const submitInput = useCallback(async (override) => {
        const value = override ?? inputRef.current;
        if (!value.trim())
            return;
        inputRef.current = '';
        cursorRef.current = 0;
        paletteIndexRef.current = 0;
        historyRef.current = [...historyRef.current, value];
        historyIndexRef.current = -1;
        draftStashRef.current = null;
        setInput('');
        setCursor(0);
        setPaletteIndex(0);
        setHistory(historyRef.current);
        setHistoryIndex(-1);
        const trimmed = value.trim();
        // While ask_user is pending, typed text answers the question
        // (digits handled by app-level keys; anything else is free-form).
        if (askPromptRef.current && onAskAnswerRef.current) {
            onAskAnswerRef.current(trimmed);
            return;
        }
        if (trimmed === '/') {
            inputRef.current = '/';
            cursorRef.current = 1;
            setInput('/');
            setCursor(1);
            return;
        }
        if (trimmed.startsWith('/')) {
            const parts = trimmed.slice(1).split(/\s+/).filter(Boolean);
            await onSlashCommand((parts[0] || '').toLowerCase(), parts.slice(1));
        }
        else {
            await onSendMessage(value);
        }
    }, [onSendMessage, onSlashCommand]);
    // One key token at a time. Called per-token from the raw stdin listener
    // (batched chunks split into tokens) or, on non-TTY stdin, from Ink's
    // useInput fallback below. All state reads go through refs so tokens in
    // the same chunk compose correctly.
    const processToken = (raw, key) => {
        if (pickerActive) {
            // A float (picker / slash-output widget) owns the screen; any tap dismisses it.
            if (key.mouse && !key.mouseRelease && onWidgetDismiss)
                onWidgetDismiss();
            return;
        }
        // Ctrl+C: consumed here as a control token (never inserted as text);
        // the exit itself is owned by app.tsx's useInput (handleExit).
        const curInput = inputRef.current;
        const curCursor = cursorRef.current;
        const curSuggestions = filterCommands(curInput);
        const curPaletteOpen = curSuggestions.length > 0 && !pickerActive;
        const isDelete = key.delete || raw === '\x1b[3~' || /^\x1b\[3[;\d]*~$/.test(raw || '');
        if (key.pasteStart) {
            inPasteRef.current = true;
            // The tokenizer marks only the paste payload with pasteStart; the
            // start marker itself arrives as its own token and must not be
            // inserted into the draft.
            if (raw !== '\x1b[200~')
                pasteBufferRef.current += raw.replace(/\r/g, '');
            return;
        }
        if (inPasteRef.current && !key.pasteEnd) {
            pasteBufferRef.current += raw.replace(/\r/g, '');
            return;
        }
        if (key.pasteEnd) {
            inPasteRef.current = false;
            const pasted = pasteBufferRef.current;
            pasteBufferRef.current = '';
            if (pasted)
                insertText(pasted);
            return;
        }
        // Transcript viewport scrolling (complete responses stay reachable).
        if (key.pageUp) {
            setScrollOffset((o) => o + Math.max(1, linesBudget));
            return;
        }
        if (key.pageDown) {
            setScrollOffset((o) => Math.max(0, o - Math.max(1, linesBudget)));
            return;
        }
        // Mouse wheel / touch swipe (Termux forwards touch as mouse events
        // when reporting is enabled): all of these compose with PgUp/PgDn
        // through the same scrollOffset.
        if (key.mouse) {
            const btn = key.mouseButton || 0;
            if (btn === 64)
                setScrollOffset((o) => o + 3); // wheel up -> older
            else if (btn === 65)
                setScrollOffset((o) => Math.max(0, o - 3)); // wheel down -> newer
            else if (btn === 0 && !key.mouseRelease) {
                // Touch tap (Termux forwards taps as mouse presses): tabs switch
                // sessions, tapping prompt text drops the cursor there, tapping
                // the '+ N commands' line expands/collapses the masked steps.
                const tx = key.mouseX || 0;
                const ty = key.mouseY || 0;
                if (ty === 1 && tabRects && (onTapSession || onCloseSession)) {
                    const hitRect = tabRects.find((r) => tx >= r.start && tx <= r.end);
                    if (hitRect) {
                        const idx = hitRect.index ?? tabRects.indexOf(hitRect);
                        if (onCloseSession && hitRect.closeStart != null && tx >= hitRect.closeStart) {
                            onCloseSession(idx);
                            return;
                        }
                        if (onTapSession) {
                            onTapSession(idx);
                            return;
                        }
                    }
                }
                // Composer rows are anchored above the hint line (last chat row).
                const belowChat = Math.max(0, (chromeRows ?? 4) - 1); // status/picker/form rows under chat
                const chatLastRow = termHeight - belowChat;
                const composerFirstRow = chatLastRow - INPUT_ROWS;
                if (askPromptRef.current && onAskPick) {
                    // Options render in the borrowed zone above the composer.
                    const wbTop = composerFirstRow - (askRowsRef.current);
                    const oi = ty - (wbTop + 1);
                    if (oi >= 0 && oi < askPromptRef.current.options.length) {
                        onAskPick(oi);
                        return;
                    }
                }
                if (ty >= composerFirstRow && ty < chatLastRow) {
                    const row = rows[winStart + (ty - composerFirstRow)];
                    if (row) {
                        const col = Math.max(0, Math.min(row.text.length, tx - 4));
                        cursorRef.current = row.start + col;
                        setCursor(cursorRef.current);
                    }
                    return;
                }
                // Tap a turn's "+ N tools" line (or its entries) to expand/collapse it.
                if (onToggleTurnTools) {
                    const lineIdx = windowStart + (ty - 1);
                    const hit = allLines[lineIdx];
                    if (hit && hit.isToolSummary) {
                        onToggleTurnTools(hit.msgIdx);
                        return;
                    }
                }
                return;
            }
            else if ((btn & 32) && (btn & 3) === 0 && !key.mouseRelease) {
                const y = key.mouseY || 0;
                const lastY = lastMouseYRef.current;
                if (lastY !== null && y !== lastY) {
                    const dy = lastY - y; // swipe up (y decreases) reveals older lines
                    setScrollOffset((o) => (dy > 0 ? o + dy : Math.max(0, o + dy)));
                }
                lastMouseYRef.current = y;
            }
            if (key.mouseRelease)
                lastMouseYRef.current = null;
            return;
        }
        // Plain ↑/↓ ALWAYS edit the prompt: walk wrapped rows inside the text
        // area first, then step through sent-prompt history (previous/recent,
        // draft stashed and restored). Transcript scrolling lives on
        // Shift+↑/↓ and Ctrl+↑/↓, plus PgUp/PgDn; Home/End ALWAYS jump the
        // transcript (session start / end) — line start/end is Ctrl+A / Ctrl+E.
        if ((key.shift || key.ctrl) && key.upArrow) {
            setScrollOffset((o) => o + 1);
            return;
        }
        if ((key.shift || key.ctrl) && key.downArrow) {
            setScrollOffset((o) => Math.max(0, o - 1));
            return;
        }
        if (key.home) {
            setScrollOffset(Number.MAX_SAFE_INTEGER);
            return;
        }
        if (key.end) {
            setScrollOffset(0);
            return;
        }
        if (curPaletteOpen) {
            if (key.upArrow) {
                const next = (paletteIndexRef.current - 1 + curSuggestions.length) % curSuggestions.length;
                paletteIndexRef.current = next;
                setPaletteIndex(next);
                return;
            }
            if (key.downArrow) {
                const next = (paletteIndexRef.current + 1) % curSuggestions.length;
                paletteIndexRef.current = next;
                setPaletteIndex(next);
                return;
            }
            if (key.tab) {
                const c = curSuggestions[Math.min(paletteIndexRef.current, curSuggestions.length - 1)];
                if (c)
                    setInputCursor('/' + c.name + (c.args ? ' ' : ''), ('/' + c.name + (c.args ? ' ' : '')).length);
                return;
            }
            if (key.return) {
                const c = curSuggestions[Math.min(paletteIndexRef.current, curSuggestions.length - 1)];
                const typed = curInput.slice(1).toLowerCase();
                const exact = c && (c.name === typed || c.aliases?.includes(typed));
                if (c && !exact) {
                    // Half-typed or misspelled command: accept the highlighted
                    // suggestion instead of submitting the fragment. Commands
                    // taking arguments complete the name and wait for args;
                    // argument-less commands complete and run immediately.
                    const completed = '/' + c.name + (c.args ? ' ' : '');
                    if (c.args) {
                        setInputCursor(completed, completed.length);
                    }
                    else {
                        void submitInput(completed);
                    }
                    return;
                }
                // exact match: fall through to normal submit below
            }
        }
        if (key.return) {
            if (key.shift || key.ctrl) {
                insertText('\n');
            }
            else {
                void submitInput();
            }
            return;
        }
        if (key.backspace) {
            if (curCursor > 0)
                setInputCursor(curInput.slice(0, curCursor - 1) + curInput.slice(curCursor), curCursor - 1);
            return;
        }
        if (isDelete) {
            if (curCursor < curInput.length)
                setInputCursor(curInput.slice(0, curCursor) + curInput.slice(curCursor + 1), curCursor);
            return;
        }
        if (key.leftArrow) {
            if (key.meta) {
                const before = curInput.slice(0, curCursor).replace(/\s+$/, '');
                const idx = Math.max(before.lastIndexOf(' '), before.lastIndexOf('\n'));
                setCursorBoth(idx + 1);
            }
            else {
                setCursorBoth(curCursor - 1);
            }
            return;
        }
        if (key.rightArrow) {
            if (key.meta) {
                const m = curInput.slice(curCursor).match(/^\s*\S+\s*/);
                setCursorBoth(m ? curCursor + m[0].length : curInput.length);
            }
            else {
                setCursorBoth(curCursor + 1);
            }
            return;
        }
        if (key.ctrl && raw === 'a') {
            setCursorBoth(lineStart());
            return;
        }
        if (key.ctrl && raw === 'e') {
            setCursorBoth(lineEnd());
            return;
        }
        if (key.ctrl && raw === 'u') {
            setInputCursor('', 0);
            return;
        }
        if (key.ctrl && raw === 'k') {
            const e = lineEnd();
            setInputCursor(curInput.slice(0, curCursor) + curInput.slice(e), curCursor);
            return;
        }
        if (key.upArrow) {
            if (moveVertical(-1))
                return;
            // At the top row (or empty prompt): previous sent prompt.
            if (historyRef.current.length > 0) {
                // Entering history from a fresh draft: stash it so ↓ past the
                // newest entry restores it instead of silently discarding it.
                if (historyIndexRef.current === -1)
                    draftStashRef.current = curInput;
                const newIndex = historyIndexRef.current === -1 ? historyRef.current.length - 1 : Math.max(0, historyIndexRef.current - 1);
                historyIndexRef.current = newIndex;
                setHistoryIndex(newIndex);
                setInputCursor(historyRef.current[newIndex], historyRef.current[newIndex].length);
            }
            else {
                // No history to recall: fall back to scrolling the transcript.
                setScrollOffset((o) => o + 1);
            }
            return;
        }
        if (key.downArrow) {
            if (moveVertical(1))
                return;
            // At the bottom row (or empty prompt): next/more-recent sent prompt,
            // then back to the stashed draft past the newest entry.
            if (historyIndexRef.current !== -1) {
                const newIndex = historyIndexRef.current + 1;
                if (newIndex >= historyRef.current.length) {
                    historyIndexRef.current = -1;
                    setHistoryIndex(-1);
                    const draft = draftStashRef.current ?? '';
                    draftStashRef.current = null;
                    setInputCursor(draft, draft.length);
                }
                else {
                    historyIndexRef.current = newIndex;
                    setHistoryIndex(newIndex);
                    setInputCursor(historyRef.current[newIndex], historyRef.current[newIndex].length);
                }
            }
            else if (!curInput) {
                // Empty prompt, no history browsing: scroll the transcript down.
                setScrollOffset((o) => Math.max(0, o - 1));
            }
            return;
        }
        if (key.ctrl && raw === 'c')
            return; // Ctrl+C owned by app exit handler
        if (raw && !key.ctrl && !key.meta && !raw.startsWith('\x1b') && !/[\u0000-\u001f\u007f]/.test(raw)) {
            insertText(raw);
        }
    };
    processTokenRef.current = processToken;
    insertTextRefs.current = insertText;
    // Fallback for non-TTY stdin (pipes/automation), where raw mode and the
    // raw listener below aren't available. Ink parses one keypress per
    // chunk here; the raw path is what interactive terminals use.
    useInput((raw, key) => {
        if (rawHandledRef.current)
            return;
        processTokenRef.current(raw, key);
    });
    // Raw stdin: split every chunk into key tokens so batched keys (fast
    // typing, tmux send-keys, paste) each take effect, and '\x7f' means
    // backspace while ESC[3~ means forward-delete (Ink conflates both).
    // App-level shortcuts (picker nav, Ctrl+L/O/S/T) still run through
    // Ink's own useInput in app.tsx on the same stream.
    useEffect(() => {
        if (!stdin || !stdin.isTTY)
            return;
        rawHandledRef.current = true;
        const onData = (chunk) => {
            const text = escBufferRef.current + (Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk));
            escBufferRef.current = '';
            // Unbracketed paste (some terminals/clipboards): buffer a bulk
            // chunk as ONE unsent draft. Without this, embedded \n bytes were
            // tokenized as Enter and the text was submitted in fragments.
            // Bracketed paste keeps its own path below via inPasteRef.
            if (!inPasteRef.current && !text.includes('\x1b[200~') && isBulkPasteChunk(text)) {
                insertTextRefs.current(text.replace(/\r/g, ''));
                return;
            }
            if (escTimerRef.current) {
                clearTimeout(escTimerRef.current);
                escTimerRef.current = null;
            }
            const tokenized = tokenizeChunkInternal(text, inPasteRef.current);
            const { tokens, rest } = tokenized;
            inPasteRef.current = tokenized.inPaste;
            escBufferRef.current = rest;
            for (const tok of tokens)
                processTokenRef.current(tok.raw, tok.key);
            if (rest) {
                // Incomplete escape sequence: flush as a bare Escape shortly,
                // in case it really was the Escape key split across reads.
                escTimerRef.current = setTimeout(() => {
                    if (inPasteRef.current)
                        return;
                    escBufferRef.current = '';
                    escTimerRef.current = null;
                    processTokenRef.current('\x1b', { escape: true });
                }, 50);
            }
        };
        stdin.on('data', onData);
        return () => {
            stdin.off('data', onData);
            rawHandledRef.current = false;
            escBufferRef.current = '';
            pasteBufferRef.current = '';
            inPasteRef.current = false;
            if (escTimerRef.current) {
                clearTimeout(escTimerRef.current);
                escTimerRef.current = null;
            }
        };
    }, [stdin]);
    // Terminal resize (phone keyboard open/close changes rows constantly):
    // Ink only redraws changed lines against the OLD frame height, leaving
    // stray fragments of the previous frame on screen. Clear the screen
    // and force a re-render so the new frame is drawn from a clean slate.
    const [, setResizeTick] = useState(0);
    useEffect(() => {
        if (!stdout)
            return;
        const onResize = () => {
            try {
                stdout.write('\x1b[2J\x1b[H');
            }
            catch { /* ignore */ }
            setResizeTick((t) => t + 1);
        };
        stdout.on('resize', onResize);
        return () => { stdout.off?.('resize', onResize); };
    }, [stdout]);
    // Borrowed zone below the transcript: ONLY the ask_user prompt (with
    // its options) and a single live status line while thinking. Tool
    // calls now live in the transcript under their narration (per-turn
    // grouping) — there is no shared progress feed anymore.
    const borrowedNodes = [];
    if (askPrompt) {
        borrowedNodes.push(_jsx(Text, { bold: true, color: "#00D4AA", children: fitText(`? ${askPrompt.question}`, Math.max(8, termWidth - 6)) }, "wq"));
        askPrompt.options.forEach((opt, i) => {
            borrowedNodes.push(_jsx(Text, { color: i === askPrompt.index ? 'green' : 'gray', children: `${i === askPrompt.index ? '❯' : ' '} ${i + 1}. ${fitText(opt, Math.max(8, termWidth - 10))}` }, `wo${i}`));
        });
        borrowedNodes.push(_jsx(Text, { dimColor: true, children: "Type a number, tap an option, or type your own answer \u00B7 Esc dismiss" }, "wh"));
    }
    else if (liveLine) {
        borrowedNodes.push(isThinking
            ? _jsxs(Text, { color: "yellow", children: [_jsx(Spinner, {}), " Thinking..."] }, "wspin")
            : _jsx(Text, { color: "cyan", children: "Streaming..." }, "wspin"));
    }
    const borrowedVisible = borrowedNodes.slice(-thinkingRows);
    return (_jsxs(Box, { flexDirection: "column", flexGrow: 1, children: [_jsxs(Box, { flexDirection: "column", flexGrow: 1, children: [hiddenLinesAbove > 0 && (_jsx(Text, { dimColor: true, children: fitText(`… ${hiddenLinesAbove} lines above (PgUp/PgDn scroll)`, Math.max(8, termWidth)) })), visibleMessages.map((msg, idx) => (_jsx(React.Fragment, { children: _jsx(MessageBubble, { message: msg, config: config }) }, idx))), thinkingRows > 0 && (_jsx(Box, { flexDirection: "column", justifyContent: "flex-end", height: thinkingRows, paddingX: 2, children: borrowedVisible })), trail && trail.steps.length > 0 && (_jsxs(Box, { flexDirection: "column", borderStyle: "single", borderColor: "gray", paddingX: 1, marginY: 1, children: [_jsxs(Text, { bold: true, color: "magenta", children: ["Debug Trail (", trail.status, ")"] }), trail.steps.slice(-Math.max(1, trailItems)).map((step, i) => (_jsx(Text, { color: step.success ? 'green' : 'red', dimColor: i < trail.steps.length - 3, children: fitText(`${step.type}: ${step.description}`, Math.max(10, termWidth - 6)) }, i)))] }))] }), paletteOpen && (_jsxs(Box, { flexDirection: "column", borderStyle: "single", borderColor: "gray", paddingX: 1, marginBottom: 1, children: [suggestions.slice(paletteStart, paletteStart + Math.max(1, paletteItems)).map((c, i) => {
                        const gi = paletteStart + i;
                        return (_jsx(Text, { color: gi === paletteIndex ? 'green' : 'gray', children: fitText(`${gi === paletteIndex ? '❯ ' : '  '}/${c.name}${c.args ? ` ${c.args}` : ''} — ${c.description}`, Math.max(10, termWidth - 6)) }, c.name));
                    }), _jsx(Text, { dimColor: true, children: "\u2191\u2193 choose \u00B7 Tab complete \u00B7 Enter run" })] })), _jsx(Box, { paddingX: 1, flexDirection: "column", height: INPUT_ROWS, children: input === '' ? (_jsxs(_Fragment, { children: [_jsxs(Text, { backgroundColor: "#606060", children: [_jsxs(Text, { color: askPrompt ? 'yellow' : 'cyan', children: [askPrompt ? '?' : (isThinking ? '...' : '>'), " "] }), _jsx(Text, { inverse: true, children: " " }), _jsx(Text, { dimColor: true, children: fitText(askPrompt ? 'Type your answer… (or tap/press a number above)' : 'Ask Cod3x anything... (/help for commands)', Math.max(8, innerWidth - 3)) }), ' '.repeat(6)] }), Array.from({ length: INPUT_ROWS - 1 }).map((_, i) => (_jsx(Text, { backgroundColor: "#606060", children: ' '.repeat(Math.max(10, termWidth - 3)) }, i)))] })) : (Array.from({ length: INPUT_ROWS }).map((_, vi) => {
                    const row = visibleRows[vi];
                    if (!row)
                        return _jsx(Text, { backgroundColor: "#606060", children: ' '.repeat(Math.max(10, termWidth - 3)) }, vi);
                    const globalIdx = winStart + vi;
                    const isCursorRow = globalIdx === cursorRowIdx;
                    const before = isCursorRow ? row.text.slice(0, cursorCol) : row.text;
                    const cursorChar = isCursorRow ? (row.text[cursorCol] ?? ' ') : '';
                    const after = isCursorRow ? row.text.slice(cursorCol + 1) : '';
                    const pad = ' '.repeat(Math.max(0, termWidth - 3 - (2 + row.text.length + (isCursorRow && cursorCol >= row.text.length ? 1 : 0))));
                    return (_jsxs(Text, { backgroundColor: "#606060", children: [_jsxs(Text, { color: "cyan", children: [globalIdx === 0 ? '>' : ' ', " "] }), before, isCursorRow && _jsx(Text, { inverse: true, children: cursorChar }), after, pad] }, vi));
                })) }), _jsx(Text, { dimColor: true, children: fitText('Enter send · ↑↓ prompt/history · Shift/Ctrl+↑↓ + PgUp/PgDn/Home/End scroll · tap edits · Ctrl+J new line · Ctrl+O details', Math.max(10, termWidth)) })] }));
};
/**
 * Terminal markdown rendering for assistant text (chat, swarm synthesis
 * and streaming all share this path): models emit **bold**, `code`,
 * ### headings and pipe tables — raw, that looks amateur in a terminal.
 * Here: bold -> bold teal, code -> yellow, headings -> clean teal-bold
 * lines, tables -> pipe-free rows, bullets -> •, stray markers stripped.
 * Emphasis is carried by colour/weight, not asterisks and slashes.
 */
const EMPHASIS_COLOR = '#00D4AA';
function renderInline(text, keyPrefix) {
    const out = [];
    const re = /(\*\*[^*\n]+?\*\*|__[^_\n]+__|`[^`\n]+`|\*[^*\n]+?\*|\[[^\]\n]+\]\([^)\n]+\)|~~[^~\n]+~~)/g;
    let last = 0;
    let m;
    let k = 0;
    const pushPlain = (s) => {
        const cleaned = s.replace(/\*\*/g, '').replace(/__/g, '').replace(/`/g, '');
        if (cleaned)
            out.push(cleaned);
    };
    while ((m = re.exec(text)) !== null) {
        if (m.index > last)
            pushPlain(text.slice(last, m.index));
        const tok = m[0];
        const key = `${keyPrefix}-${k++}`;
        if (tok.startsWith('**') || tok.startsWith('__')) {
            out.push(_jsx(Text, { bold: true, color: EMPHASIS_COLOR, children: tok.slice(2, -2) }, key));
        }
        else if (tok.startsWith('`')) {
            out.push(_jsx(Text, { color: "yellow", children: tok.slice(1, -1) }, key));
        }
        else if (tok.startsWith('[')) {
            const link = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
            if (link) {
                out.push(_jsx(Text, { color: "cyan", underline: true, children: link[1] }, key));
                if (link[2] && link[2] !== link[1])
                    out.push(_jsxs(Text, { dimColor: true, children: [" (", link[2], ")"] }, key + 'u'));
            }
            else
                pushPlain(tok);
        }
        else if (tok.startsWith('~~')) {
            out.push(_jsx(Text, { dimColor: true, children: tok.slice(2, -2) }, key));
        }
        else {
            out.push(_jsx(Text, { italic: true, children: tok.slice(1, -1) }, key));
        }
        last = m.index + tok.length;
    }
    if (last < text.length)
        pushPlain(text.slice(last));
    return out;
}
function renderAssistantContent(content) {
    const lines = content.split('\n');
    const out = [];
    let i = 0;
    let key = 0;
    while (i < lines.length) {
        const raw = lines[i];
        const trimmed = raw.trim();
        // Pipe table block -> pipe-free rows (separator row dropped,
        // first row rendered as an emphasized header).
        if (/^\|/.test(trimmed)) {
            const rows = [];
            while (i < lines.length && /^\s*\|/.test(lines[i])) {
                const cells = lines[i].trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
                if (!cells.every((c) => /^:?-{2,}:?$/.test(c)))
                    rows.push(cells);
                i++;
            }
            for (const [r, cells] of rows.entries()) {
                out.push(_jsx(Text, { children: cells.map((c, ci) => (_jsxs(React.Fragment, { children: [ci > 0 ? _jsx(Text, { dimColor: true, children: '  ' }) : null, r === 0
                                ? _jsx(Text, { bold: true, color: EMPHASIS_COLOR, children: renderInline(c, `t${key}-${ci}`) })
                                : renderInline(c, `t${key}-${ci}`)] }, ci))) }, key++));
            }
            continue;
        }
        const heading = trimmed.match(/^#{1,6}\s+(.*)$/);
        if (heading) {
            out.push(_jsx(Text, { bold: true, color: EMPHASIS_COLOR, children: renderInline(heading[1], `h${key}`) }, key++));
            i++;
            continue;
        }
        if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
            out.push(_jsx(Text, { dimColor: true, children: '─'.repeat(24) }, key++));
            i++;
            continue;
        }
        const bullet = trimmed.match(/^[-*•]\s+(.*)$/);
        if (bullet) {
            out.push(_jsxs(Text, { children: [_jsx(Text, { dimColor: true, children: "\u2022 " }), renderInline(bullet[1], `b${key}`)] }, key++));
            i++;
            continue;
        }
        const quote = trimmed.match(/^>\s?(.*)$/);
        if (quote) {
            out.push(_jsxs(Text, { dimColor: true, children: ["\u2502 ", renderInline(quote[1], `q${key}`)] }, key++));
            i++;
            continue;
        }
        out.push(_jsx(Text, { children: renderInline(raw, `l${key}`) }, key++));
        i++;
    }
    return out;
}
const MessageBubble = ({ message, config }) => {
    const colors = config.ui.colors;
    // No per-message label rows ("You"/"Cod3x by CodexHaven") and no
    // vertical padding — they cost 3 rows per message on phone screens.
    // User prompts are distinguished by blue text instead.
    switch (message.role) {
        case 'user':
            return (_jsx(Box, { paddingX: 2, children: _jsx(Text, { color: "blue", children: message.content }) }));
        case 'assistant': {
            // Shared by single-agent chat, swarm synthesis and streaming.
            // Per-turn grouping: tool entries render directly beneath the
            // narration that produced them — collapsed to one "+ N tools"
            // line, expanded to one status line per call.
            const tools = message.turnTools || [];
            const failed = tools.filter((t) => t.status === 'error').length;
            return (_jsxs(Box, { paddingX: 2, flexDirection: "column", children: [renderAssistantContent(message.content), tools.length > 0 && !message.turnToolsExpanded && (_jsx(Text, { dimColor: true, children: `+ ${tools.length} tool${tools.length === 1 ? '' : 's'}${failed ? ` (${failed} failed)` : ''} · Ctrl+O` })), tools.length > 0 && message.turnToolsExpanded && tools.map((t, ti) => {
                        const mark = t.status === 'ok' ? '✓' : t.status === 'error' ? '✗' : t.status === 'duplicate' ? '⧉' : '●';
                        const color = t.status === 'error' ? 'red' : t.status === 'duplicate' ? 'yellow' : undefined;
                        return (_jsx(Text, { dimColor: !color, color: color, children: `${mark} ${t.label}${t.detail ? ` · ${t.detail}` : ''}` }, ti));
                    })] }));
        }
        case 'system':
            return (_jsx(Box, { paddingX: 2, children: _jsx(Text, { color: colors.muted, children: message.content }) }));
        default:
            return (_jsx(Box, { paddingX: 2, children: _jsx(Text, { children: message.content }) }));
    }
};
const Spinner = () => {
    const [frame, setFrame] = React.useState(0);
    const frames = ['\u28B2', '\u28B6', '\u28B7', '\u28BF', '\u28FB', '\u28F9', '\u28E9', '\u28CB'];
    React.useEffect(() => {
        const interval = setInterval(() => setFrame((prev) => (prev + 1) % frames.length), 80);
        return () => clearInterval(interval);
    }, []);
    return _jsx(Text, { children: frames[frame] });
};
export default ChatInterface;
//# sourceMappingURL=chat.js.map