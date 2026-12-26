/**
 * Tool requirement availability — the app knows what is installed in
 * its environment before calling tools, checks requirements on demand,
 * auto-installs known packages on Termux (pkg), and otherwise fails
 * with install guidance the model (or user) can act on.
 */
export declare function binaryAvailable(name: string): boolean;
export interface EnsureResult {
    ok: boolean;
    installed?: boolean;
    message?: string;
}
/**
 * Ensure a binary is available. On Termux, known packages are
 * auto-installed once per binary per session; failures and unknown
 * binaries return guidance instead of a cryptic ENOENT deep inside
 * a tool handler.
 */
export declare function ensureBinary(name: string, isTermux: boolean): EnsureResult;
/** Requirements for a tool: declared plus category-implied (git category needs git). */
export declare function toolRequirements(tool: {
    requires?: string[];
    category?: string;
}): string[];
export declare function installedSummary(): {
    present: string[];
    missing: string[];
};
//# sourceMappingURL=availability.d.ts.map