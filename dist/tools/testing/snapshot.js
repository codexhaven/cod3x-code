import { execFileSync } from 'child_process';
export const definition = {
    name: 'snapshot_test',
    description: 'Manage Jest/Vitest snapshots (update, remove, test)',
    category: 'testing',
    requiresApproval: true,
    parameters: [
        { name: 'action', type: 'string', description: 'update|remove|test', required: true },
        { name: 'pattern', type: 'string', description: 'Test file pattern', required: false },
    ],
    handler: async (params, context) => {
        try {
            const action = params.action;
            const pattern = params.pattern || '';
            const args = ['jest'];
            if (pattern)
                args.push(String(pattern));
            if (action === 'update')
                args.push('-u');
            else if (action === 'remove')
                args.push('--updateSnapshot=false');
            const output = execFileSync('npx', args, { cwd: context.cwd, encoding: 'utf-8', stdio: 'pipe' }).trim();
            return { success: true, output };
        }
        catch (error) {
            return { success: false, output: error.stdout?.toString() || '', error: error.stderr?.toString() || error.message };
        }
    },
};
//# sourceMappingURL=snapshot.js.map