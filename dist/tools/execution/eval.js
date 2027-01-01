import vm from 'vm';
export const definition = {
    name: 'eval_code',
    description: 'Safely evaluate JavaScript/TypeScript code in a sandboxed context',
    category: 'execution',
    requiresApproval: true,
    parameters: [
        { name: 'code', type: 'string', description: 'Code to evaluate', required: true },
        { name: 'timeout', type: 'number', description: 'Timeout ms', required: false, default: 5000 },
    ],
    handler: async (params, context) => {
        const code = params.code;
        const timeout = params.timeout || 5000;
        if (typeof code !== 'string' || !code.trim()) {
            return { success: false, output: '', error: 'eval_code requires a non-empty string "code" parameter' };
        }
        try {
            // No require/process/Buffer/module in the sandbox: the previous
            // version handed evaluated code the host `require`, i.e. unrestricted
            // host access behind a gate that never fired. Fresh intrinsics only;
            // console is a quiet capturing shim (not the host console).
            const captured = [];
            const fakeConsole = {
                log: (...a) => { captured.push(a.map(String).join(' ')); },
                error: (...a) => { captured.push(a.map(String).join(' ')); },
                warn: (...a) => { captured.push(a.map(String).join(' ')); },
            };
            // Bounded sandbox timers: scheduling with host timers inside a vm
            // context mismatches lifetimes (callbacks may never fire, or keep
            // the host process alive past the call). These wrappers enforce a
            // small live-timer cap and a max delay; every timer scheduled here
            // is cleared when the eval finishes.
            let liveTimers = 0;
            const live = new Set();
            const track = (id) => { live.add(id); liveTimers++; return id; };
            const untrack = (id) => { live.delete(id); liveTimers = Math.max(0, liveTimers - 1); };
            const sandboxSetTimeout = (fn, ms, ...rest) => {
                if (liveTimers >= 16)
                    throw new Error('eval sandbox: too many pending timers (max 16)');
                const delay = Math.min(Math.max(0, Number(ms) || 0), timeout);
                const id = setTimeout(() => { untrack(id); if (typeof fn === 'function')
                    fn(...rest); }, delay);
                id?.unref?.();
                return track(id);
            };
            const sandboxClearTimeout = (id) => { clearTimeout(id); untrack(id); };
            const sandbox = {
                console: fakeConsole,
                setTimeout: sandboxSetTimeout, clearTimeout: sandboxClearTimeout,
                setInterval: undefined, clearInterval: undefined,
                Math, Date, JSON, Array, Object, String, Number, Boolean, RegExp, Map, Set, Promise,
            };
            let result;
            try {
                result = vm.runInNewContext(`"use strict";\n${code}`, sandbox, { timeout, displayErrors: true });
            }
            finally {
                for (const id of live) {
                    try {
                        clearTimeout(id);
                    }
                    catch { /* already fired */ }
                }
                live.clear();
            }
            const output = typeof result === 'object' ? JSON.stringify(result, null, 2) : String(result);
            const shown = captured.length ? `${captured.join('\n')}\nResult: ${output}` : `Result: ${output}`;
            return { success: true, output: shown.slice(0, 5000), data: { result } };
        }
        catch (error) {
            return { success: false, output: '', error: `Eval error: ${error.message}` };
        }
    },
};
//# sourceMappingURL=eval.js.map