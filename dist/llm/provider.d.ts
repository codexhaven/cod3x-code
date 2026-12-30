/**
 * ═══════════════════════════════════════════════════════════════
 * Unified LLM Provider Factory - Cod3x Code v4.0
 * Developed by CodexHaven
 *
 * Provides unified access to all LLM providers with automatic
 * fallback chain. Supports custom OpenAI-compatible endpoints
 * (the default), Anthropic, OpenAI, OpenRouter, and the local
 * OpenCode binary.
 * ═══════════════════════════════════════════════════════════════
 */
import { LLMProvider, LLMProviderType, ChatMessage, LLMOptions, Logger, Config } from '@codex-types/index';
export declare class LLMProviderFactory {
    private providers;
    private logger;
    private config;
    private fallbackChain;
    constructor(config: Config, logger: Logger);
    /**
     * Initialize all available providers
     */
    private initializeProviders;
    /**
     * Get the primary provider
     */
    getPrimary(): LLMProvider;
    /**
     * Quick reachability probe of the primary provider's endpoint, run once
     * per user turn before any model/tool call. Any HTTP response (even 401)
     * counts as reachable; only network-level failure (DNS, refused, reset,
     * timeout) counts as offline. Local/binary providers (opencode-local)
     * have no baseURL and always pass.
     */
    probeReachable(): Promise<{
        reachable: boolean;
        detail: string;
    }>;
    /**
     * Get a specific provider by type
     */
    get(type: LLMProviderType): LLMProvider | undefined;
    /**
     * Get all available providers
     */
    getAll(): LLMProvider[];
    /**
     * Check which providers are available
     */
    checkAvailability(): Promise<{
        type: LLMProviderType;
        available: boolean;
    }[]>;
    /** Resolve the model for one provider attempt. Empty model (primary
     *  only) auto-picks the provider's first known model and persists it.
     *  Fallback attempts never inherit a stale model name from another
     *  provider — they use their own first known model instead. */
    private optsFor;
    /**
     * Send a chat message with automatic fallback
     */
    chat(messages: ChatMessage[], options?: LLMOptions): Promise<string>;
    /**
     * Stream a response with automatic fallback
     */
    stream(messages: ChatMessage[], onToken: (token: string) => void, options?: LLMOptions): Promise<string>;
    /** Switch the primary provider (rebuilds the fallback order). */
    setPrimary(type: LLMProviderType): void;
    /** Register a user-added OpenAI-compatible provider at runtime. */
    registerCustom(name: string, baseURL: string, apiKey?: string, model?: string): void;
    /** Cancel any in-flight provider work (e.g. local subprocesses). */
    cancelAll(): void;
    /**
     * Count tokens using the primary provider
     */
    countTokens(text: string): number;
    /**
     * Create a system prompt for Cod3x
     */
    static createSystemPrompt(context?: {
        platform?: string;
        tools?: string[];
        agents?: string[];
    }): string;
}
export default LLMProviderFactory;
//# sourceMappingURL=provider.d.ts.map