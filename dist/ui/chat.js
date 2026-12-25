import { jsxs as _jsxs, jsx as _jsx } from "react/jsx-runtime";
/**
 * ═══════════════════════════════════════════════════════════════
 * Enhanced Chat Interface - Cod3x Code v4.0
 * Developed by CodexHaven
 *
 * Enhanced React Ink terminal UI with swarm support,
 * browser integration, and debug trail visualization
 * ═══════════════════════════════════════════════════════════════
 */
import React, { useState, useCallback } from 'react';
import { Box, Text, useInput, useStdout } from 'ink';
import { filterCommands } from './slash-commands.js';
export const ChatInterface = ({ messages, onSendMessage, onSlashCommand, isThinking, isStreaming, config, trail, pickerActive, }) => {
    const [input, setInput] = useState('');
    const [cursor, setCursor] = useState(0);
    const [history, setHistory] = useState([]);
    const [historyIndex, setHistoryIndex] = useState(-1);
    const [paletteIndex, setPaletteIndex] = useState(0);
    const { stdout } = useStdout();
    const termWidth = stdout?.columns ?? 80;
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
    const winStart = rows.length > 6 ? Math.max(0, Math.min(cursorRowIdx - 5, rows.length - 6)) : 0;
    const visibleRows = rows.slice(winStart, winStart + 6);
    const setInputCursor = useCallback((v, pos) => {
        setInput(v);
        setCursor(Math.max(0, Math.min(pos, v.length)));
        setPaletteIndex(0);
    }, []);
    const insertText = useCallback((t) => {
        const clean = t.replace(/\r/g, '');
        if (!clean)
            return;
        setInputCursor(input.slice(0, cursor) + clean + input.slice(cursor), cursor + clean.length);
    }, [input, cursor, setInputCursor]);
    const lineStart = () => (cursor === 0 ? 0 : input.lastIndexOf('\n', cursor - 1) + 1);
    const lineEnd = () => {
        const i = input.indexOf('\n', cursor);
        return i === -1 ? input.length : i;
    };
    const moveVertical = (dir) => {
        const target = rows[cursorRowIdx + dir];
        if (!target)
            return false;
        setCursor(target.start + Math.min(cursorCol, target.text.length));
        return true;
    };
    const submitInput = useCallback(async (override) => {
        const value = override ?? input;
        if (!value.trim())
            return;
        setInput('');
        setCursor(0);
        setHistory((prev) => [...prev, value]);
        setHistoryIndex(-1);
        const trimmed = value.trim();
        if (trimmed === '/') {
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
    }, [input, onSendMessage, onSlashCommand]);
    useInput((raw, key) => {
        if (pickerActive)
            return;
        if (paletteOpen) {
            if (key.upArrow) {
                setPaletteIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
                return;
            }
            if (key.downArrow) {
                setPaletteIndex((i) => (i + 1) % suggestions.length);
                return;
            }
            if (key.tab) {
                const c = suggestions[Math.min(paletteIndex, suggestions.length - 1)];
                if (c)
                    setInputCursor('/' + c.name + (c.args ? ' ' : ''), ('/' + c.name + (c.args ? ' ' : '')).length);
                return;
            }
            if (key.return) {
                const c = suggestions[Math.min(paletteIndex, suggestions.length - 1)];
                const typed = input.slice(1).toLowerCase();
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
            if (cursor > 0)
                setInputCursor(input.slice(0, cursor - 1) + input.slice(cursor), cursor - 1);
            return;
        }
        if (key.delete) {
            if (cursor < input.length)
                setInputCursor(input.slice(0, cursor) + input.slice(cursor + 1), cursor);
            return;
        }
        if (key.leftArrow) {
            if (key.meta) {
                const before = input.slice(0, cursor).replace(/\s+$/, '');
                const idx = Math.max(before.lastIndexOf(' '), before.lastIndexOf('\n'));
                setCursor(idx + 1);
            }
            else {
                setCursor(Math.max(0, cursor - 1));
            }
            return;
        }
        if (key.rightArrow) {
            if (key.meta) {
                const m = input.slice(cursor).match(/^\s*\S+\s*/);
                setCursor(m ? cursor + m[0].length : input.length);
            }
            else {
                setCursor(Math.min(input.length, cursor + 1));
            }
            return;
        }
        if (key.home || (key.ctrl && raw === 'a')) {
            setCursor(lineStart());
            return;
        }
        if (key.end || (key.ctrl && raw === 'e')) {
            setCursor(lineEnd());
            return;
        }
        if (key.ctrl && raw === 'u') {
            setInputCursor('', 0);
            return;
        }
        if (key.ctrl && raw === 'k') {
            const e = lineEnd();
            setInputCursor(input.slice(0, cursor) + input.slice(e), cursor);
            return;
        }
        if (key.upArrow) {
            if (moveVertical(-1))
                return;
            if (history.length > 0) {
                const newIndex = historyIndex === -1 ? history.length - 1 : Math.max(0, historyIndex - 1);
                setHistoryIndex(newIndex);
                setInputCursor(history[newIndex], history[newIndex].length);
            }
            return;
        }
        if (key.downArrow) {
            if (moveVertical(1))
                return;
            if (historyIndex !== -1) {
                const newIndex = historyIndex + 1;
                if (newIndex >= history.length) {
                    setHistoryIndex(-1);
                    setInputCursor('', 0);
                }
                else {
                    setHistoryIndex(newIndex);
                    setInputCursor(history[newIndex], history[newIndex].length);
                }
            }
            return;
        }
        if (raw && !key.ctrl && !key.meta) {
            insertText(raw);
        }
    });
    return (_jsxs(Box, { flexDirection: "column", flexGrow: 1, children: [_jsxs(Box, { flexDirection: "column", flexGrow: 1, children: [messages.length > 12 && (_jsxs(Text, { dimColor: true, children: ["\u2026 ", messages.length - 12, " earlier messages hidden in TUI (full session kept in memory)"] })), messages.slice(-12).map((msg, idx) => (_jsx(MessageBubble, { message: msg, config: config }, idx))), isThinking && (_jsx(Box, { paddingX: 2, paddingY: 1, children: _jsxs(Text, { color: "yellow", children: [_jsx(Spinner, {}), " Thinking..."] }) })), isStreaming && (_jsx(Box, { paddingX: 2, paddingY: 1, children: _jsx(Text, { color: "cyan", children: "Streaming..." }) })), trail && trail.steps.length > 0 && (_jsxs(Box, { flexDirection: "column", borderStyle: "single", borderColor: "gray", paddingX: 1, marginY: 1, children: [_jsxs(Text, { bold: true, color: "magenta", children: ["Debug Trail (", trail.status, ")"] }), trail.steps.slice(-5).map((step, i) => (_jsxs(Text, { color: step.success ? 'green' : 'red', dimColor: i < trail.steps.length - 3, children: [step.type, ": ", step.description.slice(0, 60)] }, i)))] }))] }), paletteOpen && (_jsxs(Box, { flexDirection: "column", borderStyle: "single", borderColor: "gray", paddingX: 1, marginBottom: 1, children: [suggestions.slice(0, 8).map((c, i) => (_jsxs(Text, { color: i === paletteIndex ? 'green' : 'gray', children: [i === paletteIndex ? '❯ ' : '  ', "/", c.name, c.args ? ` ${c.args}` : '', " \u2014 ", c.description] }, c.name))), _jsx(Text, { dimColor: true, children: "\u2191\u2193 choose \u00B7 Tab complete \u00B7 Enter run" })] })), _jsx(Box, { borderStyle: "single", borderColor: "cyan", paddingX: 1, flexDirection: "column", children: input === '' ? (_jsxs(Text, { children: [_jsxs(Text, { color: "cyan", children: [isThinking ? '...' : '>', " "] }), _jsx(Text, { inverse: true, children: " " }), _jsx(Text, { dimColor: true, children: "Ask Cod3x anything... (/help for commands)" })] })) : (visibleRows.map((row, vi) => {
                    const globalIdx = winStart + vi;
                    const isCursorRow = globalIdx === cursorRowIdx;
                    const before = isCursorRow ? row.text.slice(0, cursorCol) : row.text;
                    const cursorChar = isCursorRow ? (row.text[cursorCol] ?? ' ') : '';
                    const after = isCursorRow ? row.text.slice(cursorCol + 1) : '';
                    return (_jsxs(Text, { children: [_jsxs(Text, { color: "cyan", children: [globalIdx === 0 ? '>' : ' ', " "] }), before, isCursorRow && _jsx(Text, { inverse: true, children: cursorChar }), after] }, globalIdx));
                })) }), _jsx(Text, { dimColor: true, children: "Enter send \u00B7 Ctrl+J new line \u00B7 \u2191\u2193 history/cursor \u00B7 Ctrl+U clear \u00B7 Ctrl+A/E line home/end" })] }));
};
const MessageBubble = ({ message, config }) => {
    const colors = config.ui.colors;
    switch (message.role) {
        case 'user':
            return (_jsxs(Box, { flexDirection: "column", paddingX: 2, paddingY: 1, children: [_jsx(Box, { children: _jsx(Text, { bold: true, color: colors.user, children: "You" }) }), _jsx(Box, { marginLeft: 2, children: _jsx(Text, { children: message.content }) })] }));
        case 'assistant':
            return (_jsxs(Box, { flexDirection: "column", paddingX: 2, paddingY: 1, children: [_jsxs(Box, { children: [_jsx(Text, { bold: true, color: colors.assistant, children: "Cod3x" }), _jsx(Text, { color: "gray", children: " by " }), _jsx(Text, { bold: true, color: "green", children: "CodexHaven" })] }), _jsx(Box, { marginLeft: 2, children: _jsx(Text, { children: message.content }) })] }));
        case 'system':
            return (_jsx(Box, { paddingX: 2, paddingY: 1, children: _jsx(Text, { color: colors.muted, children: message.content }) }));
        default:
            return (_jsx(Box, { paddingX: 2, paddingY: 1, children: _jsx(Text, { children: message.content }) }));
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