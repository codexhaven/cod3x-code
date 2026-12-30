/**
 * Skills — markdown instruction packs the model loads ON DEMAND.
 *
 * Locations (first wins on name conflict, project overrides user):
 *   <cwd>/.cod3x/skills/<name>/SKILL.md   (project)
 *   ~/.cod3x/skills/<name>/SKILL.md       (user)
 *   config.extensions.paths[]             (extra dirs)
 *
 * A SKILL.md may start with tiny front-matter:
 *   ---
 *   name: my-skill
 *   description: One line the lead sees in the catalog.
 *   ---
 * Body is returned verbatim by the use_skill tool when the lead
 * decides the skill fits the task. The catalog (name + description)
 * is injected into every system prompt so the model knows what exists;
 * bodies stay out of context until loaded.
 */
import type { SkillInfo } from '@codex-types/index';
export interface SkillDirs {
    userDir: string;
    projectDir: string;
    extraDirs: string[];
}
export declare function skillSearchDirs(cwd: string, extraPaths?: string[]): {
    dir: string;
    source: SkillInfo['source'];
}[];
export declare function parseSkillMarkdown(content: string, fallbackName: string): {
    name: string;
    description: string;
    body: string;
};
export declare function loadSkills(cwd: string, extraPaths?: string[]): Promise<SkillInfo[]>;
export declare function skillsCatalog(skills: SkillInfo[]): string;
export declare function skillsToContextMap(skills: SkillInfo[]): Record<string, {
    description: string;
    body: string;
    path: string;
}>;
//# sourceMappingURL=skills.d.ts.map