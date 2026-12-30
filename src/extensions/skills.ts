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

import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import os from 'os';
import type { SkillInfo } from '@codex-types/index';

export interface SkillDirs { userDir: string; projectDir: string; extraDirs: string[] }

export function skillSearchDirs(cwd: string, extraPaths: string[] = []): { dir: string; source: SkillInfo['source'] }[] {
  const home = os.homedir();
  const dirs: { dir: string; source: SkillInfo['source'] }[] = [
    { dir: path.join(cwd, '.cod3x', 'skills'), source: 'project' },
    { dir: path.join(home, '.cod3x', 'skills'), source: 'user' },
  ];
  for (const raw of extraPaths) {
    const expanded = raw.startsWith('~/') ? path.join(home, raw.slice(2)) : path.isAbsolute(raw) ? raw : path.resolve(cwd, raw);
    dirs.push({ dir: expanded, source: 'extra' });
  }
  return dirs;
}

export function parseSkillMarkdown(content: string, fallbackName: string): { name: string; description: string; body: string } {
  let name = fallbackName;
  let description = '';
  let body = content.trim();
  const fm = body.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (fm) {
    for (const line of fm[1].split(/\r?\n/)) {
      const m = line.match(/^(name|description)\s*:\s*(.+)$/);
      if (!m) continue;
      if (m[1] === 'name') name = m[2].trim() || name;
      if (m[1] === 'description') description = m[2].trim();
    }
    body = body.slice(fm[0].length).trim();
  }
  if (!description) {
    const firstLine = body.split(/\r?\n/).map((l) => l.trim()).find((l) => l && !l.startsWith('#'));
    description = (firstLine || name).slice(0, 200);
  }
  return { name, description, body };
}

export async function loadSkills(cwd: string, extraPaths: string[] = []): Promise<SkillInfo[]> {
  const byName = new Map<string, SkillInfo>();
  for (const { dir, source } of skillSearchDirs(cwd, extraPaths)) {
    let entries: string[] = [];
    try { entries = await fs.readdir(dir); } catch { continue; }
    for (const entry of entries.sort()) {
      const dirPath = path.join(dir, entry);
      let isDir = false;
      try { isDir = (await fs.stat(dirPath)).isDirectory(); } catch { continue; }
      if (!isDir) continue;
      const skillFile = path.join(dirPath, 'SKILL.md');
      if (!fsSync.existsSync(skillFile)) continue;
      try {
        const raw = await fs.readFile(skillFile, 'utf-8');
        const parsed = parseSkillMarkdown(raw, entry);
        if (!byName.has(parsed.name)) {
          byName.set(parsed.name, { name: parsed.name, description: parsed.description, body: parsed.body, path: skillFile, source });
        }
      } catch { /* unreadable skill: skip, never crash startup */ }
    }
  }
  return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function skillsCatalog(skills: SkillInfo[]): string {
  if (!skills.length) return '';
  const lines = skills.map((s) => `- ${s.name}: ${s.description} (load with use_skill)`);
  return `Available skills (load the full instructions with the use_skill tool when one fits the task):\n${lines.join('\n')}`;
}

export function skillsToContextMap(skills: SkillInfo[]): Record<string, { description: string; body: string; path: string }> {
  const out: Record<string, { description: string; body: string; path: string }> = {};
  for (const s of skills) out[s.name] = { description: s.description, body: s.body, path: s.path };
  return out;
}
