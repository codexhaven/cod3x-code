import { execFileSync } from 'child_process';
import { ensureBinary } from '../availability.js';
export const definition = {
    name: 'lint_code',
    description: 'Run ESLint, Prettier, or other linters with auto-fix option',
    category: 'code',
    requiresApproval: true,
    parameters: [
        { name: 'path', type: 'string', description: 'Path to lint', required: true },
        { name: 'fix', type: 'boolean', description: 'Auto-fix issues', required: false },
        { name: 'formatter', type: 'string', description: 'eslint|prettier|black|ruff', required: false },
    ],
    handler: async (params, context) => {
        const filePath = params.path;
        const fix = params.fix === true;
        const formatter = params.formatter || 'eslint';
        try {
            const cwd = context.cwd;
            let bin = '';
            let args = [];
            switch (formatter) {
                case 'eslint':
                    bin = 'npx';
                    args = ['eslint', filePath];
                    if (fix)
                        args.push('--fix');
                    break;
                case 'prettier':
                    bin = 'npx';
                    args = ['prettier', filePath, fix ? '--write' : '--check'];
                    break;
                case 'black':
                    bin = 'black';
                    args = fix ? [filePath] : ['--check', filePath];
                    break;
                case 'ruff':
                    bin = 'ruff';
                    args = ['check', filePath];
                    if (fix)
                        args.push('--fix');
                    break;
                default:
                    return { success: false, output: '', error: `Unknown formatter: ${formatter}` };
            }
            const chk = await ensureBinary(bin, context.platform.isTermux);
            if (!chk.ok)
                return { success: false, output: '', error: chk.message };
            const output = execFileSync(bin, args, { cwd, encoding: 'utf-8', stdio: 'pipe' }).trim();
            return { success: true, output: output || `${formatter}: No issues found` };
        }
        catch (error) {
            const stdout = error.stdout?.toString() || '';
            const stderr = error.stderr?.toString() || error.message;
            return { success: fix && error.status === 0, output: stdout, error: stderr };
        }
    },
};
//# sourceMappingURL=lint.js.map