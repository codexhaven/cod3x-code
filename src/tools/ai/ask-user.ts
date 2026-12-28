import { ToolDefinition } from '@codex-types/index';

/**
 * ask_user — interactive clarification. When the path genuinely needs
 * the user's decision (ambiguous target, competing routes, missing
 * input), the model calls this with a concrete question + options;
 * the TUI pauses the turn, shows the options, and returns the user's
 * pick as the tool result so work continues with that decision as
 * evidence instead of guessing.
 */
export const definition: ToolDefinition = {
  name: 'ask_user',
  description: 'Ask the USER a clarifying question with concrete options and wait for their choice (tap an option, press its number, or type a free-form answer). Use ONLY when the path is genuinely ambiguous (which target/file/repo/approach?) or information is missing — not for routine progress. Options: 2-4 short labels, most sensible first. The returned answer IS the decision: act on it immediately, never re-ask in prose.',
  category: 'ai',
  requiresApproval: false,
  parameters: [
    { name: 'question', type: 'string', description: 'The clarifying question, short and specific', required: true },
    { name: 'options', type: 'array', description: '2-4 concrete options (strings). The user may also type a free-form answer instead of picking.', required: true },
  ],
  handler: async (params, context): Promise<any> => {
    const question = String(params.question || '').trim();
    const rawOptions = Array.isArray(params.options) ? params.options.map((o) => String(o).trim()).filter(Boolean) : [];
    const options = rawOptions.slice(0, 4);
    if (!question) return { success: false, output: '', error: 'ask_user requires a question' };
    if (options.length < 2) return { success: false, output: '', error: 'ask_user requires at least 2 options (give concrete alternatives)' };
    if (typeof context.askUser !== 'function') {
      return { success: false, output: '', error: `No interactive prompt available in this context (non-interactive run). Question was: ${question} Options: ${options.join(' | ')}. Proceed with the most sensible option or report blocked — do not pretend the user answered.` };
    }
    const answer = await context.askUser(question, options);
    if (answer === null) {
      return { success: false, output: '', error: `User dismissed the question "${question}" without choosing (options were: ${options.join(' | ')}). Choose the most sensible option yourself and continue, or report blocked.` };
    }
    return {
      success: true,
      output: `User answered "${question}" with: ${answer}`,
      data: { question, options, answer },
    };
  },
};

export default definition;
