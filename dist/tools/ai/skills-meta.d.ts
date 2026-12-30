import { ToolDefinition } from '@codex-types/index';
/**
 * Skill meta-tools: the lead discovers skills from the injected
 * catalog (system prompt), then loads ONE skill's full instructions
 * on demand with use_skill and follows them for that task phase.
 * list_skills is the honest fallback when nothing is loaded.
 */
export declare const useSkill: ToolDefinition;
export declare const listSkills: ToolDefinition;
declare const _default: ToolDefinition[];
export default _default;
//# sourceMappingURL=skills-meta.d.ts.map