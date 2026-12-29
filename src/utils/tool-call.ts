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

/**
 * Salvage truncated params JSON: close any unterminated string and any
 * unclosed braces/brackets so JSON.parse can recover the payload the
 * model actually emitted (weak models routinely truncate long bash
 * commands mid-string). Returns '' when nothing salvageable remains.
 */
export function salvageTruncatedJson(fragment: string): string {
  const start = fragment.indexOf('{');
  if (start < 0) return '';
  const text = fragment.slice(start);
  let depthObj = 0;
  let depthArr = 0;
  let inStr = false;
  let esc = false;
  let lastComma = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (esc) { esc = false; continue; }
    if (c === '\\') { esc = true; continue; }
    if (c === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (c === '{') depthObj++;
    else if (c === '}') depthObj--;
    else if (c === '[') depthArr++;
    else if (c === ']') depthArr--;
    else if (c === ',') lastComma = i;
  }
  let salvaged = text;
  // Trailing escape at cut point would corrupt the closing quote.
  if (esc) salvaged = salvaged.slice(0, -1);
  if (inStr) salvaged += '"';
  // Drop a dangling ",key": or ",key" fragment left by the cut.
  salvaged = salvaged.replace(/,\s*"[^"]*"?\s*:?\s*$|=*$/, '');
  // Unclosed containers: close arrays, then objects, in the right order.
  salvaged += ']'.repeat(Math.max(0, depthArr)) + '}'.repeat(Math.max(0, depthObj));
  try {
    JSON.parse(salvaged);
    return salvaged;
  } catch {
    return '';
  }
}

/**
 * MAP-FIRST discipline (shared by the lead loop and worker loops):
 * before the FIRST tool call on a substantial prompt, the agent must
 * post a visible reconnaissance map. A prompt counts as substantial
 * when it likely needs evidence gathering (length, or study/review/
 * research/summarize/build/fix/examine verbs). Trivial prompts
 * (hi, thanks, who are you) never require a map.
 */
const SUBSTANTIAL_RE = /(review|research|summar|explain|examin|inspect|analy[sz]e|build|create|implement|refactor|debug|fix|study|evaluat|compare|investigat|audit|assess|describe|overview|report)/i;

export function promptNeedsMap(prompt: string): boolean {
  const t = (prompt || '').trim();
  if (t.length >= 80) return true;
  if (t.length >= 16 && SUBSTANTIAL_RE.test(t)) return true;
  // Multi-sentence prompts almost always carry multiple sub-asks.
  const sentences = t.split(/[.!?]+/).map((x) => x.trim()).filter(Boolean);
  return sentences.length >= 2 && t.length >= 40;
}

/** Does this narration read as a map? (contains a plan/map/step marker) */
export function looksLikeMap(narration: string): boolean {
  const t = narration || '';
  return /(^|\n)\s*(map|plan|recon|steps?|sub-?asks?|evidence|approach|sequence)\b/i.test(t)
    || /(?:^|\n)\s*(?:1\.|-|•|\* )\s+\S+/.test(t) && /(?:first|then|next|finally|step)/i.test(t);
}

export function extractFirstToolCall(response: string): ExtractedToolCall | null {
  const m = response.match(TOOL_OPEN);
  if (!m || m.index === undefined) return null;
  const nameToken = m[1].replace(/<[^>]*>/g, ' ').match(/[\w][\w-]*/);
  const name = nameToken ? nameToken[0] : '';
  const afterOpen = m.index + m[0].length;
  const paramsMatch = response.slice(m.index).match(PARAMS_OPEN);
  const paramsFrom = paramsMatch ? m.index + (paramsMatch.index ?? 0) + paramsMatch[0].length : afterOpen;
  let { json, end } = paramsFrom >= 0 ? balancedJson(response, paramsFrom) : { json: '', end: -1 };
  const salvaged = !json && paramsFrom >= 0 ? salvageTruncatedJson(response.slice(paramsFrom)) : '';
  if (salvaged) {
    json = salvaged;
    end = response.length;
  }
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
