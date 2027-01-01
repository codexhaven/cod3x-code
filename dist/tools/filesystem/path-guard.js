import path from 'path';
import { tmpdir } from 'os';
/**
 * True containment test: `target` is `root` itself or lives beneath it,
 * judged by path.relative — unlike a startsWith prefix check, which also
 * matches sibling dirs sharing a prefix (e.g. /…/cod3x-code2 for cwd
 * /…/cod3x-code). Both paths are resolved first.
 */
export function isWithin(target, root) {
    const absTarget = path.resolve(target);
    const absRoot = path.resolve(root);
    if (absTarget === absRoot)
        return true;
    const rel = path.relative(absRoot, absTarget);
    return rel !== '' && !rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel);
}
/**
 * Roots a filesystem tool may touch: workspace, home, temp, and any
 * explicitly allowed paths. Explicitly NAMED paths outside these are
 * refused — the tools must not silently escape the workspace via ../
 * or absolute paths.
 */
export function allowedRoots(context) {
    const roots = [
        context.cwd,
        context.platform?.homeDir,
        process.env.TMPDIR || tmpdir(),
        ...(context.config?.permissions?.allowedPaths || []),
    ].filter(Boolean);
    return [...new Set(roots.map((r) => path.resolve(r)))];
}
export function isAllowedPath(context, absolutePath) {
    return allowedRoots(context).some((root) => isWithin(absolutePath, root));
}
export const outsideAllowedMessage = (p) => `Security: Path ${p} is outside allowed directories (workspace, home, temp, or an explicitly allowed path)`;
//# sourceMappingURL=path-guard.js.map