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
import { ChatMessage, Config, DebugTrail } from '@codex-types/index';
import { filterCommands } from './slash-commands';

interface ChatInterfaceProps {
  messages: ChatMessage[];
  onSendMessage: (content: string) => Promise<void>;
  onSlashCommand: (command: string, args: string[]) => Promise<void>;
  isThinking: boolean;
  isStreaming: boolean;
  config: Config;
  trail?: DebugTrail;
  pickerActive?: boolean;
}

type Row = { text: string; start: number };

export const ChatInterface: React.FC<ChatInterfaceProps> = ({
  messages,
  onSendMessage,
  onSlashCommand,
  isThinking,
  isStreaming,
  config,
  trail,
  pickerActive,
}) => {
  const [input, setInput] = useState('');
  const [cursor, setCursor] = useState(0);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [paletteIndex, setPaletteIndex] = useState(0);
  const { stdout } = useStdout();
  const termWidth = stdout?.columns ?? 80;
  const innerWidth = Math.max(10, termWidth - 6);
  const suggestions = filterCommands(input);
  const paletteOpen = suggestions.length > 0 && !pickerActive;

  // ----- wrapped-row layout for the multi-line input -----
  const rows: Row[] = [];
  {
    let offset = 0;
    for (const logical of input.split('\n')) {
      if (logical.length === 0) {
        rows.push({ text: '', start: offset });
      } else {
        for (let i = 0; i < logical.length; i += innerWidth) {
          rows.push({ text: logical.slice(i, i + innerWidth), start: offset + i });
        }
      }
      offset += logical.length + 1;
    }
    if (rows.length === 0) rows.push({ text: '', start: 0 });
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

  const setInputCursor = useCallback((v: string, pos: number) => {
    setInput(v);
    setCursor(Math.max(0, Math.min(pos, v.length)));
    setPaletteIndex(0);
  }, []);

  const insertText = useCallback((t: string) => {
    const clean = t.replace(/\r/g, '');
    if (!clean) return;
    setInputCursor(input.slice(0, cursor) + clean + input.slice(cursor), cursor + clean.length);
  }, [input, cursor, setInputCursor]);

  const lineStart = () => (cursor === 0 ? 0 : input.lastIndexOf('\n', cursor - 1) + 1);
  const lineEnd = () => {
    const i = input.indexOf('\n', cursor);
    return i === -1 ? input.length : i;
  };

  const moveVertical = (dir: 1 | -1): boolean => {
    const target = rows[cursorRowIdx + dir];
    if (!target) return false;
    setCursor(target.start + Math.min(cursorCol, target.text.length));
    return true;
  };

  const submitInput = useCallback(async (override?: string) => {
    const value = override ?? input;
    if (!value.trim()) return;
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
    } else {
      await onSendMessage(value);
    }
  }, [input, onSendMessage, onSlashCommand]);

  useInput((raw, key) => {
    if (pickerActive) return;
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
        if (c) setInputCursor('/' + c.name + (c.args ? ' ' : ''), ('/' + c.name + (c.args ? ' ' : '')).length);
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
          } else {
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
      } else {
        void submitInput();
      }
      return;
    }
    if (key.backspace) {
      if (cursor > 0) setInputCursor(input.slice(0, cursor - 1) + input.slice(cursor), cursor - 1);
      return;
    }
    if (key.delete) {
      if (cursor < input.length) setInputCursor(input.slice(0, cursor) + input.slice(cursor + 1), cursor);
      return;
    }
    if (key.leftArrow) {
      if (key.meta) {
        const before = input.slice(0, cursor).replace(/\s+$/, '');
        const idx = Math.max(before.lastIndexOf(' '), before.lastIndexOf('\n'));
        setCursor(idx + 1);
      } else {
        setCursor(Math.max(0, cursor - 1));
      }
      return;
    }
    if (key.rightArrow) {
      if (key.meta) {
        const m = input.slice(cursor).match(/^\s*\S+\s*/);
        setCursor(m ? cursor + m[0].length : input.length);
      } else {
        setCursor(Math.min(input.length, cursor + 1));
      }
      return;
    }
    if ((key as any).home || (key.ctrl && raw === 'a')) {
      setCursor(lineStart());
      return;
    }
    if ((key as any).end || (key.ctrl && raw === 'e')) {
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
      if (moveVertical(-1)) return;
      if (history.length > 0) {
        const newIndex = historyIndex === -1 ? history.length - 1 : Math.max(0, historyIndex - 1);
        setHistoryIndex(newIndex);
        setInputCursor(history[newIndex], history[newIndex].length);
      }
      return;
    }
    if (key.downArrow) {
      if (moveVertical(1)) return;
      if (historyIndex !== -1) {
        const newIndex = historyIndex + 1;
        if (newIndex >= history.length) {
          setHistoryIndex(-1);
          setInputCursor('', 0);
        } else {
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

  return (
    <Box flexDirection="column" flexGrow={1}>
      {/* Messages Area */}
      <Box flexDirection="column" flexGrow={1}>
        {messages.length > 12 && (
          <Text dimColor>… {messages.length - 12} earlier messages hidden in TUI (full session kept in memory)</Text>
        )}
        {messages.slice(-12).map((msg, idx) => (
          <MessageBubble key={idx} message={msg} config={config} />
        ))}
        {isThinking && (
          <Box paddingX={2} paddingY={1}>
            <Text color="yellow">
              <Spinner /> Thinking...
            </Text>
          </Box>
        )}
        {isStreaming && (
          <Box paddingX={2} paddingY={1}>
            <Text color="cyan">Streaming...</Text>
          </Box>
        )}
        
        {/* Trail Panel */}
        {trail && trail.steps.length > 0 && (
          <Box flexDirection="column" borderStyle="single" borderColor="gray" paddingX={1} marginY={1}>
            <Text bold color="magenta">Debug Trail ({trail.status})</Text>
            {trail.steps.slice(-5).map((step, i) => (
              <Text key={i} color={step.success ? 'green' : 'red'} dimColor={i < trail.steps.length - 3}>
                {step.type}: {step.description.slice(0, 60)}
              </Text>
            ))}
          </Box>
        )}
      </Box>

      {/* Slash-command palette */}
      {paletteOpen && (
        <Box flexDirection="column" borderStyle="single" borderColor="gray" paddingX={1} marginBottom={1}>
          {suggestions.slice(0, 8).map((c, i) => (
            <Text key={c.name} color={i === paletteIndex ? 'green' : 'gray'}>
              {i === paletteIndex ? '❯ ' : '  '}/{c.name}{c.args ? ` ${c.args}` : ''} — {c.description}
            </Text>
          ))}
          <Text dimColor>↑↓ choose · Tab complete · Enter run</Text>
        </Box>
      )}

      {/* Multi-line Input (expands with wrapped text, up to 6 visible rows) */}
      <Box borderStyle="single" borderColor="cyan" paddingX={1} flexDirection="column">
        {input === '' ? (
          <Text>
            <Text color="cyan">{isThinking ? '...' : '>'} </Text>
            <Text inverse> </Text>
            <Text dimColor>Ask Cod3x anything... (/help for commands)</Text>
          </Text>
        ) : (
          visibleRows.map((row, vi) => {
            const globalIdx = winStart + vi;
            const isCursorRow = globalIdx === cursorRowIdx;
            const before = isCursorRow ? row.text.slice(0, cursorCol) : row.text;
            const cursorChar = isCursorRow ? (row.text[cursorCol] ?? ' ') : '';
            const after = isCursorRow ? row.text.slice(cursorCol + 1) : '';
            return (
              <Text key={globalIdx}>
                <Text color="cyan">{globalIdx === 0 ? '>' : ' '} </Text>
                {before}
                {isCursorRow && <Text inverse>{cursorChar}</Text>}
                {after}
              </Text>
            );
          })
        )}
      </Box>
      <Text dimColor>Enter send · Ctrl+J new line · ↑↓ history/cursor · Ctrl+U clear · Ctrl+A/E line home/end</Text>
    </Box>
  );
};

const MessageBubble: React.FC<{ message: ChatMessage; config: Config }> = ({ message, config }) => {
  const colors = config.ui.colors;

  switch (message.role) {
    case 'user':
      return (
        <Box flexDirection="column" paddingX={2} paddingY={1}>
          <Box>
            <Text bold color={colors.user}>You</Text>
          </Box>
          <Box marginLeft={2}>
            <Text>{message.content}</Text>
          </Box>
        </Box>
      );
    case 'assistant':
      return (
        <Box flexDirection="column" paddingX={2} paddingY={1}>
          <Box>
            <Text bold color={colors.assistant}>Cod3x</Text>
            <Text color="gray"> by </Text>
            <Text bold color="green">CodexHaven</Text>
          </Box>
          <Box marginLeft={2}>
            <Text>{message.content}</Text>
          </Box>
        </Box>
      );
    case 'system':
      return (
        <Box paddingX={2} paddingY={1}>
          <Text color={colors.muted}>{message.content}</Text>
        </Box>
      );
    default:
      return (
        <Box paddingX={2} paddingY={1}>
          <Text>{message.content}</Text>
        </Box>
      );
  }
};

const Spinner: React.FC = () => {
  const [frame, setFrame] = React.useState(0);
  const frames = ['\u28B2', '\u28B6', '\u28B7', '\u28BF', '\u28FB', '\u28F9', '\u28E9', '\u28CB'];

  React.useEffect(() => {
    const interval = setInterval(() => setFrame((prev) => (prev + 1) % frames.length), 80);
    return () => clearInterval(interval);
  }, []);

  return <Text>{frames[frame]}</Text>;
};

export default ChatInterface;
