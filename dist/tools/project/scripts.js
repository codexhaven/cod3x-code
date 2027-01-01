import fs from 'fs/promises';
import path from 'path';
import { execFileSync } from 'child_process';
export const definition = {
    name: 'project_scripts',
    description: 'List and run npm/package scripts',
    category: 'project',
    requiresApproval: false,
    requires: ['npm'],
    parameters: [
        { name: 'run', type: 'string', description: 'Script to run', required: false },
    ],
    handler: async (params, context) => {
        try {
            const pkg = JSON.parse(await fs.readFile(path.join(context.cwd, 'package.json'), 'utf-8'));
            const scripts = pkg.scripts || {};
            if (params.run) {
                const script = String(params.run);
                if (!Object.prototype.hasOwnProperty.call(scripts, script)) {
                    return { success: false, output: '', error: `Unknown script "${script}". Available: ${Object.keys(scripts).join(', ') || '(none)'}` };
                }
                const output = execFileSync('npm', ['run', script], { cwd: context.cwd, encoding: 'utf-8' }).trim();
                return { success: true, output: `npm run ${script}:\n${output}` };
            }
            return {
                success: true,
                output: `Available scripts:\n${Object.entries(scripts).map(([k, v]) => `  ${k}: ${v}`).join('\n')}`,
                data: scripts,
            };
        }
        catch (error) {
            return { success: false, output: '', error: error.message };
        }
    },
};
//# sourceMappingURL=scripts.js.map