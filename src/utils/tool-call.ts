/**
 * Tolerant <cod3x-tool> parsing shared by the chat loop and swarm agents.
 *
 * Weak models mangle the markup in predictable ways: typo'd closing tags
 * (`</cod32x-tool>`), missing closers, or two calls fused into one
 * response. The strict paired regex then captured a garbage "tool name"
 * spanning both calls and sprayed raw markup into the transcript. This
 * extractor instead: finds the first tool-open (typo-tolerant), takes the
 * first identifier token as the name, and pulls the params JSON out with
 * a balanced-brace scan — salvaging the first call cleanly.
 */
export interface ExtractedToolCall {
  /** Raw matched call text (for feeding back to the model). */
  raw: string;
  /** Cleaned tool name (first identifier token), '' if none found. */
  name: string;
  /** Balanced {...} params JSON, '' if none found (caller JSON.parse throws -> retry hint). */
  paramsJson: string;
}

const TOOL_OPEN = /<cod3\d?x-tool>([\s\S]*?)(?:<\/cod3\d?x-tool>|<cod3\d?x-params>|$)/;
const PARAMS_OPEN = /<cod3\d?x-params>/;

function balancedJson(text: string, from: number): { json: string; end: number } {
  const start = text.indexOf('{', from);
  if (start < 0) return { json: '', end: -1 };
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (esc) { esc = false; continue; }
    if (c === '\\') { esc = true; continue; }
    if (c === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) return { json: text.slice(start, i + 1), end: i + 1 };
    }
  }
  return { json: '', end: -1 };
}

export function extractFirstToolCall(response: string): ExtractedToolCall | null {
  const m = response.match(TOOL_OPEN);
  if (!m || m.index === undefined) return null;
  const nameToken = m[1].replace(/<[^>]*>/g, ' ').match(/[\w][\w-]*/);
  const name = nameToken ? nameToken[0] : '';
  const afterOpen = m.index + m[0].length;
  const paramsMatch = response.slice(m.index).match(PARAMS_OPEN);
  const paramsFrom = paramsMatch ? m.index + (paramsMatch.index ?? 0) + paramsMatch[0].length : afterOpen;
  const { json, end } = paramsFrom >= 0 ? balancedJson(response, paramsFrom) : { json: '', end: -1 };
  const rawEnd = end > 0 ? end : Math.min(response.length, m.index + Math.max(m[0].length, paramsFrom - m.index) + 200);
  return {
    raw: response.slice(m.index, rawEnd),
    name,
    paramsJson: json,
  };
}

/** Remove tool-call markup (complete, orphaned, typo'd variants) for display. */
export function stripToolCallMarkup(text: string): string {
  let s = text
    .replace(/<cod3\d?x-tool>[\s\S]*?<\/cod3\d?x-tool>\s*<cod3\d?x-params>[\s\S]*?(?:<\/cod3\d?x-params>|$)/g, '');
  s = s.replace(/<cod3\d?x-params>[\s\S]*?(?:<\/cod3\d?x-params>|$)/g, '');
  s = s.replace(/<\/?cod3\d?x-(?:tool|params)>/g, '');
  const idx = s.search(/<cod3\d?x-tool>/);
  if (idx >= 0) s = s.slice(0, idx);
  return s;
}
