/**
 * ═══════════════════════════════════════════════════════════════
 * Enhanced Conversation Hook - Cod3x Code v4.0
 * Developed by CodexHaven
 * ═══════════════════════════════════════════════════════════════
 */
import { ChatMessage, Config, Logger, ConversationMemory } from '@codex-types/index';
interface UseConversationOptions {
    config: Config;
    logger: Logger;
    memory: ConversationMemory;
}
export declare function useConversation({ config, logger, memory }: UseConversationOptions): {
    messages: ChatMessage[];
    sendMessage: (content: string, role?: ChatMessage["role"]) => void;
    appendTurnTool: (msgIdx: number, entry: {
        label: string;
        status: "ok" | "error" | "duplicate" | "running";
        detail?: string;
    }) => void;
    updateTurnTool: (msgIdx: number, toolIdx: number, patch: Partial<{
        label: string;
        status: "ok" | "error" | "duplicate" | "running";
        detail?: string;
    }>) => void;
    toggleTurnTools: (msgIdx: number) => void;
    clearMessages: () => void;
    compact: () => Promise<void>;
    loadMessages: (next: ChatMessage[]) => void;
};
export default useConversation;
//# sourceMappingURL=use-conversation.d.ts.map