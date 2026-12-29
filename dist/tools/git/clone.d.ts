import { ToolDefinition } from '@codex-types/index';
/**
 * git_clone — fetch a remote repository properly.
 *
 * Screenshot failure: the lead hand-rolled `cd <dir> && git fetch`
 * in bash against a directory that was not a clone (or did not
 * exist), got silent empty stderr, and looped. This tool does the
 * job deterministically: clone when the target is absent, fetch +
 * fast-forward when it already is a repo, and always reports the
 * real stderr + the resolved local path.
 */
export declare const definition: ToolDefinition;
export default definition;
//# sourceMappingURL=clone.d.ts.map