/**
 * ═══════════════════════════════════════════════════════════════
 * OpenCode Local Provider - Cod3x Code v4.0
 * Developed by CodexHaven
 *
 * Uses a locally installed OpenCode CLI (`opencode run`) as the LLM
 * backend — no proxy server and no API key needed, including
 * OpenCode's free-tier models (e.g. opencode/muse-ember-1.1-free)
 * which are restricted to the OpenCode client.
 *
 * Notes/limitations:
 * - The prompt is passed as a CLI argument, so very large contexts
 *   may hit OS ARG_MAX limits.
 * - `opencode run` is itself an agent: it may use its own tools while
 *   answering. This provider returns its text output, which makes it
 *   best suited to chat/Q&A style prompts from Cod3x.
 * - Binary override: COD3X_OPENCODE_BIN; default model override:
 *   COD3X_OPENCODE_MODEL.
 * - Server handling: each run passes `--standalone`, which starts a
 *   private throwaway `opencode serve` for that invocation — no server
 *   needs to be running beforehand. Set COD3X_OPENCODE_SERVER=http://…
 *   to reuse an already-running server instead (faster: warm model +
 *   shared session). `ensureServer()` can also spawn a long-lived
 *   `opencode serve` on demand for COD3X_OPENCODE_SERVER=spawn.
 * ═══════════════════════════════════════════════════════════════
 */
import { LLMProvider, ChatMessage, LLMOptions, Logger } from '@codex-types/index';
/** Extract trimmed assistant text parts from `opencode run --format json` stdout. */
export declare function extractTextParts(stdout: string): string[];
export declare class OpencodeLocalProvider implements LLMProvider {
    id: "opencode-local";
    name: string;
    models: string[];
    private bin;
    private logger;
    private currentChild;
    private serverChild;
    private serverUrl;
    private serverReady;
    constructor(bin?: string, logger?: Logger);
    /**
     * Server URL to attach runs to, if any:
     * - COD3X_OPENCODE_SERVER=http://host:port → reuse that server.
     * - COD3X_OPENCODE_SERVER=spawn → managed `opencode serve` (ensureServer).
     * - unset → null: each run uses --standalone (private throwaway server).
     */
    private configuredServer;
    /** Ensure a managed `opencode serve` is up (only for =spawn mode). */
    ensureServer(): Promise<boolean>;
    private probeServer;
    /** Stop a serve process this provider spawned. Never touches user servers. */
    shutdown(): void;
    /** Map a requested model name to a full `opencode/<model>` id. */
    modelFor(model?: string): string;
    isAvailable(): Promise<boolean>;
    private flatten;
    chat(messages: ChatMessage[], options?: LLMOptions): Promise<string>;
    stream(messages: ChatMessage[], onToken: (token: string) => void, options?: LLMOptions): Promise<string>;
    cancel(): void;
    countTokens(text: string): number;
}
export default OpencodeLocalProvider;
//# sourceMappingURL=opencode-local-provider.d.ts.map