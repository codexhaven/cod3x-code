import fs from 'fs/promises';
import path from 'path';
import { glob } from 'glob';
import { requireAllowedPath } from '../filesystem/path-guard.js';
export const definition = {
    name: 'find_dead_code',
    description: 'Find unused exports, functions, and variables',
    category: 'code',
    requiresApproval: false,
    parameters: [
        { name: 'path', type: 'string', description: 'Directory to scan', required: false, default: '.' },
    ],
    handler: async (params, context) => {
        try {
            const searchPath = params.path || '.';
            const base = requireAllowedPath(context, String(searchPath));
            const files = await glob('**/*.{js,ts,jsx,tsx}', { cwd: base, ignore: 'node_modules/**' });
            const exports = new Map();
            const imports = new Set();
            for (const file of files.slice(0, 50)) {
                const content = await fs.readFile(path.resolve(base, file), 'utf-8');
                // Find exports
                const exportMatches = content.match(/export\s+(?:default\s+)?(?:function|class|const|let|var|interface|type)?\s*(\w+)/g);
                if (exportMatches) {
                    if (!exports.has(file))
                        exports.set(file, new Set());
                    for (const m of exportMatches) {
                        const name = m.match(/(\w+)$/)?.[1];
                        if (name)
                            exports.get(file).add(name);
                    }
                }
                // Find imports (what's being used from other files)
                const importMatches = content.match(/from\s+['"]\.\/[^'"]+['"]/g);
                if (importMatches) {
                    for (const m of importMatches)
                        imports.add(m);
                }
            }
            let output = 'Dead code analysis:\n';
            let totalUnused = 0;
            for (const [file, fileExports] of exports) {
                const fileImports = [...imports].filter(i => i.includes(file.replace(/\.[^.]+$/, '')));
                if (fileImports.length === 0 && fileExports.size > 0) {
                    output += `\n${file}: Possibly unused exports: ${[...fileExports].join(', ')}\n`;
                    totalUnused += fileExports.size;
                }
            }
            return {
                success: true,
                output: totalUnused > 0 ? output : 'No obvious dead code detected.',
                data: { totalUnused },
            };
        }
        catch (error) {
            return { success: false, output: '', error: error.message };
        }
    },
};
//# sourceMappingURL=find-dead-code.js.map