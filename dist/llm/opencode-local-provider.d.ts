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
 * - Self-provisioning: if no `opencode` is on PATH, Cod3x installs the
 *   official binary on first use — the user never has to install OpenCode
 *   separately. On Termux/Android that is `pkg install -y opencode`
 *   (the GitHub linux binary is glibc and won't run on Android); elsewhere
 *   the GitHub release (anomalyco/opencode, SHA256SUMS-verified) lands in
 *   ~/.cod3x/bin. COD3X_OPENCODE_NO_PROVISION=1 opts out.
 * - Server handling: each run passes `--standalone`, which starts a
 *   private throwaway `opencode serve` for that invocation — no server
 *   needs to be running beforehand. Set COD3X_OPENCODE_SERVER=http://…
 *   to reuse an already-running server instead (faster: warm model +
 *   shared session). `ensureServer()` can also spawn a long-lived
 *   `opencode serve` on demand for COD3X_OPENCODE_SERVER=spawn.
 * ═══════════════════════════════════════════════════════════════
 */
import { LLMProvider, ChatMessage, LLMOptions, Logger } from '@codex-types/index';
/** Map this platform/arch to a release asset filename, or null if unsupported. */
export declare function releaseAssetFor(platform?: string, arch?: string): string | null;
/** Managed binary location: ~/.cod3x/bin/opencode (portable data/ handled by caller via COD3X_OPENCODE_BIN). */
export declare function managedBinPath(): string;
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
    private binExplicit;
    private provisionPromise;
    constructor(bin?: string, logger?: Logger);
    private binWorks;
    /**
     * Resolve a runnable opencode binary:
     * 1. explicit COD3X_OPENCODE_BIN / constructor arg (as-is, never overwritten)
     * 2. managed ~/.cod3x/bin/opencode if it works
     * 3. `opencode` on PATH if it works
     * 4. download the official release (SHA256SUMS-verified) into ~/.cod3x/bin
     * Returns the path, or throws with install guidance.
     */
    ensureBinary(): Promise<string>;
    /**
     * Termux route: the upstream linux tarball is a glibc binary and cannot
     * run on Android, so on Termux/Android provisioning means the distro
     * package (`pkg install -y opencode`), which puts a working binary on
     * PATH. Returns the resolved path, or null to fall through to download.
     */
    private provisionTermux;
    /** Install the official binary: Termux package first, else verified download. */
    private provision;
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