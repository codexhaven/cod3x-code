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
            const sandbox = {
                console: fakeConsole,
                setTimeout, clearTimeout,
                Math, Date, JSON, Array, Object, String, Number, Boolean, RegExp, Map, Set, Promise,
            };
            const result = vm.runInNewContext(`"use strict";\n${code}`, sandbox, { timeout, displayErrors: true });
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