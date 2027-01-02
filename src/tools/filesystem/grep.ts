import { execFileSync } from 'child_process';
import { ToolDefinition } from '@codex-types/index';
import { requireAllowedPath } from './path-guard';

export const definition: ToolDefinition = {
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
  handler: async (params, context): Promise<any> => {
    const pattern = params.pattern as string;
    const searchPath = (params.path as string) || '.';
    const caseFlag = params.caseSensitive ? '' : '-i';
    const ctx = (params.context as number) || 2;
    const max = (params.maxMatches as number) || 50;

    try {
      // execFileSync with an argv array — no shell, so a crafted pattern or
      // path can never break out into command execution (this used to be an
      // interpolated shell string in a requiresApproval:false tool).
      const args = ['-r', '-n'];
      if (caseFlag) args.push(caseFlag);
      const ctxNum = Math.max(0, Math.floor(Number(ctx) || 0));
      const maxNum = Math.max(1, Math.floor(Number(max) || 50));
      args.push('-C', String(ctxNum), '--include=*.*', '-m', String(maxNum), '-e', String(pattern), '--', requireAllowedPath(context, String(searchPath)));
      let output = '';
      try {
        output = execFileSync('grep', args, { cwd: context.cwd, encoding: 'utf-8', maxBuffer: 1024 * 1024 }).trim();
      } catch (e: any) {
        // grep exits 1 on no matches — that is a result, not an error.
        if (e && e.status === 1) output = (e.stdout || '').toString().trim();
        else throw e;
      }
      
      return {
        success: true,
        output: output || `No matches for "${pattern}"`,
        data: { pattern, matches: output ? output.split('\n').filter(l => l.includes(':')).length : 0 },
      };
    } catch (error: any) {
      return { success: false, output: '', error: error.message };
    }
  },
};
