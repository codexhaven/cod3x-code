import { execFileSync } from 'child_process';
import { existsSync, statSync } from 'fs';
import path from 'path';
import { isAllowedPath, outsideAllowedMessage } from '../filesystem/path-guard.js';
export const definition = {
    name: 'git_log',
    description: 'Show commit history with filtering options',
    category: 'git',
    requiresApproval: false,
    parameters: [
        { name: 'limit', type: 'number', description: 'Number of commits', required: false, default: 20 },
        { name: 'path', type: 'string', description: 'Repo directory to log, or file path to filter by', required: false },
        { name: 'author', type: 'string', description: 'Filter by author', required: false },
        { name: 'since', type: 'string', description: 'Commits since date', required: false },
    ],
    handler: async (params, context) => {
        try {
            let cwd = context.cwd;
            const limit = params.limit || 20;
            const filePath = params.path;
            const author = params.author;
            const since = params.since;
            // Containment, with one deliberate exception: an explicit repo root
            // (contains .git) may be logged even outside home/cwd roots — the
            // Cod3x install itself now lives in $PREFIX/lib.
            const resolvedPath = filePath ? path.resolve(context.cwd, filePath) : '';
            const isRepoRoot = !!filePath && existsSync(path.join(resolvedPath, '.git'));
            if (filePath && !isRepoRoot && !isAllowedPath(context, resolvedPath))
                return { success: false, output: '', error: outsideAllowedMessage(filePath) };
            const n = Math.max(1, Math.floor(Number(limit) || 20));
            const args = ['log', '--oneline', '-n', String(n)];
            if (author)
                args.push(`--author=${author}`);
            if (since)
                args.push(`--since=${since}`);
            // A directory path is the REPO to log (run there) — passing it as a
            // pathspec from a non-repo cwd dies with "not a git repository".
            if (filePath && existsSync(resolvedPath) && statSync(resolvedPath).isDirectory()) {
                cwd = resolvedPath;
            }
            else if (filePath) {
                args.push('--', filePath);
            }
            const output = execFileSync('git', args, { cwd, encoding: 'utf-8' }).trim();
            return { success: true, output: output || 'No commits found' };
        }
        catch (error) {
            return { success: false, output: '', error: error.message };
        }
    },
};
//# sourceMappingURL=log.js.map