/**
 * ═══════════════════════════════════════════════════════════════
 * Enhanced Streaming Hook - Cod3x Code v4.0
 * Developed by CodexHaven
 *
 * Unified streaming via LLMProviderFactory with fallback
 * ═══════════════════════════════════════════════════════════════
 */
import { Config, Logger, LLMProviderFactory, ChatMessage } from '@codex-types/index';
interface UseStreamingOptions {
    config: Config;
    logger: Logger;
    llmFactory: LLMProviderFactory;
    /** Tool schemas (name, description, parameter names) for the system prompt. */
    toolsDoc?: string;
    /** Real cwd/home/platform facts so the model stops guessing paths. */
    envDoc?: string;
    /** Skills catalog (name + description lines); bodies load via use_skill. */
    skillsDoc?: string;
}
export declare function useStreaming({ config, logger, llmFactory, toolsDoc, envDoc, skillsDoc }: UseStreamingOptions): {
    streamResponse: (prompt: string, history?: ChatMessage[], onToken?: (textSoFar: string) => void) => Promise<string>;
    isStreaming: boolean;
};
export default useStreaming;
//# sourceMappingURL=use-streaming.d.ts.map