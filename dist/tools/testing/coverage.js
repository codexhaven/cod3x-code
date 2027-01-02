import { execFileSync } from 'child_process';
import { requireAllowedPath } from '../filesystem/path-guard.js';
export const definition = {
    name: 'coverage_report',
    description: 'Generate and analyze test coverage reports',
    category: 'testing',
    requiresApproval: false,
    requires: ['npx'],
    parameters: [
        { name: 'path', type: 'string', description: 'Path to analyze', required: false },
        { name: 'format', type: 'string', description: 'text|html|json|lcov', required: false, default: 'text' },
    ],
    handler: async (params, context) => {
        try {
            const format = params.format || 'text';
            const args = ['jest', '--coverage'];
            if (params.path)
                args.push(requireAllowedPath(context, String(params.path)));
            if (format === 'json')
                args.push('--coverageReporters=json');
            else if (format === 'html')
                args.push('--coverageReporters=html');
            else if (format === 'lcov')
                args.push('--coverageReporters=lcov');
            const output = execFileSync('npx', args, { cwd: context.cwd, encoding: 'utf-8', stdio: 'pipe' }).trim();
            return { success: true, output: output || 'Coverage report generated' };
        }
        catch (error) {
            return { success: false, output: error.stdout?.toString() || '', error: error.stderr?.toString() || error.message };
        }
    },
};
//# sourceMappingURL=coverage.js.map