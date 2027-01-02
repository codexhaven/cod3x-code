import { ToolDefinition } from '@codex-types/index';
import { execFileSync } from 'child_process';
import { ensureBinary } from '../availability';
import path from 'path';
import { requireAllowedPath } from '../filesystem/path-guard';

export const definition: ToolDefinition = {
  name: 'db_query',
  description: 'Execute SQL queries against databases (sqlite, psql, mysql)',
  category: 'database',
  requiresApproval: true,
  parameters: [
    { name: 'connection', type: 'string', description: 'DB connection string or path', required: true },
    { name: 'query', type: 'string', description: 'SQL query', required: true },
  ],
  handler: async (params, context): Promise<any> => {
    const connection = params.connection as string;
    const query = params.query as string;
    
    try {
      let bin = '';
      let args: string[] = [];
      if (connection.endsWith('.db') || connection.endsWith('.sqlite')) {
        bin = 'sqlite3';
        args = [requireAllowedPath(context, connection), query];
      } else if (connection.includes('postgresql')) {
        bin = 'psql';
        args = [connection, '-c', query];
      } else {
        return { success: false, output: '', error: 'Unsupported database. Use sqlite3, postgresql connection strings.' };
      }
      const chk = await ensureBinary(bin, context.platform.isTermux);
      if (!chk.ok) return { success: false, output: '', error: chk.message };

      const output = execFileSync(bin, args, { cwd: context.cwd, encoding: 'utf-8', maxBuffer: 1024 * 1024 }).trim();
      return { success: true, output: output || 'Query executed (no output)' };
    } catch (error: any) {
      return { success: false, output: '', error: error.stderr?.toString() || error.message };
    }
  },
};
