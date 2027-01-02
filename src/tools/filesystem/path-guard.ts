import path from 'path';
import { tmpdir } from 'os';
import { fileURLToPath } from 'url';
import type { ToolContext } from '@codex-types/index';

/**
 * True containment test: `target` is `root` itself or lives beneath it,
 * judged by path.relative — unlike a startsWith prefix check, which also
 * matches sibling dirs sharing a prefix (e.g. /…/cod3x-code2 for cwd
 * /…/cod3x-code). Both paths are resolved first.
 */
export function isWithin(target: string, root: string): boolean {
  const absTarget = path.resolve(target);
  const absRoot = path.resolve(root);
  if (absTarget === absRoot) return true;
  const rel = path.relative(absRoot, absTarget);
  return rel !== '' && !rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel);
}

/**
 * Cod3x's own install tree. On Termux the running checkout lives under
 * $PREFIX/lib/cod3x, outside home; the model legitimately needs to audit
 * it when asked to review Cod3x itself. Resolve from this module's
 * location (<install>/dist/tools/filesystem/ or
 * <install>/src/tools/filesystem/) — process.cwd() is the user's project.
 */
export function cod3xInstallRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', '..', '..');
}

export function allowedRoots(context: ToolContext): string[] {
  const roots = [
    context.cwd,
    context.platform?.homeDir,
    process.env.TMPDIR || tmpdir(),
    cod3xInstallRoot(),
    ...((context.config?.permissions?.allowedPaths as string[] | undefined) || []),
  ].filter(Boolean) as string[];
  return [...new Set(roots.map((r) => path.resolve(r)))];
}

export function isAllowedPath(context: ToolContext, absolutePath: string): boolean {
  return allowedRoots(context).some((root) => isWithin(absolutePath, root));
}

export const outsideAllowedMessage = (p: string) =>
  `Security: Path ${p} is outside allowed directories (workspace, home, temp, Cod3x install, or an explicitly allowed path)`;

/**
 * Resolve a caller-supplied path against the workspace and reject it
 * when the result escapes the allowed roots. This is the single entry
 * point tools should use instead of open-coding resolve+check pairs.
 */
export function requireAllowedPath(
  context: ToolContext,
  value: string,
  baseDir: string = context.cwd,
): string {
  const resolved = path.resolve(baseDir, value);
  if (!isAllowedPath(context, resolved)) {
    throw new Error(outsideAllowedMessage(value));
  }
  return resolved;
}

/**
 * Validate a caller-supplied directory used as a process cwd. An
 * outside-root directory is a security error, not a silent cwd rewrite;
 * callers retain their own existence fallback for missing directories.
 */
export function requireAllowedCwd(
  context: ToolContext,
  value?: string,
): string {
  const requested = value ? path.resolve(context.cwd, value) : context.cwd;
  if (!value) return requested;
  if (!isAllowedPath(context, requested)) {
    throw new Error(outsideAllowedMessage(value));
  }
  return requested;
}
