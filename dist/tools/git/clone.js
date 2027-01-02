import { execFileSync } from 'child_process';
import { existsSync, statSync } from 'fs';
import path from 'path';
import { requireAllowedPath } from '../filesystem/path-guard.js';
/**
 * git_clone — fetch a remote repository properly.
 *
 * Screenshot failure: the lead hand-rolled `cd <dir> && git fetch`
 * in bash against a directory that was not a clone (or did not
 * exist), got silent empty stderr, and looped. This tool does the
 * job deterministically: clone when the target is absent, fetch +
 * fast-forward when it already is a repo, and always reports the
 * real stderr + the resolved local path.
 */
export const definition = {
    name: 'git_clone',
    description: 'Clone (or fetch/update) a remote git repository into a local directory and return its path + HEAD. Use this for GitHub URLs instead of hand-rolled bash clone/fetch commands.',
    category: 'git',
    requiresApproval: true,
    parameters: [
        { name: 'url', type: 'string', description: 'Repository URL (https or ssh), or owner/repo shorthand', required: true },
        { name: 'path', type: 'string', description: 'Local destination directory (defaults to <cwd>/<repo name>)', required: false },
        { name: 'depth', type: 'number', description: 'Shallow clone depth (default 1)', required: false, default: 1 },
        { name: 'branch', type: 'string', description: 'Branch to clone/check out', required: false },
    ],
    handler: async (params, context) => {
        try {
            const rawUrl = String(params.url || '').trim();
            if (!rawUrl)
                return { success: false, output: '', error: 'git_clone requires a url' };
            const url = /^[\w.-]+\/[\w.-]+$/.test(rawUrl) ? `https://github.com/${rawUrl}.git` : rawUrl;
            const repoName = url.replace(/\.git$/, '').split('/').pop()?.replace(/[^A-Za-z0-9_.-]/g, '') || 'repo';
            const depth = Math.max(1, Math.floor(Number(params.depth) || 1));
            const branch = params.branch ? String(params.branch) : undefined;
            let dest = params.path ? String(params.path) : path.join(context.cwd, repoName);
            dest = requireAllowedPath(context, dest);
            const run = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf-8', timeout: 240000, stdio: ['ignore', 'pipe', 'pipe'] });
            const isRepo = existsSync(path.join(dest, '.git'));
            let mode;
            let detail = '';
            if (isRepo) {
                mode = 'fetch';
                try {
                    const remote = run(['remote', 'get-url', 'origin'], dest).trim();
                    if (remote && remote !== url)
                        run(['remote', 'set-url', 'origin', url], dest);
                }
                catch { /* no origin yet — add it */
                    try {
                        run(['remote', 'add', 'origin', url], dest);
                    }
                    catch { /* ignore */ }
                }
                run(['fetch', '--depth', String(depth), 'origin'], dest);
                const upstream = branch || run(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], dest).trim().replace(/^origin\//, '') || 'HEAD';
                try {
                    run(['checkout', upstream], dest);
                }
                catch { /* detached/empty repo */ }
                try {
                    run(['pull', '--ff-only'], dest);
                }
                catch { /* diverged — fetch state is still useful */ }
                detail = run(['log', '--oneline', '-1'], dest).trim();
            }
            else {
                mode = 'clone';
                if (existsSync(dest) && statSync(dest).isDirectory() && existsSync(path.join(dest, '.git')) === false) {
                    const entries = run(['ls', '-A'], dest);
                    if (entries.trim()) {
                        return { success: false, output: '', error: `Destination ${dest} already exists and is not empty (and not a git repo). Pass a different path, or clear it first.` };
                    }
                }
                const args = ['clone', '--depth', String(depth)];
                if (branch)
                    args.push('--branch', branch);
                args.push(url, dest);
                run(args, path.dirname(dest));
                detail = run(['log', '--oneline', '-1'], dest).trim();
            }
            return {
                success: true,
                output: `${mode === 'clone' ? 'Cloned' : 'Fetched/updated'} ${url} -> ${dest}${detail ? `\nHEAD: ${detail}` : ''}`,
                data: { mode, url, path: dest, head: detail },
            };
        }
        catch (error) {
            const stderr = String(error?.stderr || '').trim();
            return { success: false, output: '', error: `git_clone failed: ${stderr || error.message}` };
        }
    },
};
export default definition;
//# sourceMappingURL=clone.js.map