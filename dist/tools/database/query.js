import { execFileSync } from 'child_process';
import { ensureBinary } from '../availability.js';
import { requireAllowedPath } from '../filesystem/path-guard.js';
export const definition = {
    name: 'db_query',
    description: 'Execute SQL queries against databases (sqlite, psql, mysql)',
    category: 'database',
    requiresApproval: true,
    parameters: [
        { name: 'connection', type: 'string', description: 'DB connection string or path', required: true },
        { name: 'query', type: 'string', description: 'SQL query', required: true },
    ],
    handler: async (params, context) => {
        const connection = params.connection;
        const query = params.query;
        try {
            let bin = '';
            let args = [];
            if (connection.endsWith('.db') || connection.endsWith('.sqlite')) {
                bin = 'sqlite3';
                args = [requireAllowedPath(context, connection), query];
            }
            else if (connection.includes('postgresql')) {
                bin = 'psql';
                args = [connection, '-c', query];
            }
            else {
                return { success: false, output: '', error: 'Unsupported database. Use sqlite3, postgresql connection strings.' };
            }
            const chk = await ensureBinary(bin, context.platform.isTermux);
            if (!chk.ok)
                return { success: false, output: '', error: chk.message };
            const output = execFileSync(bin, args, { cwd: context.cwd, encoding: 'utf-8', maxBuffer: 1024 * 1024 }).trim();
            return { success: true, output: output || 'Query executed (no output)' };
        }
        catch (error) {
            return { success: false, output: '', error: error.stderr?.toString() || error.message };
        }
    },
};
//# sourceMappingURL=query.js.map