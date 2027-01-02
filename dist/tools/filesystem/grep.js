import { execFileSync } from 'child_process';
import { requireAllowedPath } from './path-guard.js';
export const definition = {
    name: 'grep_search',
    description: 'Search file contents with regex, context lines, and case sensitivity options',
    category: 'filesystem',
    requiresApproval: false,
    requires: ['grep'],
    parameters: [
        { name: 'pattern', type: 'string', description: 'Search pattern', required: true },
        { name: 'path', type: 'string', description: 'Search path', required: false, default: '.' },
        { name: 'caseSensitive', type: 'boolean', description: 'Case sensitive', required: false },
        { name: 'context', type: 'number', description: 'Context lines', required: false, default: 2 },
        { name: 'maxMatches', type: 'number', description: 'Max matches', required: false, default: 50 },
    ],
    handler: async (params, context) => {
        const pattern = params.pattern;
        const searchPath = params.path || '.';
        const caseFlag = params.caseSensitive ? '' : '-i';
        const ctx = params.context || 2;
        const max = params.maxMatches || 50;
        try {
            // execFileSync with an argv array — no shell, so a crafted pattern or
            // path can never break out into command execution (this used to be an
            // interpolated shell string in a requiresApproval:false tool).
            const args = ['-r', '-n'];
            if (caseFlag)
                args.push(caseFlag);
            const ctxNum = Math.max(0, Math.floor(Number(ctx) || 0));
            const maxNum = Math.max(1, Math.floor(Number(max) || 50));
            args.push('-C', String(ctxNum), '--include=*.*', '-m', String(maxNum), '-e', String(pattern), '--', requireAllowedPath(context, String(searchPath)));
            let output = '';
            try {
                output = execFileSync('grep', args, { cwd: context.cwd, encoding: 'utf-8', maxBuffer: 1024 * 1024 }).trim();
            }
            catch (e) {
                // grep exits 1 on no matches — that is a result, not an error.
                if (e && e.status === 1)
                    output = (e.stdout || '').toString().trim();
                else
                    throw e;
            }
            return {
                success: true,
                output: output || `No matches for "${pattern}"`,
                data: { pattern, matches: output ? output.split('\n').filter(l => l.includes(':')).length : 0 },
            };
        }
        catch (error) {
            return { success: false, output: '', error: error.message };
        }
    },
};
//# sourceMappingURL=grep.js.map