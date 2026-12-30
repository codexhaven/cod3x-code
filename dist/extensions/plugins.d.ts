/**
 * Plugins — local tool packs the lead can call like built-ins.
 *
 * Locations (first wins on tool-name conflict, project overrides user):
 *   <cwd>/.cod3x/plugins/<name>/plugin.json { name, entry?, tools? }
 *   ~/.cod3x/plugins/<name>/plugin.json
 *
 * Entry module (default ./index.js, or "entry" in plugin.json) must
 * export either:
 *   export const tools = [ToolDefinition-like objects]
 *   export function register(registry)  // calls registry.register(def)
 *   export default [ ...tools ]
 * Loaded tool defs are validated (name/description/parameters/handler)
 * and registered into the SAME central ToolRegistry — same sandbox,
 * permission and availability gating as built-ins. A broken plugin
 * fails soft (skipped + logged), never crashes startup.
 */
import type { ToolDefinition, PluginToolInfo } from '@codex-types/index';
export interface LoadedPlugin {
    name: string;
    dir: string;
    tools: PluginToolInfo[];
}
export declare function loadPlugins(cwd: string, registry: {
    register: (t: ToolDefinition) => void;
    get?: (name: string) => unknown;
}, extraPaths?: string[], log?: (msg: string) => void): Promise<LoadedPlugin[]>;
//# sourceMappingURL=plugins.d.ts.map