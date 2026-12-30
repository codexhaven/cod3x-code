import { execFileSync } from 'child_process';
export const definition = {
    name: 'search_code',
    description: 'Semantic code search with context and filtering',
    category: 'search',
    requiresApproval: false,
    parameters: [
        { name: 'query', type: 'string', description: 'Search query', required: true },
        { name: 'language', type: 'string', description: 'Filter by language', required: false },
        { name: 'limit', type: 'number', description: 'Max results', required: false, default: 20 },
    ],
    handler: async (params, context) => {
        const query = params.query;
        const language = params.language;
        const limit = params.limit || 20;
        try {
            // execFileSync argv — query/language can no longer inject shell syntax.
            const lim = Math.max(1, Math.floor(Number(limit) || 20));
            const args = ['-r', '-n'];
            if (language)
                args.push(`--include=*.${String(language).replace(/[^A-Za-z0-9_+-]/g, '')}`);
            args.push('-C', '2', '--include=*.*', '-m', String(lim), '-e', String(query), '--', context.cwd);
            let output = '';
            try {
                output = execFileSync('grep', args, { cwd: context.cwd, encoding: 'utf-8', maxBuffer: 1024 * 1024 }).trim();
            }
            catch (e) {
                if (e && e.status === 1)
                    output = (e.stdout || '').toString().trim();
                else
                    throw e;
            }
            return {
                success: true,
                output: output || `No results for "${query}"`,
                data: { query, matches: output ? output.split('\n').filter(l => l.match(/^[^:]+:\d+:/)).length : 0 },
            };
        }
        catch (error) {
            return { success: false, output: '', error: error.message };
        }
    },
};
//# sourceMappingURL=search-code.js.map