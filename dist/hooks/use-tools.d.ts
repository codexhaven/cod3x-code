/**
 * ═══════════════════════════════════════════════════════════════
 * Enhanced Tools Hook - Cod3x Code v4.0
 * Developed by CodexHaven
 * ═══════════════════════════════════════════════════════════════
 */
import { ToolRegistry, PermissionManager, Logger, Config, ToolResult, LLMProviderFactory, PlatformInfo } from '@codex-types/index';
interface UseToolsOptions {
    toolRegistry: ToolRegistry;
    permissions: PermissionManager;
    logger: Logger;
    config: Config;
    llmFactory: LLMProviderFactory;
    platform: PlatformInfo;
    /** Interactive question prompt (ask_user tool). Optional: absent in non-interactive runs. */
    askUser?: (question: string, options: string[]) => Promise<string | null>;
    /** Loaded skills map (name -> {description, body, path}) for use_skill. */
    skills?: Record<string, {
        description: string;
        body: string;
        path: string;
    }>;
}
export declare function useTools({ toolRegistry, permissions, logger, config, llmFactory, platform, askUser, skills }: UseToolsOptions): {
    executeTool: (name: string, params: Record<string, unknown>) => Promise<ToolResult>;
    executingTools: string[];
};
export default useTools;
//# sourceMappingURL=use-tools.d.ts.map