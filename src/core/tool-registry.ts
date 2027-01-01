/**
 * ═══════════════════════════════════════════════════════════════
 * Enhanced Tool Registry - Cod3x Code v4.0
 * Developed by CodexHaven
 * 
 * 80+ tools across 14 categories with platform awareness
 * ═══════════════════════════════════════════════════════════════
 */

import fs from 'fs/promises';
import path from 'path';
import { homedir } from 'os';
import { ToolDefinition, ToolRegistry as IToolRegistry, ToolResult, ToolContext } from '@codex-types/index';
import { ensureBinary, toolRequirements } from '@tools/availability';

// ─── Filesystem Tools (13) ───
import * as readFile from '@tools/filesystem/read';
import * as writeFile from '@tools/filesystem/write';
import * as editFile from '@tools/filesystem/edit';
import * as listDirectory from '@tools/filesystem/ls';
import * as globSearch from '@tools/filesystem/glob';
import * as grepSearch from '@tools/filesystem/grep';
import * as findFiles from '@tools/filesystem/find';
import * as copyFile from '@tools/filesystem/cp';
import * as moveFile from '@tools/filesystem/mv';
import * as removeFile from '@tools/filesystem/rm';
import * as statFile from '@tools/filesystem/stat';
import * as readJSON from '@tools/filesystem/read-json';
import * as writeJSON from '@tools/filesystem/write-json';

// ─── Execution Tools (3) ───
import * as bash from '@tools/execution/bash';
import * as spawn from '@tools/execution/spawn';
import * as evalCode from '@tools/execution/eval';

// ─── Git Tools (9) ───
import * as gitStatus from '@tools/git/status';
import * as gitCommit from '@tools/git/commit';
import * as gitBranch from '@tools/git/branch';
import * as gitDiff from '@tools/git/diff';
import * as gitLog from '@tools/git/log';
import * as gitCheckout from '@tools/git/checkout';
import * as gitStash from '@tools/git/stash';
import * as gitMerge from '@tools/git/merge';
import * as gitRemote from '@tools/git/remote';
import * as gitClone from '@tools/git/clone';

// ─── Code Analysis Tools (8) ───
import * as analyzeCode from '@tools/code/analysis';
import * as lintCode from '@tools/code/lint';
import * as formatCode from '@tools/code/format';
import * as generateTests from '@tools/code/generate-tests';
import * as refactorCode from '@tools/code/refactor';
import * as countTokens from '@tools/code/count-tokens';
import * as extractImports from '@tools/code/extract-imports';
import * as findDeadCode from '@tools/code/find-dead-code';

// ─── Search Tools (3) ───
import * as searchCode from '@tools/search/search-code';
import * as semanticSearch from '@tools/search/semantic-search';
import * as fileSearch from '@tools/search/file-search';

// ─── Documentation Tools (3) ───
import * as generateDocs from '@tools/docs/generate-docs';
import * as updateChangelog from '@tools/docs/update-changelog';
import * as readmeGenerator from '@tools/docs/readme-generator';

// ─── Network Tools (4) ───
import * as fetchURL from '@tools/network/fetch';
import * as downloadFile from '@tools/network/download';
import * as webSearch from '@tools/network/web-search';
import * as obscuraFetch from '@tools/network/obscura';

// ─── Database Tools (2) ───
import * as dbQuery from '@tools/database/query';
import * as dbMigrate from '@tools/database/migrate';

// ─── Testing Tools (3) ───
import * as runTests from '@tools/testing/run-tests';
import * as coverageReport from '@tools/testing/coverage';
import * as snapshotTest from '@tools/testing/snapshot';

// ─── Utility Tools (7) ───
import * as compress from '@tools/utils/compress';
import * as decompress from '@tools/utils/decompress';
import * as calculateHash from '@tools/utils/hash';
import * as notebook from '@tools/utils/notebook';
import * as clipboard from '@tools/utils/clipboard';
import * as envManager from '@tools/utils/env';
import * as parseData from '@tools/utils/parse';

// ─── Project Tools (3) ───
import * as projectInfo from '@tools/project/info';
import * as projectDeps from '@tools/project/dependencies';
import * as projectScripts from '@tools/project/scripts';

// ─── AI Tools (3) ───
import * as think from '@tools/ai/think';
import * as complexPrompt from '@tools/ai/complex-prompt';
import * as multiStep from '@tools/ai/multi-step';
import * as askUser from '@tools/ai/ask-user';
import * as skillsMeta from '@tools/ai/skills-meta';

// ─── Browser Tools (5) ───
import * as browsePage from '@tools/browser/browse';
import * as scrapeContent from '@tools/browser/scrape';
import * as screenshotPage from '@tools/browser/screenshot';
import * as clickElement from '@tools/browser/click';
import * as fillForm from '@tools/browser/fill-form';

export class ToolRegistry implements IToolRegistry {
  private tools: Map<string, ToolDefinition> = new Map();
  private context: ToolContext;

  private permissionsLogPath: string;

  constructor() {
    // Determine log path: portable or standard
    this.permissionsLogPath = process.env.COD3X_HOME
      ? path.join(process.env.COD3X_HOME, 'logs', 'permissions.log')
      : path.join(process.cwd(), 'logs', 'permissions.log');

    const isLimitless = process.env.COD3X_LIMITLESS === '1';
    const isPortable = !!process.env.COD3X_PORTABLE_ROOT;

    // DANGEROUS tools that always require approval in portable mode
    const dangerousTools = ['bash', 'write_file', 'edit_file', 'remove_file'];

    this.context = {
      cwd: process.cwd(),
      permissions: {
        ask: async (request: { action: string; details?: Record<string, unknown> }) => {
          const toolName = request.details?.tool as string || '';

          // In portable mode, dangerous tools ALWAYS prompt regardless of LIMITLESS
          if (isPortable && dangerousTools.includes(toolName)) {
            await this.logPermission(toolName, false, 'portable-safety-override');
            return { granted: false, permanent: false, reason: `Portable mode safety: ${toolName} requires explicit approval` };
          }

          // In limitless mode, auto-grant
          if (isLimitless) {
            await this.logPermission(toolName, true, 'limitless-mode');
            return { granted: true, permanent: false };
          }

          // Default: require approval
          await this.logPermission(toolName, false, 'default');
          return { granted: false, permanent: false, reason: `Approval required for ${toolName}` };
        },
        check: async (action: string, details?: Record<string, unknown>) => {
          const toolName = details?.tool as string || action;

          // Portable mode: dangerous tools always denied by check
          if (isPortable && dangerousTools.includes(toolName)) {
            return false;
          }

          // Limitless mode: always allowed
          if (isLimitless) {
            return true;
          }

          return false;
        },
        addAutoApprove: () => {},
        addAutoDeny: () => {},
        clearCache: () => {},
      } as any,
      logger: {
        debug: () => {},
        info: () => {},
        warn: () => {},
        error: () => {},
        fatal: () => {},
        logRequest: () => {},
        logToolCall: () => {},
        logAIResponse: () => {},
        logAgentCall: () => {},
        logSwarmEvent: () => {},
      } as any,
      config: {
        permissions: { allowedPaths: [process.cwd()], blockedCommands: [], autoDenyPatterns: [], autoApprovePatterns: [] },
        limits: { maxOutputSize: 50000, maxFileSize: 10485760, maxSearchResults: 200 },
      } as any,
      platform: { type: 'unknown', isTermux: false, isWindows: false, isMobile: false, homeDir: process.env.HOME || process.env.USERPROFILE || '/tmp', shell: process.env.SHELL || '/bin/bash', supportsPuppeteer: true } as any,
      llm: {
        id: 'fallback',
        name: 'Fallback',
        models: [],
        chat: async () => 'LLM not configured',
        stream: async () => 'LLM not configured',
        countTokens: (text: string) => Math.ceil(text.length / 4),
        isAvailable: async () => false,
      } as any,
    };
  }

  /**
   * Log permission decisions to data/logs/permissions.log
   */
  private async logPermission(tool: string, granted: boolean, reason: string): Promise<void> {
    try {
      const logDir = path.dirname(this.permissionsLogPath);
      await fs.mkdir(logDir, { recursive: true });
      const entry = `[${new Date().toISOString()}] [PERMISSION] tool=${tool} granted=${granted} reason=${reason}\n`;
      await fs.appendFile(this.permissionsLogPath, entry);
    } catch {
      // Silent fail for logging
    }
  }

  /**
   * Check if a tool is dangerous and requires explicit approval in portable mode
   */
  private isDangerousTool(name: string): boolean {
    const dangerousTools = ['bash', 'write_file', 'edit_file', 'remove_file'];
    return dangerousTools.includes(name);
  }

  /**
   * Check if portable mode safety override applies
   */
  private requiresExplicitApproval(name: string): boolean {
    const isPortable = !!process.env.COD3X_PORTABLE_ROOT;
    if (!isPortable) return false;
    return this.isDangerousTool(name);
  }

  register(tool: ToolDefinition): void {
    this.tools.set(tool.name, tool);
  }

  unregister(name: string): void {
    this.tools.delete(name);
  }

  get(name: string): ToolDefinition | undefined {
    return this.tools.get(name);
  }

  list(): ToolDefinition[] {
    return Array.from(this.tools.values());
  }

  listByCategory(category: string): ToolDefinition[] {
    return this.list().filter((tool) => tool.category === category);
  }

  async execute(name: string, params: Record<string, unknown>): Promise<ToolResult> {
    const tool = this.tools.get(name);
    if (!tool) {
      return {
        success: false,
        output: '',
        error: `Unknown tool: ${name}. Available: ${this.list().map((t) => t.name).join(', ')}`,
      };
    }

    // Expand "~" in path-like params (chat loop did this for its own
    // calls; swarm agents and other paths did not, so "~/palscity"
    // resolved to "<cwd>/~/palscity" and agents wandered off to
    // whatever project was nearby). Central expansion fixes all paths.
    const PATH_KEYS = ['path', 'file', 'source', 'destination', 'output', 'cwd', 'directory', 'filePath', 'dir', 'target', 'root', 'workdir'];
    const homeDir = this.context.platform?.homeDir || homedir();
    for (const k of PATH_KEYS) {
      const v = (params as any)[k];
      if (typeof v === 'string' && (v === '~' || v.startsWith('~/'))) {
        (params as any)[k] = homeDir + v.slice(1);
      }
    }

    // Sandbox confinement: when COD3X_SANDBOX_ROOT is set (--sandbox),
    // write-shaped tools may not write outside the sandbox root.
    // Reads/listings of explicitly named paths remain allowed.
    const sandboxRoot = process.env.COD3X_SANDBOX_ROOT;
    const WRITE_TOOLS = ['write_file', 'write_json', 'edit_file', 'remove_file', 'move_file', 'copy_file'];
    if (sandboxRoot && WRITE_TOOLS.includes(name)) {
      const keysToCheck = PATH_KEYS.filter((k) => !(name === 'copy_file' && k === 'source'));
      for (const k of keysToCheck) {
        const v = (params as any)[k];
        if (typeof v === 'string' && v) {
          const resolved = path.resolve(this.context.cwd, v);
          if (!resolved.startsWith(sandboxRoot)) {
            await this.logPermission(name, false, 'sandbox-write');
            return {
              success: false,
              output: '',
              error: `Sandbox: refusing to write outside ${sandboxRoot}: ${v}. Work inside the sandbox, or restart without --sandbox if that path was intended.`,
            };
          }
        }
      }
    }

    // Check portable mode safety override for dangerous tools
    if (this.requiresExplicitApproval(name)) {
      await this.logPermission(name, false, 'portable-safety-check');
      // Return error requiring explicit user approval
      return {
        success: false,
        output: '',
        error: `SAFETY: ${name} requires explicit approval in portable mode. Set COD3X_LIMITLESS=1 to bypass (not recommended on untrusted machines).`,
      };
    }

    // Approval gate for tools flagged requiresApproval (bash, spawn,
    // eval_code, …). This used to test `!this.context.permissions.check` —
    // a function reference, always truthy — so the gate never fired and
    // those tools ran with no approval at all. Now it actually asks:
    // COD3X_LIMITLESS=1 auto-approves; tools the user previously chose
    // "Allow always" for (config.permissions.alwaysAllowTools, persisted
    // in config.local.json) skip the prompt; otherwise the interactive
    // askUser prompt offers Allow once / Allow always / Deny, falling
    // back to the permission check when no prompt is wired.
    if (tool.requiresApproval) {
      const isLimitless = process.env.COD3X_LIMITLESS === '1';
      const alwaysAllowed = ((this.context.config?.permissions as any)?.alwaysAllowTools || []).includes(name);
      if (!isLimitless && !alwaysAllowed) {
        let approved = false;
        if (typeof this.context.askUser === 'function') {
          const choice = await this.context.askUser(
            `Run ${name}?`,
            ['Allow once', 'Allow always', 'Deny'],
          ).catch(() => null);
          if (choice === 'Allow once') {
            approved = true;
          } else if (choice === 'Allow always') {
            approved = true;
            try {
              const perms: any = this.context.config.permissions;
              perms.alwaysAllowTools = perms.alwaysAllowTools || [];
              if (!perms.alwaysAllowTools.includes(name)) perms.alwaysAllowTools.push(name);
              this.context.permissions.addAutoApprove?.(`"tool":"${name}"`);
              // Persist across restarts (best-effort; CLI reads the same file).
              (globalThis as any).__cod3xPersistAlwaysAllow?.(perms.alwaysAllowTools);
            } catch { /* persistence is best-effort */ }
          }
        } else {
          approved = await this.context.permissions.check(name, { tool: name, params }).catch(() => false);
        }
        if (!approved) {
          await this.logPermission(name, false, 'requires-approval');
          return {
            success: false,
            output: '',
            error: `Tool ${name} requires approval and was denied. Choose "Allow once", "Allow always" (remembered across restarts), or "Deny" at the prompt; headless/agent runs need COD3X_LIMITLESS=1 or an auto-approve pattern.`,
          };
        }
        await this.logPermission(name, true, 'requires-approval-granted');
      }
    }

    // Environment requirements: verify external binaries before running,
    // auto-installing known ones on Termux; fail with install guidance
    // instead of a cryptic ENOENT from deep inside the handler.
    const requiredBins = toolRequirements(tool);
    const installedNow: string[] = [];
    if (requiredBins.length) {
      const problems: string[] = [];
      for (const bin of requiredBins) {
        const chk = ensureBinary(bin, this.context.platform?.isTermux === true);
        if (chk.ok && chk.installed) installedNow.push(bin);
        if (!chk.ok) problems.push(chk.message || `'${bin}' is missing`);
      }
      if (problems.length) {
        await this.logPermission(name, false, 'missing-requirements');
        return {
          success: false,
          output: '',
          error: `Tool '${name}' cannot run yet — missing environment requirements: ${problems.join(' ')}`,
        };
      }
    }

    await this.logPermission(name, true, 'executing');
    const result = await tool.handler(params, this.context);
    if (installedNow.length && typeof result.output === 'string') {
      result.output = `[environment: auto-installed ${installedNow.join(', ')}]\n` + result.output;
    }
    return result;
  }

  async loadDefaults(): Promise<void> {
    // Filesystem (13)
    this.register(readFile.definition);
    this.register(writeFile.definition);
    this.register(editFile.definition);
    this.register(listDirectory.definition);
    this.register(globSearch.definition);
    this.register(grepSearch.definition);
    this.register(findFiles.definition);
    this.register(copyFile.definition);
    this.register(moveFile.definition);
    this.register(removeFile.definition);
    this.register(statFile.definition);
    this.register(readJSON.definition);
    this.register(writeJSON.definition);

    // Execution (3)
    this.register(bash.definition);
    this.register(spawn.definition);
    this.register(evalCode.definition);

    // Git (10)
    this.register(gitStatus.definition);
    this.register(gitCommit.definition);
    this.register(gitBranch.definition);
    this.register(gitDiff.definition);
    this.register(gitLog.definition);
    this.register(gitCheckout.definition);
    this.register(gitStash.definition);
    this.register(gitMerge.definition);
    this.register(gitRemote.definition);
    this.register(gitClone.definition);

    // Code Analysis (8)
    this.register(analyzeCode.definition);
    this.register(lintCode.definition);
    this.register(formatCode.definition);
    this.register(generateTests.definition);
    this.register(refactorCode.definition);
    this.register(countTokens.definition);
    this.register(extractImports.definition);
    this.register(findDeadCode.definition);

    // Search (3)
    this.register(searchCode.definition);
    this.register(semanticSearch.definition);
    this.register(fileSearch.definition);

    // Documentation (3)
    this.register(generateDocs.definition);
    this.register(updateChangelog.definition);
    this.register(readmeGenerator.definition);

    // Network (3)
    this.register(fetchURL.definition);
    this.register(downloadFile.definition);
    this.register(webSearch.definition);

    // Database (2)
    this.register(dbQuery.definition);
    this.register(dbMigrate.definition);

    // Testing (3)
    this.register(runTests.definition);
    this.register(coverageReport.definition);
    this.register(snapshotTest.definition);

    // Utility (7)
    this.register(compress.definition);
    this.register(decompress.definition);
    this.register(calculateHash.definition);
    this.register(notebook.definition);
    this.register(clipboard.definition);
    this.register(envManager.definition);
    this.register(parseData.definition);

    // Project (3)
    this.register(projectInfo.definition);
    this.register(projectDeps.definition);
    this.register(projectScripts.definition);

    // AI (3 + skills meta)
    this.register(think.definition);
    this.register(complexPrompt.definition);
    this.register(multiStep.definition);
    this.register(askUser.definition);
    this.register(skillsMeta.useSkill);
    this.register(skillsMeta.listSkills);

    // Browser (6)
    this.register(browsePage.definition);
    this.register(scrapeContent.definition);
    this.register(screenshotPage.definition);
    this.register(clickElement.definition);
    this.register(fillForm.definition);
    this.register(obscuraFetch.definition);

  }

  getCount(): number {
    return this.tools.size;
  }

  setContext(context: ToolContext): void {
    this.context = context;
  }
}

export default ToolRegistry;
