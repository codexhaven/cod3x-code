/**
 * ═══════════════════════════════════════════════════════════════
 * Enhanced Configuration Loader - Cod3x Code v4.0
 * Developed by CodexHaven
 *
 * Three-level config with platform auto-detection and portable mode
 * Global -> Local -> Project hierarchy with environment overrides
 * Portable mode: all data stays in ./data/ relative to executable
 * ═══════════════════════════════════════════════════════════════
 */
import { Config } from '@codex-types/index';
export declare class ConfigLoader {
    private config;
    private loadedPaths;
    private platformDetector;
    private configHome;
    private dataHome;
    private portableRoot;
    private localAiSelection;
    private localSandbox;
    constructor();
    /**
     * Detect portable mode by checking for data/ directory sibling to executable
     */
    private getPortableRoot;
    /**
     * Check if running in portable mode
     */
    isPortable(): boolean;
    /**
     * Load configuration from all levels with platform detection
     */
    load(cwd?: string): Promise<Config>;
    /**
     * Load configuration from a single file
     */
    private loadLevel;
    /** Apply the Level-2 persisted provider/model captured during load. */
    private applyPersistedSelection;
    /**
     * Persist the TUI's selected provider+model to the machine-local config
     * (Level 2: ~/.cod3x/config.local.json, or data/config.local.json in
     * portable mode) so the selection survives restarts until changed.
     * Other keys already in that file are preserved.
     */
    saveAiSelection(provider: string, model: string): Promise<void>;
    /**
     * Persisted sandbox from Level-2 config.local.json, if enabled.
     * Accepts the canonical {enabled, root} written by saveSandbox and
     * the {enabled, path} shape models have been known to hand-write;
     * relative roots resolve against Home.
     */
    persistedSandbox(): {
        enabled: true;
        root: string;
    } | null;
    /** Level-2 local config file path (portable-aware). */
    localConfigFilePath(): string;
    /** Persist MCP servers to Level-2 local config, preserving other keys. */
    saveMcpServers(servers: any[]): Promise<void>;
    /**
     * Persisted "allow always" tool approvals from Level-2 config.local.json
     * ({permissions:{alwaysAllowTools:[...]}}). Merged into
     * config.permissions.alwaysAllowTools on load (union with other levels).
     */
    persistedAlwaysAllowTools(): string[];
    /** Persist "allow always" tool approvals to Level-2 local config. */
    saveAlwaysAllowTools(tools: string[]): Promise<void>;
    /** Persist sandbox on/off + root to Level-2 local config (best-effort). */
    saveSandbox(enabled: boolean, root: string): Promise<void>;
    /**
     * Apply platform-specific defaults
     */
    private applyPlatformDefaults;
    /**
     * Apply environment variable overrides
     */
    private applyEnvironmentOverrides;
    /** Map removed opencode-proxy settings from old config files onto the free local lane. */
    private normalizeLegacyConfig;
    /**
     * Deep merge partial config into current config
     */
    private mergeConfig;
    /**
     * Save current configuration
     * - In portable mode: saves to data/config/
     * - In standard mode: saves to cwd
     */
    save(cwd?: string): Promise<void>;
    /**
     * Get the current configuration
     */
    get(): Config;
    /**
     * Get list of loaded config paths
     */
    getLoadedPaths(): string[];
    /**
     * Initialize default configuration
     * - In portable mode: creates data/config/, data/memory/, data/logs/, data/tmp/
     * - In standard mode: creates .cod3x/ directory in cwd
     */
    init(cwd?: string): Promise<void>;
    private deepMerge;
    private deepClone;
}
export default ConfigLoader;
//# sourceMappingURL=loader.d.ts.map