import { execFileSync } from 'child_process';
import { requireAllowedPath } from './path-guard.js';
export const definition = {
    name: 'find_files',
    description: 'Find files by name, size, date, or content patterns',
    category: 'filesystem',
    requiresApproval: false,
    requires: ['find'],
    parameters: [
        { name: 'name', type: 'string', description: 'Filename pattern', required: false },
        { name: 'size', type: 'string', description: 'Size filter (e.g., +1M)', required: false },
        { name: 'type', type: 'string', description: 'f=file, d=directory', required: false, default: 'f' },
        { name: 'path', type: 'string', description: 'Search path', required: false, default: '.' },
    ],
    handler: async (params, context) => {
        const searchPath = params.path || '.';
        let resolvedSearchPath;
        try {
            resolvedSearchPath = requireAllowedPath(context, String(searchPath));
        }
        catch (e) {
            return { success: false, output: '', error: e.message };
        }
        // execFileSync argv — no shell interpolation of user params.
        const fsType = params.type === 'd' ? 'd' : 'f';
        const args = [resolvedSearchPath, '-type', fsType];
        if (params.name)
            args.push('-name', String(params.name));
        if (params.size) {
            const size = String(params.size);
            if (!/^[+-]?\d+[bckMw]$/.test(size)) {
                return { success: false, output: '', error: `Invalid size filter "${size}" — use e.g. +1M, -100k, 5c` };
            }
            args.push('-size', size);
        }
        try {
            const output = execFileSync('find', args, { cwd: context.cwd, encoding: 'utf-8' }).trim();
            const files = output.split('\n').filter(Boolean);
            return {
                success: true,
                output: files.length > 0 ? `Found ${files.length}:\n${files.slice(0, 100).join('\n')}` : 'No files found',
                data: { count: files.length, files: files.slice(0, 100) },
            };
        }
        catch (error) {
            return { success: false, output: '', error: error.message };
        }
    },
};
//# sourceMappingURL=find.js.map