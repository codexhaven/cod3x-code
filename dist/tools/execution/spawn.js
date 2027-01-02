/**
 * ═══════════════════════════════════════════════════════════════
 * Spawn Tool - Cod3x Code v4.0 by CodexHaven
 * ═══════════════════════════════════════════════════════════════
 */
import { spawn } from 'child_process';
import fs from 'fs';
import { requireAllowedCwd } from '../filesystem/path-guard.js';
/** First existing shell from the usual locations (Termux/Android differs). */
function resolveShell() {
    const prefix = process.env.PREFIX || '/data/data/com.termux/files/usr';
    const candidates = [process.env.SHELL, `${prefix}/bin/bash`, `${prefix}/bin/sh`, '/system/bin/sh', '/bin/sh'];
    for (const c of candidates) {
        if (c && fs.existsSync(c))
            return c;
    }
    return 'sh';
}
export const definition = {
    name: 'spawn',
    description: 'Spawn processes with streaming output and fine-grained control.',
    category: 'execution',
    requiresApproval: true,
    parameters: [
        { name: 'command', type: 'string', description: 'Command to spawn', required: true },
        { name: 'args', type: 'array', description: 'Command arguments', required: false },
        { name: 'cwd', type: 'string', description: 'Working directory', required: false },
        { name: 'timeout', type: 'number', description: 'Timeout in ms', required: false, default: 60000 },
        { name: 'env', type: 'object', description: 'Environment variables', required: false },
    ],
    handler: async (params, context) => {
        const command = params.command;
        const args = params.args || [];
        // Missing cwd (e.g. the dir the model is about to create/clone into)
        // surfaces as a cryptic `spawn <shell> ENOENT`; fall back to the
        // workspace cwd instead of failing the call.
        let cwd;
        try {
            cwd = requireAllowedCwd(context, params.cwd);
        }
        catch (e) {
            return { success: false, output: '', error: e.message };
        }
        if (!fs.existsSync(cwd))
            cwd = context.cwd;
        let timeout = params.timeout ?? 120000;
        if (timeout > 0 && timeout < 1000)
            timeout *= 1000;
        timeout = Math.max(timeout, 5000);
        const env = params.env;
        const trimmed = String(command || '').trim();
        if (!trimmed)
            return { success: false, output: '', error: 'spawn requires a command' };
        const argv = args.map(String);
        const inspectText = [trimmed, ...argv].join(' ');
        for (const blocked of context.config.permissions.blockedCommands) {
            if (blocked && inspectText.toLowerCase().includes(String(blocked).toLowerCase())) {
                return { success: false, output: '', error: `Blocked: ${blocked}` };
            }
        }
        for (const pattern of context.config.permissions.autoDenyPatterns || []) {
            try {
                if (new RegExp(pattern, 'i').test(inspectText))
                    return { success: false, output: '', error: `Auto-denied by pattern: ${pattern}` };
            }
            catch { /* invalid regex, skip */ }
        }
        // Never concatenate args into a shell string: that is exactly how an
        // arg like `x; rm -rf /` escapes into command execution and slips
        // past a command-only blocklist. A bare executable + args always runs
        // argv-style (shell:false). Only a single compound command with NO
        // args (pipes/redirects/and-or) uses the shell, and only after the
        // blocklist checks above have seen the whole line.
        const isBareExecutable = !/[\s"';&|<>$`\\]/.test(trimmed);
        let spawnCmd;
        let spawnArgs;
        let shell;
        if (isBareExecutable) {
            spawnCmd = trimmed;
            spawnArgs = argv;
            shell = false;
        }
        else if (argv.length) {
            return { success: false, output: '', error: 'spawn: pass either a bare executable with args[], or one compound shell command with no args[] — args are never appended to a shell line.' };
        }
        else {
            spawnCmd = trimmed;
            spawnArgs = [];
            shell = resolveShell();
        }
        return new Promise((resolve) => {
            const proc = spawn(spawnCmd, spawnArgs, {
                cwd,
                env: env ? { ...process.env, ...env } : process.env,
                shell,
            });
            let stdout = '';
            let stderr = '';
            const timer = setTimeout(() => {
                proc.kill('SIGTERM');
                resolve({ success: false, output: stdout, error: `Timeout after ${timeout}ms`, exitCode: -1 });
            }, timeout);
            proc.stdout?.on('data', (data) => { stdout += data.toString(); });
            proc.stderr?.on('data', (data) => { stderr += data.toString(); });
            proc.on('close', (code) => {
                clearTimeout(timer);
                const output = stdout || stderr || '(no output)';
                resolve({
                    success: code === 0,
                    output: output.slice(0, context.config.limits.maxOutputSize),
                    error: code !== 0 ? stderr.slice(0, 2000) : undefined,
                    exitCode: code || 0,
                });
            });
            proc.on('error', (err) => {
                clearTimeout(timer);
                resolve({ success: false, output: stdout, error: err.message });
            });
        });
    },
};
export default definition;
//# sourceMappingURL=spawn.js.map