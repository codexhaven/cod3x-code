import { execFileSync } from 'child_process';
import { ensureBinary } from '../availability.js';
import { requireAllowedPath } from '../filesystem/path-guard.js';
export const definition = {
    name: 'run_tests',
    description: 'Run tests for any framework with pattern filtering',
    category: 'testing',
    requiresApproval: false,
    parameters: [
        { name: 'path', type: 'string', description: 'Test path/pattern', required: false },
        { name: 'coverage', type: 'boolean', description: 'Run with coverage', required: false },
        { name: 'framework', type: 'string', description: 'jest|vitest|pytest|go-test', required: false },
    ],
    handler: async (params, context) => {
        try {
            const framework = params.framework;
            const testPath = params.path;
            const cov = params.coverage === true;
            // A path-like test target must stay inside allowed roots. Bare
            // jest/vitest patterns (no slash) are runner patterns, not paths.
            if (testPath && (testPath.includes('/') || testPath.includes('\\'))) {
                requireAllowedPath(context, testPath);
            }
            let bin = 'npx';
            let args = [];
            if (framework === 'pytest' || (!framework && testPath?.endsWith('.py'))) {
                bin = 'pytest';
                args = testPath ? [testPath] : [];
                if (cov)
                    args.push('--cov');
            }
            else if (framework === 'go-test') {
                bin = 'go';
                args = ['test', testPath || './...'];
                if (cov)
                    args.push('-cover');
            }
            else if (framework === 'vitest' || (!framework && testPath?.includes('vitest'))) {
                args = ['vitest', 'run'];
                if (testPath)
                    args.push(testPath);
                if (cov)
                    args.push('--coverage');
            }
            else {
                args = ['jest'];
                if (testPath)
                    args.push(testPath);
                if (cov)
                    args.push('--coverage');
            }
            const chk = await ensureBinary(bin, context.platform.isTermux);
            if (!chk.ok)
                return { success: false, output: '', error: chk.message };
            const output = execFileSync(bin, args, { cwd: context.cwd, encoding: 'utf-8', stdio: 'pipe' }).trim();
            return { success: true, output: output || 'Tests passed' };
        }
        catch (error) {
            return { success: false, output: error.stdout?.toString() || '', error: error.stderr?.toString() || error.message };
        }
    },
};
//# sourceMappingURL=run-tests.js.map