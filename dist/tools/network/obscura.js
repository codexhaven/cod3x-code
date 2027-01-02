import { spawn } from 'child_process';
import { binaryAvailable } from '../../tools/availability.js';
import { requireAllowedPath } from '../filesystem/path-guard.js';
/**
 * Obscura fetch tool - drives the Obscura headless browser engine
 * (Rust, no Chromium) via its CLI:
 *   obscura fetch <url> --dump <text|html|links|markdown|assets|original>
 *   obscura fetch <url> --eval "<js>" [--selector <css>] [--wait-until load|domcontentloaded|networkidle0]
 *   obscura fetch <url> -s <file.png>
 */
export const definition = {
    name: 'obscura_fetch',
    description: 'Fetch a URL with Obscura (headless browser engine, no Chromium): dump rendered text/html/links/markdown/assets, run a JS eval, wait for a selector, or capture a PNG screenshot.',
    category: 'browser',
    requiresApproval: false,
    requires: ['obscura'],
    parameters: [
        { name: 'url', type: 'string', description: 'URL to fetch', required: true },
        { name: 'dump', type: 'string', description: 'Output format: text | html | links | markdown | assets | original', required: false, default: 'text' },
        { name: 'eval', type: 'string', description: 'JavaScript expression to evaluate on the loaded page', required: false },
        { name: 'selector', type: 'string', description: 'Wait for this CSS selector to appear before finishing', required: false },
        { name: 'waitUntil', type: 'string', description: 'load | domcontentloaded | networkidle0', required: false, default: 'load' },
        { name: 'timeout', type: 'number', description: 'Timeout in ms', required: false, default: 30000 },
        { name: 'screenshot', type: 'string', description: 'Optional path to write a PNG screenshot of the settled page', required: false },
    ],
    handler: async (params, context) => {
        if (!binaryAvailable('obscura')) {
            return {
                success: false,
                output: '',
                error: 'Obscura binary not found on PATH. Install it from https://github.com/h4ckf0r0day/obscura/releases (or pass bin), then retry.',
            };
        }
        const url = String(params.url || '');
        if (!url)
            return { success: false, output: '', error: 'url is required' };
        const dump = String(params.dump || 'text');
        if (!['text', 'html', 'links', 'markdown', 'assets', 'original'].includes(dump)) {
            return { success: false, output: '', error: `Invalid dump: ${dump} (choose text|html|links|markdown|assets|original)` };
        }
        const evalExpr = params.eval ? String(params.eval) : undefined;
        const selector = params.selector ? String(params.selector) : undefined;
        const waitUntil = String(params.waitUntil || 'load');
        const timeout = Number(params.timeout) > 0 ? Number(params.timeout) : 30000;
        const screenshot = params.screenshot ? String(params.screenshot) : undefined;
        const bin = params.bin ? String(params.bin) : 'obscura';
        let resolvedScreenshot;
        if (screenshot) {
            try {
                resolvedScreenshot = requireAllowedPath(context, screenshot);
            }
            catch (e) {
                return { success: false, output: '', error: e.message };
            }
        }
        const args = ['fetch', url, '--dump', dump, '--wait-until', waitUntil, '--timeout', String(Math.max(1, Math.round(timeout / 1000)))];
        if (evalExpr)
            args.push('--eval', evalExpr);
        if (selector)
            args.push('--selector', selector);
        if (resolvedScreenshot)
            args.push('--screenshot', resolvedScreenshot);
        return new Promise((resolve) => {
            const proc = spawn(bin, args, { timeout: Math.max(1000, Math.round(timeout)) });
            let stdout = '';
            let stderr = '';
            let settled = false;
            const finish = (result) => {
                if (settled)
                    return;
                settled = true;
                clearTimeout(timer);
                resolve(result);
            };
            const timer = setTimeout(() => {
                try {
                    proc.kill('SIGKILL');
                }
                catch { /* already dead */ }
                finish({ success: false, output: stdout, error: `Timed out after ${timeout}ms` });
            }, Math.max(1000, Math.round(timeout)) + 5000);
            proc.stdout.on('data', (d) => { stdout += d.toString(); });
            proc.stderr.on('data', (d) => { stderr += d.toString(); });
            proc.on('error', (err) => {
                finish({ success: false, output: '', error: `Failed to spawn obscura: ${err.message}` });
            });
            proc.on('close', (code) => {
                if (code !== 0 && !stdout.trim()) {
                    finish({ success: false, output: stdout, error: `obscura exited with code ${code}${stderr ? `: ${stderr.trim().slice(0, 300)}` : ''}` });
                }
                else {
                    let out = stdout.trim();
                    if (out.length > 100000)
                        out = out.slice(0, 100000) + '\n...[truncated]';
                    finish({ success: true, output: out || (stderr.trim() ? `obscura stderr: ${stderr.trim().slice(0, 300)}` : 'Done (no stdout)'), data: { dump, url } });
                }
            });
        });
    },
};
//# sourceMappingURL=obscura.js.map