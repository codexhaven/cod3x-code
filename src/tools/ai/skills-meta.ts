import { ToolDefinition } from '@codex-types/index';

/**
 * Skill meta-tools: the lead discovers skills from the injected
 * catalog (system prompt), then loads ONE skill's full instructions
 * on demand with use_skill and follows them for that task phase.
 * list_skills is the honest fallback when nothing is loaded.
 */
export const useSkill: ToolDefinition = {
  name: 'use_skill',
  description: 'Load a skill\'s full instructions into this turn and follow them. Call when a catalog skill clearly fits the task. Returns the skill body verbatim — apply it, then continue with normal tools.',
  category: 'skill',
  requiresApproval: false,
  parameters: [
    { name: 'name', type: 'string', description: 'Skill name from the catalog (exact)', required: true },
  ],
  handler: async (params, context): Promise<any> => {
    const name = String(params.name || '').trim();
    const skills = (context as any).skills as Record<string, { description: string; body: string; path: string }> | undefined;
    if (!skills || !Object.keys(skills).length) {
      return { success: false, output: '', error: 'No skills are loaded in this session (extensions.skills off, or none found under ~/.cod3x/skills or ./.cod3x/skills).' };
    }
    const hit = skills[name];
    if (!hit) {
      const names = Object.keys(skills).join(', ');
      return { success: false, output: '', error: `Unknown skill "${name}". Available: ${names}` };
    }
    return {
      success: true,
      output: `SKILL "${name}" (${hit.path}) — follow these instructions for this phase of the task:\n\n${hit.body}`,
      data: { name, path: hit.path },
    };
  },
};

export const listSkills: ToolDefinition = {
  name: 'list_skills',
  description: 'List loaded skills (name + description). Use when unsure which skill fits, or to confirm what is available before loading one with use_skill.',
  category: 'skill',
  requiresApproval: false,
  parameters: [],
  handler: async (_params, context): Promise<any> => {
    const skills = (context as any).skills as Record<string, { description: string; body: string; path: string }> | undefined;
    if (!skills || !Object.keys(skills).length) {
      return { success: true, output: 'No skills loaded. Add ~/.cod3x/skills/<name>/SKILL.md or ./.cod3x/skills/<name>/SKILL.md and restart.' };
    }
    const lines = Object.entries(skills).map(([n, s]) => `- ${n}: ${s.description} (${s.path})`);
    return { success: true, output: `Loaded skills (${lines.length}):\n${lines.join('\n')}` };
  },
};

export default [useSkill, listSkills];
