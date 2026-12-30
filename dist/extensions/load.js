/**
 * Extension boot — one place that loads MCP servers, skills, and
 * plugins into the central tool registry at startup. Used by the TUI,
 * resume, and the API server so behaviour is identical everywhere.
 * Every loader fails soft: a broken extension is logged and skipped,
 * never fatal to startup.
 */
import { loadSkills, skillsCatalog, skillsToContextMap } from './skills.js';
import { loadPlugins } from './plugins.js';
export async function bootExtensions(args) {
    const { cwd, extensions, mcpEnabled, mcpManager, toolRegistry, log } = args;
    const extraPaths = extensions?.paths || [];
    // Skills (instruction packs; catalog goes in the system prompt,
    // bodies load on demand via use_skill).
    let skills = [];
    if (extensions?.skills !== false) {
        try {
            skills = await loadSkills(cwd, extraPaths);
            if (skills.length)
                log(`extensions: loaded ${skills.length} skill(s): ${skills.map((s) => s.name).join(', ')}`);
        }
        catch (e) {
            log(`extensions: skills failed to load: ${String(e?.message || e).slice(0, 160)}`);
        }
    }
    // Plugins (local tool packs registered like built-ins).
    let plugins = [];
    if (extensions?.plugins !== false) {
        try {
            plugins = await loadPlugins(cwd, toolRegistry, extraPaths, log);
        }
        catch (e) {
            log(`extensions: plugins failed to load: ${String(e?.message || e).slice(0, 160)}`);
        }
    }
    // MCP servers (real stdio/HTTP clients; tools register as
    // mcp__<server>__<tool> in the same central registry).
    if (mcpEnabled) {
        try {
            await mcpManager.connectAll(toolRegistry);
        }
        catch (e) {
            log(`extensions: MCP connect failed: ${String(e?.message || e).slice(0, 160)}`);
        }
    }
    return { skills, skillsMap: skillsToContextMap(skills), skillsDoc: skillsCatalog(skills), plugins };
}
//# sourceMappingURL=load.js.map