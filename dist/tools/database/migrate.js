import { execFileSync } from 'child_process';
export const definition = {
    name: 'db_migrate',
    description: 'Database migration management (status, up, down, create)',
    category: 'database',
    requiresApproval: true,
    parameters: [
        { name: 'direction', type: 'string', description: 'up|down|status|create', required: true },
        { name: 'name', type: 'string', description: 'Migration name (for create)', required: false },
    ],
    handler: async (params, context) => {
        const direction = params.direction;
        try {
            let output = '';
            if (direction === 'create' && !params.name) {
                return { success: false, output: '', error: 'db_migrate "create" requires a "name" parameter (letters, numbers, - and _ only).' };
            }
            if (direction === 'create' && params.name) {
                const safeName = String(params.name).replace(/[^A-Za-z0-9_-]/g, '_');
                if (!safeName || safeName !== String(params.name)) {
                    return { success: false, output: '', error: `Invalid migration name "${params.name}" — use letters, numbers, - and _ only (path separators would escape the migrations dir).` };
                }
                const timestamp = Date.now();
                const filename = `migrations/${timestamp}_${safeName}.sql`;
                const fs = await import('fs/promises');
                await fs.mkdir('migrations', { recursive: true });
                await fs.writeFile(filename, `-- Migration: ${safeName}\n-- Up\n\n-- Down\n`, 'utf-8');
                output = `Created migration: ${filename}`;
            }
            else if (['up', 'down', 'status'].includes(direction)) {
                try {
                    output = execFileSync('npx', ['knex', `migrate:${direction}`], { cwd: context.cwd, encoding: 'utf-8' }).trim();
                }
                catch {
                    output = 'Install knex for migration support';
                }
            }
            else {
                return { success: false, output: '', error: `Unknown direction: ${direction}` };
            }
            return { success: true, output };
        }
        catch (error) {
            return { success: false, output: '', error: error.message };
        }
    },
};
//# sourceMappingURL=migrate.js.map