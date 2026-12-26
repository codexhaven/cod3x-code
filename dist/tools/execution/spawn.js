/**
 * ═══════════════════════════════════════════════════════════════
 * Spawn Tool - Cod3x Code v4.0 by CodexHaven
 * ═══════════════════════════════════════════════════════════════
 */
import { spawn } from 'child_process';
import fs from 'fs';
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
        let cwd = params.cwd || context.cwd;
        if (!fs.existsSync(cwd))
            cwd = context.cwd;
        let timeout = params.timeout ?? 120000;
        if (timeout > 0 && timeout < 1000)
            timeout *= 1000;
        timeout = Math.max(timeout, 5000);
        const env = params.env;
        for (const blocked of context.config.permissions.blockedCommands) {
            if (command.includes(blocked)) {
                return { success: false, output: '', error: `Blocked: ${blocked}` };
            }
        }
        // Models often put the full command line in `command` AND repeat the
        // tail in `args`. With shell:true Node just concatenates them
        // (duplicating args). Normalise: a multi-word command runs as one
        // shell line (args appended only if not already present); a bare
        // command with args runs directly (no shell) so errors name it.
        const trimmed = command.trim();
        const isMultiWord = /\s/.test(trimmed);
        let spawnCmd;
        let spawnArgs;
        let shell;
        if (isMultiWord) {
            const extra = args.filter((a) => !trimmed.includes(a));
            spawnCmd = extra.length ? `${trimmed} ${extra.join(' ')}` : trimmed;
            spawnArgs = [];
            shell = resolveShell();
        }
        else if (args.length) {
            spawnCmd = trimmed;
            spawnArgs = args;
            shell = false;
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