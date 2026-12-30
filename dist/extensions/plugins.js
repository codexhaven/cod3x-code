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
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import os from 'os';
import { pathToFileURL } from 'url';
function pluginSearchDirs(cwd, extraPaths = []) {
    const home = os.homedir();
    const dirs = [
        { dir: path.join(cwd, '.cod3x', 'plugins') },
        { dir: path.join(home, '.cod3x', 'plugins') },
    ];
    for (const raw of extraPaths) {
        dirs.push({ dir: raw.startsWith('~/') ? path.join(home, raw.slice(2)) : path.isAbsolute(raw) ? raw : path.resolve(cwd, raw) });
    }
    return dirs;
}
function validateTool(raw, pluginName) {
    if (!raw || typeof raw !== 'object')
        return null;
    const name = String(raw.name || '').trim();
    if (!name || typeof raw.handler !== 'function')
        return null;
    const params = Array.isArray(raw.parameters)
        ? raw.parameters.filter((p) => p && typeof p.name === 'string').map((p) => ({
            name: String(p.name),
            type: (['string', 'number', 'boolean', 'array', 'object'].includes(p.type) ? p.type : 'string'),
            description: String(p.description || p.name).slice(0, 200),
            required: p.required === true,
            ...(p.default !== undefined ? { default: p.default } : {}),
        }))
        : [];
    return {
        name,
        description: `[plugin:${pluginName}] ${String(raw.description || name).slice(0, 200)}`,
        category: (['filesystem', 'execution', 'search', 'git', 'code', 'analysis', 'network', 'database', 'documentation', 'testing', 'utility', 'browser', 'debug', 'ai', 'project', 'mcp', 'plugin', 'skill'].includes(raw.category) ? raw.category : 'plugin'),
        requiresApproval: raw.requiresApproval === true,
        ...(Array.isArray(raw.requires) ? { requires: raw.requires.map(String) } : {}),
        ...(Array.isArray(raw.platforms) ? { platforms: raw.platforms } : {}),
        parameters: params,
        handler: raw.handler,
    };
}
export async function loadPlugins(cwd, registry, extraPaths = [], log = () => { }) {
    const loaded = [];
    const seenNames = new Set();
    for (const { dir } of pluginSearchDirs(cwd, extraPaths)) {
        let entries = [];
        try {
            entries = await fs.readdir(dir);
        }
        catch {
            continue;
        }
        for (const entry of entries.sort()) {
            const pluginDir = path.join(dir, entry);
            const manifestPath = path.join(pluginDir, 'plugin.json');
            if (!fsSync.existsSync(manifestPath))
                continue;
            try {
                const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf-8'));
                const pluginName = String(manifest.name || entry).trim() || entry;
                const entryFile = path.resolve(pluginDir, String(manifest.entry || 'index.js'));
                if (!fsSync.existsSync(entryFile)) {
                    log(`plugin ${pluginName}: entry not found (${entryFile})`);
                    continue;
                }
                const mod = await import(pathToFileURL(entryFile).href);
                const defs = [];
                if (typeof mod.register === 'function') {
                    const collected = [];
                    const fakeRegistry = {
                        register: (t) => { const v = validateTool(t, pluginName); if (v)
                            collected.push(v); },
                        get: (n) => registry.get?.(n),
                    };
                    await mod.register(fakeRegistry);
                    defs.push(...collected);
                }
                const rawTools = Array.isArray(mod.tools) ? mod.tools : Array.isArray(mod.default) ? mod.default : [];
                for (const raw of rawTools) {
                    const v = validateTool(raw, pluginName);
                    if (v)
                        defs.push(v);
                }
                const registered = [];
                for (const def of defs) {
                    if (seenNames.has(def.name) || registry.get?.(def.name))
                        continue; // built-ins win
                    registry.register(def);
                    seenNames.add(def.name);
                    registered.push({ name: def.name, description: def.description, plugin: pluginName });
                }
                loaded.push({ name: pluginName, dir: pluginDir, tools: registered });
                log(`plugin ${pluginName}: loaded ${registered.length} tool(s)${registered.length ? ` (${registered.map((t) => t.name).join(', ')})` : ''}`);
            }
            catch (e) {
                log(`plugin ${entry} failed to load: ${String(e?.message || e).slice(0, 200)}`);
            }
        }
    }
    return loaded;
}
//# sourceMappingURL=plugins.js.map