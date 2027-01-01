import chalk from 'chalk';
import { execFileSync } from 'child_process';
import fs from 'fs/promises';
import fsSync from 'fs';
import { PlatformDetector } from '../platform/detector.js';
export const doctorCommand = {
    name: 'doctor',
    description: 'Run system diagnostics for Cod3x',
    async execute(opts) {
        const quiet = !!opts?.quiet;
        if (!quiet)
            console.log(chalk.cyan('\n  Cod3x Code v4.0 - System Diagnostics by CodexHaven\n'));
        const checks = [];
        // Node.js version
        try {
            const version = process.version;
            const major = parseInt(version.slice(1).split('.')[0]);
            checks.push({ name: 'Node.js', status: major >= 18 ? 'ok' : 'warn', message: version });
        }
        catch (e) {
            checks.push({ name: 'Node.js', status: 'error', message: e.message });
        }
        // Platform detection
        try {
            const detector = PlatformDetector.getInstance();
            const platform = await detector.detect();
            checks.push({ name: 'Platform', status: 'ok', message: `${platform.type} (${platform.shell})` });
        }
        catch (e) {
            checks.push({ name: 'Platform', status: 'warn', message: e.message });
        }
        // Git
        try {
            const git = execFileSync('git', ['--version'], { encoding: 'utf-8' }).trim();
            checks.push({ name: 'Git', status: 'ok', message: git });
        }
        catch {
            checks.push({ name: 'Git', status: 'warn', message: 'Not installed' });
        }
        // OpenCode binary (local provider). Cod3x self-provisions the official
        // release into ~/.cod3x/bin on first use, so "not found" is informational.
        try {
            const v = execFileSync('opencode', ['--version'], { encoding: 'utf-8', timeout: 5000 }).trim();
            checks.push({ name: 'OpenCode', status: 'ok', message: `${v} (opencode-local: --standalone by default, no serve needed; COD3X_OPENCODE_SERVER reuses/spawns one)` });
        }
        catch {
            let managed = '';
            try {
                const { managedBinPath } = await import('../llm/opencode-local-provider.js');
                managed = managedBinPath();
            }
            catch { /* ignore */ }
            const hasManaged = managed && fsSync.existsSync(managed);
            checks.push(hasManaged
                ? { name: 'OpenCode', status: 'ok', message: `provisioned binary at ${managed} (not on PATH — opencode-local uses it automatically)` }
                : { name: 'OpenCode', status: 'warn', message: 'Not on PATH — Cod3x will download the official binary to ~/.cod3x/bin on first opencode-local use (COD3X_OPENCODE_NO_PROVISION=1 disables), or set COD3X_OPENCODE_BIN' });
        }
        // Custom OpenAI-compatible endpoint (the default provider)
        const customBase = process.env.COD3X_CUSTOM_BASE_URL || 'http://localhost:11434/v1';
        try {
            const url = new URL(customBase + '/models');
            const clientMod = await import(url.protocol === 'https:' ? 'https' : 'http');
            const headers = {};
            if (process.env.COD3X_CUSTOM_API_KEY)
                headers.Authorization = `Bearer ${process.env.COD3X_CUSTOM_API_KEY}`;
            const ok = await new Promise((resolve) => {
                const req = clientMod.request({
                    hostname: url.hostname,
                    port: url.port || (url.protocol === 'https:' ? 443 : 80),
                    path: url.pathname,
                    method: 'GET',
                    headers,
                    timeout: 3000,
                }, (res) => resolve(res.statusCode === 200));
                req.on('error', () => resolve(false));
                req.on('timeout', () => { req.destroy(); resolve(false); });
                req.end();
            });
            if (ok) {
                checks.push({ name: 'Custom API', status: 'ok', message: `Reachable at ${customBase}` });
            }
            else {
                checks.push({ name: 'Custom API', status: 'warn', message: `Not reachable at ${customBase} — set COD3X_CUSTOM_BASE_URL/COD3X_CUSTOM_API_KEY` });
            }
        }
        catch {
            checks.push({ name: 'Custom API', status: 'warn', message: `Bad COD3X_CUSTOM_BASE_URL: ${customBase}` });
        }
        // Extensions: skills + plugins + MCP directory presence
        try {
            const { loadSkills } = await import('../extensions/skills.js');
            const skills = await loadSkills(process.cwd(), []);
            checks.push({ name: 'Skills', status: skills.length ? 'ok' : 'warn', message: skills.length ? `${skills.length} loaded (${skills.map((x) => x.name).join(', ')})` : 'none found — add ~/.cod3x/skills/<name>/SKILL.md' });
        }
        catch (e) {
            checks.push({ name: 'Skills', status: 'warn', message: `load failed: ${e.message}` });
        }
        try {
            const { loadPlugins } = await import('../extensions/plugins.js');
            const probe = { register: () => { }, get: () => undefined };
            const plugins = await loadPlugins(process.cwd(), probe, [], () => { });
            const toolCount = plugins.reduce((n, x) => n + x.tools.length, 0);
            checks.push({ name: 'Plugins', status: plugins.length ? 'ok' : 'warn', message: plugins.length ? `${plugins.length} plugin(s), ${toolCount} tool(s)` : 'none found — add ~/.cod3x/plugins/<name>/plugin.json' });
        }
        catch (e) {
            checks.push({ name: 'Plugins', status: 'warn', message: `load failed: ${e.message}` });
        }
        try {
            const { MCPManager } = await import('../mcp/manager.js');
            const cfg = globalThis.__cod3xMcpConfig || undefined;
            void cfg;
            checks.push({ name: 'MCP', status: 'ok', message: 'client ready — servers connect at startup (see /mcp)' });
        }
        catch (e) {
            checks.push({ name: 'MCP', status: 'warn', message: e.message });
        }
        // .cod3xrc
        try {
            await fs.access('.cod3xrc');
            checks.push({ name: 'Config', status: 'ok', message: '.cod3xrc found' });
        }
        catch {
            checks.push({ name: 'Config', status: 'warn', message: 'Run: cod3x init' });
        }
        // Display results
        const plainIcon = (s) => (s === 'ok' ? '✓' : s === 'warn' ? '⚠' : '✗');
        if (!quiet) {
            for (const check of checks) {
                const icon = check.status === 'ok' ? chalk.green('✓') : check.status === 'warn' ? chalk.yellow('⚠') : chalk.red('✗');
                const color = check.status === 'ok' ? chalk.green : check.status === 'warn' ? chalk.yellow : chalk.red;
                console.log(`  ${icon} ${check.name.padEnd(15)} ${color(check.message)}`);
            }
            console.log(chalk.gray(`\n  Cod3x Code v4.0 by CodexHaven - https://github.com/codexhaven/cod3x-code\n`));
        }
        return [
            'Cod3x Code v4.0 - System Diagnostics by CodexHaven',
            ...checks.map((check) => `  ${plainIcon(check.status)} ${check.name.padEnd(15)} ${check.message}`),
            'Cod3x Code v4.0 by CodexHaven - https://github.com/codexhaven/cod3x-code',
        ].join('\n');
    },
};
export default doctorCommand;
//# sourceMappingURL=doctor.js.map