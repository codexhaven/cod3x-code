import { execFileSync } from 'child_process';
export const definition = {
    name: 'git_commit',
    description: 'Stage and commit changes with a generated or provided message',
    category: 'git',
    requiresApproval: true,
    parameters: [
        { name: 'message', type: 'string', description: 'Commit message', required: true },
        { name: 'files', type: 'array', description: 'Specific files to commit', required: false },
        { name: 'amend', type: 'boolean', description: 'Amend previous commit', required: false },
        { name: 'all', type: 'boolean', description: 'Stage all changes', required: false },
    ],
    handler: async (params, context) => {
        try {
            const cwd = context.cwd;
            const message = params.message;
            const files = params.files;
            const amend = params.amend === true;
            const all = params.all === true;
            if (all) {
                execFileSync('git', ['add', '-A'], { cwd, encoding: 'utf-8' });
            }
            else if (files && files.length > 0) {
                execFileSync('git', ['add', '--', ...files.map(String)], { cwd, encoding: 'utf-8' });
            }
            const commitArgs = ['commit', '-m', message];
            if (amend)
                commitArgs.push('--amend', '--no-edit');
            execFileSync('git', commitArgs, { cwd, encoding: 'utf-8' });
            return {
                success: true,
                output: `Committed: ${message}${amend ? ' (amended)' : ''}`,
                data: { message, files: files || [], amend },
            };
        }
        catch (error) {
            return { success: false, output: '', error: error.message };
        }
    },
};
//# sourceMappingURL=commit.js.map