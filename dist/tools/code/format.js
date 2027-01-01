import { execFileSync } from 'child_process';
import path from 'path';
import { ensureBinary } from '../availability.js';
import { isAllowedPath, outsideAllowedMessage } from '../filesystem/path-guard.js';
export const definition = {
    name: 'format_code',
    description: 'Format code using Prettier, Black, or gofmt',
    category: 'code',
    requiresApproval: true,
    parameters: [
        { name: 'path', type: 'string', description: 'Path to format', required: true },
        { name: 'formatter', type: 'string', description: 'prettier|black|gofmt|rustfmt', required: false },
        { name: 'check', type: 'boolean', description: 'Check only, no changes', required: false },
    ],
    handler: async (params, context) => {
        const filePath = params.path;
        const check = params.check === true;
        let formatter = params.formatter;
        if (!formatter) {
            if (filePath.endsWith('.py'))
                formatter = 'black';
            else if (filePath.endsWith('.go'))
                formatter = 'gofmt';
            else if (filePath.endsWith('.rs'))
                formatter = 'rustfmt';
            else
                formatter = 'prettier';
        }
        try {
            if (!isAllowedPath(context, path.resolve(context.cwd, filePath)))
                return { success: false, output: '', error: outsideAllowedMessage(filePath) };
            let bin = '';
            let args = [];
            switch (formatter) {
                case 'prettier':
                    bin = 'npx';
                    args = ['prettier', filePath, check ? '--check' : '--write'];
                    break;
                case 'black':
                    bin = 'black';
                    args = check ? ['--check', filePath] : [filePath];
                    break;
                case 'gofmt':
                    bin = 'gofmt';
                    args = [check ? '-d' : '-w', filePath];
                    break;
                case 'rustfmt':
                    bin = 'rustfmt';
                    args = check ? ['--check', filePath] : [filePath];
                    break;
                default: return { success: false, output: '', error: `Unknown formatter: ${formatter}` };
            }
            const chk = await ensureBinary(bin, context.platform.isTermux);
            if (!chk.ok)
                return { success: false, output: '', error: chk.message };
            const output = execFileSync(bin, args, { cwd: context.cwd, encoding: 'utf-8', stdio: 'pipe' }).trim();
            return { success: true, output: output || `${formatter}: ${check ? 'Already formatted' : 'Formatted'}` };
        }
        catch (error) {
            return { success: false, output: error.stdout?.toString() || '', error: error.stderr?.toString() || error.message };
        }
    },
};
//# sourceMappingURL=format.js.map