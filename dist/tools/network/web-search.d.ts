/**
 * ═══════════════════════════════════════════════════════════════
 * Web Search Tool - Cod3x Code v4.0 by CodexHaven
 *
 * Sources, in order:
 * 1. GitHub API directly when the query names a repo (owner/repo)
 *    or explicitly asks about GitHub (search/repositories)
 * 2. DuckDuckGo lite (the html.duckduckgo.com endpoint now answers
 *    bots with a 202 challenge page containing zero results)
 * 3. DuckDuckGo html (legacy parser, kept as fallback)
 * Failure to find anything is reported as a failure (success:false
 * with the attempted sources) — never as a successful empty result.
 * ═══════════════════════════════════════════════════════════════
 */
import { ToolDefinition } from '@codex-types/index';
export declare const definition: ToolDefinition;
export default definition;
//# sourceMappingURL=web-search.d.ts.map