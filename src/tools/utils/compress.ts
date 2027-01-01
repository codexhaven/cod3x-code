import { execFileSync } from 'child_process';
import path from 'path';
import { ToolDefinition } from '@codex-types/index';
import { ensureBinary } from '../availability';
import { isAllowedPath, outsideAllowedMessage } from '../filesystem/path-guard';

export const definition: ToolDefinition = {
  name: 'compress',
  description: 'Compress files using zip, tar, or gz',
  category: 'utility',
  requiresApproval: true,
  parameters: [
    { name: 'source', type: 'string', description: 'Source path', required: true },
    { name: 'output', type: 'string', description: 'Output archive', required: true },
    { name: 'format', type: 'string', description: 'zip|tar|gz', required: false, default: 'zip' },
  ],
  handler: async (params, context): Promise<any> => {
    try {
      const format = (params.format as string) || 'zip';
      const out = String(params.output);
      const src = String(params.source);
      if (!isAllowedPath(context, path.resolve(context.cwd, src))) return { success: false, output: '', error: outsideAllowedMessage(src) };
      if (!isAllowedPath(context, path.resolve(context.cwd, out))) return { success: false, output: '', error: outsideAllowedMessage(out) };
      let bin = '';
      let args: string[] = [];

      switch (format) {
        case 'zip': bin = 'zip'; args = ['-r', out, src]; break;
        case 'tar': bin = 'tar'; args = ['-cvf', out, src]; break;
        case 'gz': bin = 'tar'; args = ['-czvf', out, src]; break;
        default: return { success: false, output: '', error: `Unknown format: ${format}` };
      }
      const chk = await ensureBinary(bin, context.platform.isTermux);
      if (!chk.ok) return { success: false, output: '', error: chk.message };

      const output = execFileSync(bin, args, { cwd: context.cwd, encoding: 'utf-8' }).trim();
      return { success: true, output: `Compressed: ${params.output}\n${output}` };
    } catch (error: any) {
      return { success: false, output: '', error: error.message };
    }
  },
};
