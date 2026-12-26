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
     * Apply platform-specific defaults
     */
    private applyPlatformDefaults;
    /**
     * Apply environment variable overrides
     */
    private applyEnvironmentOverrides;
    /** Map removed opencode-proxy settings from old config files onto custom. */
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