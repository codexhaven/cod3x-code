/**
 * Extension boot — one place that loads MCP servers, skills, and
 * plugins into the central tool registry at startup. Used by the TUI,
 * resume, and the API server so behaviour is identical everywhere.
 * Every loader fails soft: a broken extension is logged and skipped,
 * never fatal to startup.
 */
import { type LoadedPlugin } from './plugins';
import type { SkillInfo, ToolDefinition } from '@codex-types/index';
export interface ExtensionBootResult {
    skills: SkillInfo[];
    skillsMap: Record<string, {
        description: string;
        body: string;
        path: string;
    }>;
    skillsDoc: string;
    plugins: LoadedPlugin[];
}
export declare function bootExtensions(args: {
    cwd: string;
    extensions?: {
        skills?: boolean;
        plugins?: boolean;
        paths?: string[];
    };
    mcpEnabled: boolean;
    mcpManager: {
        connectAll(registry?: {
            register: (t: ToolDefinition) => void;
        }): Promise<void>;
    };
    toolRegistry: {
        register: (t: ToolDefinition) => void;
        get?: (name: string) => unknown;
    };
    log: (msg: string) => void;
}): Promise<ExtensionBootResult>;
//# sourceMappingURL=load.d.ts.map