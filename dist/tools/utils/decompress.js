import { execFileSync } from 'child_process';
import path from 'path';
import { ensureBinary } from '../availability.js';
import { isAllowedPath, outsideAllowedMessage } from '../filesystem/path-guard.js';
export const definition = {
    name: 'decompress',
    description: 'Extract zip, tar, gz archives',
    category: 'utility',
    requiresApproval: true,
    parameters: [
        { name: 'source', type: 'string', description: 'Archive path', required: true },
        { name: 'output', type: 'string', description: 'Extract directory', required: false },
    ],
    handler: async (params, context) => {
        try {
            const source = params.source;
            const outDir = params.output;
            if (!isAllowedPath(context, path.resolve(context.cwd, source)))
                return { success: false, output: '', error: outsideAllowedMessage(source) };
            if (outDir && !isAllowedPath(context, path.resolve(context.cwd, outDir)))
                return { success: false, output: '', error: outsideAllowedMessage(outDir) };
            let bin = '';
            let args = [];
            if (source.endsWith('.zip')) {
                bin = 'unzip';
                args = [source];
                if (outDir)
                    args.push('-d', outDir);
            }
            else if (source.endsWith('.tar.gz') || source.endsWith('.tgz')) {
                bin = 'tar';
                args = ['-xzvf', source];
                if (outDir)
                    args.push('-C', outDir);
            }
            else if (source.endsWith('.tar')) {
                bin = 'tar';
                args = ['-xvf', source];
                if (outDir)
                    args.push('-C', outDir);
            }
            else
                return { success: false, output: '', error: 'Unknown archive format' };
            const chk = await ensureBinary(bin, context.platform.isTermux);
            if (!chk.ok)
                return { success: false, output: '', error: chk.message };
            const output2 = execFileSync(bin, args, { cwd: context.cwd, encoding: 'utf-8' }).trim();
            return { success: true, output: `Extracted: ${source}\n${output2}` };
        }
        catch (error) {
            return { success: false, output: '', error: error.message };
        }
    },
};
//# sourceMappingURL=decompress.js.map