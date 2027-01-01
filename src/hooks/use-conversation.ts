/**
 * ═══════════════════════════════════════════════════════════════
 * Enhanced Conversation Hook - Cod3x Code v4.0
 * Developed by CodexHaven
 * ═══════════════════════════════════════════════════════════════
 */

import { useState, useCallback } from 'react';
import { ChatMessage, Config, Logger, ConversationMemory } from '@codex-types/index';

interface UseConversationOptions {
  config: Config;
  logger: Logger;
  memory: ConversationMemory;
}

export function useConversation({ config, logger, memory }: UseConversationOptions) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const sendMessage = useCallback((content: string, role: ChatMessage['role'] = 'assistant') => {
    const message: ChatMessage = { role, content };
    setMessages((prev) => [...prev, message]);
    memory.addMessage(role, content).catch(() => {});
    logger.debug('Message added', { role, contentLength: content.length });
  }, [logger, memory]);

  /** Append/update a tool entry on an assistant message (OpenCode-style:
   *  tool calls render collapsed beneath the narration that produced them). */
  const appendTurnTool = useCallback((msgIdx: number, entry: { label: string; status: 'ok' | 'error' | 'duplicate' | 'running'; detail?: string }) => {
    setMessages((prev) => {
      if (msgIdx < 0 || msgIdx >= prev.length) return prev;
      const next = [...prev];
      const msg = next[msgIdx];
      if (msg.role !== 'assistant') return prev;
      next[msgIdx] = { ...msg, turnTools: [...(msg.turnTools || []), entry] };
      return next;
    });
  }, []);

  const updateTurnTool = useCallback((msgIdx: number, toolIdx: number, patch: Partial<{ label: string; status: 'ok' | 'error' | 'duplicate' | 'running'; detail?: string }>) => {
    setMessages((prev) => {
      if (msgIdx < 0 || msgIdx >= prev.length) return prev;
      const msg = prev[msgIdx];
      if (msg.role !== 'assistant' || !msg.turnTools || toolIdx < 0 || toolIdx >= msg.turnTools.length) return prev;
      const tools = [...msg.turnTools];
      tools[toolIdx] = { ...tools[toolIdx], ...patch };
      const next = [...prev];
      next[msgIdx] = { ...msg, turnTools: tools };
      return next;
    });
  }, []);

  const toggleTurnTools = useCallback((msgIdx: number) => {
    setMessages((prev) => {
      if (msgIdx < 0 || msgIdx >= prev.length) return prev;
      const next = [...prev];
      next[msgIdx] = { ...next[msgIdx], turnToolsExpanded: !next[msgIdx].turnToolsExpanded };
      return next;
    });
  }, []);

  const clearMessages = useCallback(() => {
    setMessages([]);
    logger.debug('Conversation cleared');
  }, [logger]);

  /** Replace the whole conversation (used when switching session tabs). */
  const loadMessages = useCallback((next: ChatMessage[]) => {
    setMessages(next ? [...next] : []);
    logger.debug('Conversation loaded', { count: next?.length ?? 0 });
  }, [logger]);

  const compact = useCallback(async () => {
    logger.info('Compacting conversation');
    if (messages.length <= 10) return;
    
    const summary = `Previous conversation with ${messages.length} messages covering multiple topics`;
    setMessages([{ role: 'system', content: `[Summary by Cod3x] ${summary}` }]);
    await memory.compact();
  }, [messages, logger, memory]);

  return { messages, sendMessage, appendTurnTool, updateTurnTool, toggleTurnTools, clearMessages, compact, loadMessages };
}

export default useConversation;
