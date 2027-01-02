import { ToolDefinition } from '@codex-types/index';
import { execFileSync } from 'child_process';
import { existsSync, statSync } from 'fs';
import path from 'path';
import { isAllowedPath, outsideAllowedMessage } from '../filesystem/path-guard';

export const definition: ToolDefinition = {
  name: 'git_diff',
  description: 'Show differences between commits, branches, or working tree',
  category: 'git',
  requiresApproval: false,
  parameters: [
    { name: 'from', type: 'string', description: 'From commit/branch', required: false },
    { name: 'to', type: 'string', description: 'To commit/branch', required: false },
    { name: 'path', type: 'string', description: 'Repo directory to diff in, or specific file path', required: false },
    { name: 'stat', type: 'boolean', description: 'Show stat only', required: false },
  ],
  handler: async (params, context): Promise<any> => {
    try {
      let cwd = context.cwd;
      const from = params.from as string | undefined;
      const to = params.to as string | undefined;
      const filePath = params.path as string | undefined;
      const stat = params.stat === true;
      // Same repo-root exception as git_log (install lives in $PREFIX/lib).
      const resolvedPath = filePath ? path.resolve(context.cwd, filePath) : '';
      const isRepoRoot = !!filePath && existsSync(path.join(resolvedPath, '.git'));
      if (filePath && !isRepoRoot && !isAllowedPath(context, resolvedPath)) return { success: false, output: '', error: outsideAllowedMessage(filePath) };

      const args = ['diff'];
      if (from) args.push(from);
      if (to) args.push(to);
      if (stat) args.push('--stat');
      // Directory path = repo to diff in (see git_log); file path = pathspec.
      if (filePath && existsSync(resolvedPath) && statSync(resolvedPath).isDirectory()) {
        cwd = resolvedPath;
      } else if (filePath) {
        args.push('--', filePath);
      }

      const output = execFileSync('git', args, { cwd, encoding: 'utf-8' }).trim();
      return { success: true, output: output || 'No differences' };
    } catch (error: any) {
      return { success: false, output: '', error: error.message };
    }
  },
};
