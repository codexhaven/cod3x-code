import { execFileSync } from 'child_process';
export const definition = {
    name: 'git_status',
    description: 'Show git status: branch, staged, modified, untracked files',
    category: 'git',
    requiresApproval: false,
    parameters: [
        { name: 'path', type: 'string', description: 'Repository path', required: false },
    ],
    handler: async (params, context) => {
        try {
            const cwd = params.path || context.cwd;
            const branch = execFileSync('git', ['branch', '--show-current'], { cwd, encoding: 'utf-8' }).trim();
            const status = execFileSync('git', ['status', '--short'], { cwd, encoding: 'utf-8' }).trim();
            const staged = [];
            const modified = [];
            const untracked = [];
            const unmerged = [];
            const UNMERGED_CODES = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']);
            for (const line of status.split('\n').filter(Boolean)) {
                const st = line.slice(0, 2);
                const file = line.slice(3);
                if (st === '??') {
                    untracked.push(file);
                    continue;
                }
                if (UNMERGED_CODES.has(st)) {
                    unmerged.push(file);
                    continue;
                }
                // X = index (staged), Y = worktree. R/C show as "old -> new" — keep
                // the full entry so counts stay honest.
                if (st[0] !== ' ' && st[0] !== '?')
                    staged.push(file);
                if (st[1] === 'M')
                    modified.push(file);
            }
            return {
                success: true,
                output: `Branch: ${branch}\nStaged: ${staged.length}\nModified: ${modified.length}\nUntracked: ${untracked.length}${unmerged.length ? `\nUnmerged: ${unmerged.length}` : ''}${status ? '\n\n' + status : ''}`,
                data: { branch, staged, modified, untracked, unmerged },
            };
        }
        catch (error) {
            return { success: false, output: '', error: error.message };
        }
    },
};
//# sourceMappingURL=status.js.map