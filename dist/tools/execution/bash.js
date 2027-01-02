/**
 * ═══════════════════════════════════════════════════════════════
 * Cross-Platform Bash Tool - Cod3x Code v4.0 by CodexHaven
 *
 * Executes shell commands with platform awareness:
 * - Linux/macOS: bash/sh
 * - Windows: cmd.exe / PowerShell
 * - Termux: bash with PATH fixes
 * ═══════════════════════════════════════════════════════════════
 */
import { exec, spawn } from 'child_process';
import { tmpdir } from 'os';
import { promisify } from 'util';
import fs from 'fs';
import { requireAllowedCwd } from '../filesystem/path-guard.js';
const execAsync = promisify(exec);
export const definition = {
    name: 'bash',
    description: 'Run shell commands (background:true runs long jobs detached, output to a log file). Timeout + security controls; adapts to bash/cmd/Termux.',
    category: 'execution',
    requiresApproval: true,
    parameters: [
        { name: 'command', type: 'string', description: 'Shell command to execute', required: true },
        { name: 'cwd', type: 'string', description: 'Working directory', required: false },
        { name: 'timeout', type: 'number', description: 'Timeout in milliseconds (values under 1000 are treated as seconds)', required: false, default: 120000 },
        { name: 'env', type: 'object', description: 'Environment variables', required: false },
        { name: 'background', type: 'boolean', description: 'Run detached in background (long jobs: installs, builds, unzips); returns pid + log file path immediately', required: false, default: false },
    ],
    handler: async (params, context) => {
        let command = params.command;
        let cwd;
        try {
            cwd = requireAllowedCwd(context, params.cwd);
        }
        catch (e) {
            return { success: false, output: '', error: e.message };
        }
        // A missing cwd makes exec fail with an opaque ENOENT; fall back to
        // the workspace instead of failing the call.
        if (!fs.existsSync(cwd))
            cwd = context.cwd;
        // Models routinely pass timeout in seconds (e.g. 60). Values <1000
        // are interpreted as seconds; floor at 5s so instant-kill accidents
        // (60ms for `pkg install`) can't happen.
        let timeout = params.timeout ?? 120000;
        if (timeout > 0 && timeout < 1000)
            timeout *= 1000;
        timeout = Math.max(timeout, 5000);
        const env = params.env;
        // Platform-specific command adaptation
        const platform = context.platform;
        if (platform.isWindows) {
            // Convert common Unix commands to Windows equivalents
            const unixToWin = {
                'ls ': 'dir /B ',
                'ls -': 'dir ',
                'cat ': 'type ',
                'cp ': 'copy ',
                'cp -r': 'xcopy /E /I',
                'mv ': 'move ',
                'rm ': 'del ',
                'rm -rf': 'rmdir /S /Q',
                'mkdir -p': 'mkdir',
                'touch ': 'type nul > ',
                'grep ': 'findstr ',
                'pwd': 'cd',
                'clear': 'cls',
                'which ': 'where ',
            };
            for (const [unix, win] of Object.entries(unixToWin)) {
                if (command.startsWith(unix)) {
                    command = win + command.slice(unix.length);
                    break;
                }
            }
            // Replace forward slashes in paths (but not in URLs or flags)
            command = command.replace(/(?<!\w:\/\/[^\s]*)\/(?!\w+\/\/)/g, (match, offset, str) => {
                // Don't replace if part of a URL scheme or flag
                if (str.slice(offset - 10, offset).includes('://') ||
                    (offset > 0 && str[offset - 1] === '-')) {
                    return match;
                }
                return '\\';
            });
        }
        if (platform.isTermux) {
            // /tmp is not writable on Termux (Linux habit that kills commands
            // with 'mkdir: Permission denied') — redirect `cd /tmp` uses to
            // the real TMPDIR.
            const tmp = process.env.TMPDIR || tmpdir();
            command = command.replace(/(^|[;&|]+\s*)cd\s+\/tmp(?=$|[\s;&|])/g, `$1cd ${tmp}`);
            command = command.replace(/(^|[\s;&|])\/tmp\//g, `$1${tmp}/`);
            // Ensure Termux PATH is set
            const termuxPrefix = process.env.PREFIX || '/data/data/com.termux/files/usr';
            const termuxPath = `${termuxPrefix}/bin:${termuxPrefix}/local/bin`;
            // Prepend common Termux paths if not present
            if (!command.includes('export PATH=') && process.env.PATH && !process.env.PATH.includes(termuxPrefix)) {
                command = `export PATH="${termuxPath}:$PATH" && ${command}`;
            }
        }
        // Security checks
        for (const blocked of context.config.permissions.blockedCommands) {
            if (command.toLowerCase().includes(blocked.toLowerCase())) {
                return { success: false, output: '', error: `Blocked command: "${blocked}" is not allowed` };
            }
        }
        for (const pattern of context.config.permissions.autoDenyPatterns) {
            try {
                if (new RegExp(pattern, 'i').test(command)) {
                    return { success: false, output: '', error: `Auto-denied by pattern: ${pattern}` };
                }
            }
            catch {
                // Invalid regex, skip
            }
        }
        // Determine shell
        const shell = platform.isWindows ? (process.env.COMSPEC || 'cmd.exe') : (platform.shell || '/bin/bash');
        // Background execution for long jobs: detach, stream output to a log
        // file, return immediately with pid + log path for follow-up checks.
        if (params.background === true) {
            const logFile = `${process.env.TMPDIR || tmpdir()}/cod3x-bg-${Date.now()}.log`;
            try {
                const fd = fs.openSync(logFile, 'a');
                const proc = spawn(shell, ['-c', command], {
                    cwd,
                    env: env ? { ...process.env, ...env } : process.env,
                    detached: true,
                    stdio: ['ignore', fd, fd],
                    windowsHide: platform.isWindows,
                });
                proc.unref();
                return {
                    success: true,
                    output: `Started in background (pid ${proc.pid}). Output log: ${logFile}\nCheck progress/output with read_file or bash 'tail -n 50 <log>'; the job keeps running after this call.`,
                    data: { command, cwd, background: true, pid: proc.pid, logFile },
                };
            }
            catch (e) {
                return { success: false, output: '', error: `Failed to start background job: ${e?.message || e}` };
            }
        }
        try {
            const execOptions = {
                cwd,
                timeout,
                env: env ? { ...process.env, ...env } : process.env,
                maxBuffer: context.config.limits.maxOutputSize,
                shell,
                windowsHide: platform.isWindows,
            };
            const { stdout, stderr } = await execAsync(command, execOptions);
            const output = (stdout || stderr || "(no output)").toString();
            return {
                success: true,
                output: output.slice(0, context.config.limits.maxOutputSize),
                data: { command, cwd, exitCode: 0, shell: platform.isWindows ? 'cmd' : 'bash' },
            };
        }
        catch (error) {
            return {
                success: false,
                output: error.stdout?.toString().slice(0, context.config.limits.maxOutputSize) || '',
                error: error.stderr?.slice(0, 2000) || error.message,
                exitCode: error.code || 1,
                data: { command, cwd, shell: platform.isWindows ? 'cmd' : 'bash' },
            };
        }
    },
};
export default definition;
//# sourceMappingURL=bash.js.map