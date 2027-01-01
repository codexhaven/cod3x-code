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
import { ensureBinary, toolRequirements } from '../tools/availability.js';
// ─── Filesystem Tools (13) ───
import * as readFile from '../tools/filesystem/read.js';
import * as writeFile from '../tools/filesystem/write.js';
import * as editFile from '../tools/filesystem/edit.js';
import * as listDirectory from '../tools/filesystem/ls.js';
import * as globSearch from '../tools/filesystem/glob.js';
import * as grepSearch from '../tools/filesystem/grep.js';
import * as findFiles from '../tools/filesystem/find.js';
import * as copyFile from '../tools/filesystem/cp.js';
import * as moveFile from '../tools/filesystem/mv.js';
import * as removeFile from '../tools/filesystem/rm.js';
import * as statFile from '../tools/filesystem/stat.js';
import * as readJSON from '../tools/filesystem/read-json.js';
import * as writeJSON from '../tools/filesystem/write-json.js';
// ─── Execution Tools (3) ───
import * as bash from '../tools/execution/bash.js';
import * as spawn from '../tools/execution/spawn.js';
import * as evalCode from '../tools/execution/eval.js';
// ─── Git Tools (9) ───
import * as gitStatus from '../tools/git/status.js';
import * as gitCommit from '../tools/git/commit.js';
import * as gitBranch from '../tools/git/branch.js';
import * as gitDiff from '../tools/git/diff.js';
import * as gitLog from '../tools/git/log.js';
import * as gitCheckout from '../tools/git/checkout.js';
import * as gitStash from '../tools/git/stash.js';
import * as gitMerge from '../tools/git/merge.js';
import * as gitRemote from '../tools/git/remote.js';
import * as gitClone from '../tools/git/clone.js';
// ─── Code Analysis Tools (8) ───
import * as analyzeCode from '../tools/code/analysis.js';
import * as lintCode from '../tools/code/lint.js';
import * as formatCode from '../tools/code/format.js';
import * as generateTests from '../tools/code/generate-tests.js';
import * as refactorCode from '../tools/code/refactor.js';
import * as countTokens from '../tools/code/count-tokens.js';
import * as extractImports from '../tools/code/extract-imports.js';
import * as findDeadCode from '../tools/code/find-dead-code.js';
// ─── Search Tools (3) ───
import * as searchCode from '../tools/search/search-code.js';
import * as semanticSearch from '../tools/search/semantic-search.js';
import * as fileSearch from '../tools/search/file-search.js';
// ─── Documentation Tools (3) ───
import * as generateDocs from '../tools/docs/generate-docs.js';
import * as updateChangelog from '../tools/docs/update-changelog.js';
import * as readmeGenerator from '../tools/docs/readme-generator.js';
// ─── Network Tools (4) ───
import * as fetchURL from '../tools/network/fetch.js';
import * as downloadFile from '../tools/network/download.js';
import * as webSearch from '../tools/network/web-search.js';
import * as obscuraFetch from '../tools/network/obscura.js';
// ─── Database Tools (2) ───
import * as dbQuery from '../tools/database/query.js';
import * as dbMigrate from '../tools/database/migrate.js';
// ─── Testing Tools (3) ───
import * as runTests from '../tools/testing/run-tests.js';
import * as coverageReport from '../tools/testing/coverage.js';
import * as snapshotTest from '../tools/testing/snapshot.js';
// ─── Utility Tools (7) ───
import * as compress from '../tools/utils/compress.js';
import * as decompress from '../tools/utils/decompress.js';
import * as calculateHash from '../tools/utils/hash.js';
import * as notebook from '../tools/utils/notebook.js';
import * as clipboard from '../tools/utils/clipboard.js';
import * as envManager from '../tools/utils/env.js';
import * as parseData from '../tools/utils/parse.js';
// ─── Project Tools (3) ───
import * as projectInfo from '../tools/project/info.js';
import * as projectDeps from '../tools/project/dependencies.js';
import * as projectScripts from '../tools/project/scripts.js';
// ─── AI Tools (3) ───
import * as think from '../tools/ai/think.js';
import * as complexPrompt from '../tools/ai/complex-prompt.js';
import * as multiStep from '../tools/ai/multi-step.js';
import * as askUser from '../tools/ai/ask-user.js';
import * as skillsMeta from '../tools/ai/skills-meta.js';
// ─── Browser Tools (5) ───
import * as browsePage from '../tools/browser/browse.js';
import * as scrapeContent from '../tools/browser/scrape.js';
import * as screenshotPage from '../tools/browser/screenshot.js';
import * as clickElement from '../tools/browser/click.js';
import * as fillForm from '../tools/browser/fill-form.js';
export class ToolRegistry {
    tools = new Map();
    context;
    permissionsLogPath;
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
                ask: async (request) => {
                    const toolName = request.details?.tool || '';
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
                check: async (action, details) => {
                    const toolName = details?.tool || action;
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
                addAutoApprove: () => { },
                addAutoDeny: () => { },
                clearCache: () => { },
            },
            logger: {
                debug: () => { },
                info: () => { },
                warn: () => { },
                error: () => { },
                fatal: () => { },
                logRequest: () => { },
                logToolCall: () => { },
                logAIResponse: () => { },
                logAgentCall: () => { },
                logSwarmEvent: () => { },
            },
            config: {
                permissions: { allowedPaths: [process.cwd()], blockedCommands: [], autoDenyPatterns: [], autoApprovePatterns: [] },
                limits: { maxOutputSize: 50000, maxFileSize: 10485760, maxSearchResults: 200 },
            },
            platform: { type: 'unknown', isTermux: false, isWindows: false, isMobile: false, homeDir: process.env.HOME || process.env.USERPROFILE || '/tmp', shell: process.env.SHELL || '/bin/bash', supportsPuppeteer: true },
            llm: {
                id: 'fallback',
                name: 'Fallback',
                models: [],
                chat: async () => 'LLM not configured',
                stream: async () => 'LLM not configured',
                countTokens: (text) => Math.ceil(text.length / 4),
                isAvailable: async () => false,
            },
        };
    }
    /**
     * Log permission decisions to data/logs/permissions.log
     */
    async logPermission(tool, granted, reason) {
        try {
            const logDir = path.dirname(this.permissionsLogPath);
            await fs.mkdir(logDir, { recursive: true });
            const entry = `[${new Date().toISOString()}] [PERMISSION] tool=${tool} granted=${granted} reason=${reason}\n`;
            await fs.appendFile(this.permissionsLogPath, entry);
        }
        catch {
            // Silent fail for logging
        }
    }
    /**
     * Check if a tool is dangerous and requires explicit approval in portable mode
     */
    isDangerousTool(name) {
        const dangerousTools = ['bash', 'write_file', 'edit_file', 'remove_file'];
        return dangerousTools.includes(name);
    }
    /**
     * Check if portable mode safety override applies
     */
    requiresExplicitApproval(name) {
        const isPortable = !!process.env.COD3X_PORTABLE_ROOT;
        if (!isPortable)
            return false;
        return this.isDangerousTool(name);
    }
    register(tool) {
        this.tools.set(tool.name, tool);
    }
    unregister(name) {
        this.tools.delete(name);
    }
    get(name) {
        return this.tools.get(name);
    }
    list() {
        return Array.from(this.tools.values());
    }
    listByCategory(category) {
        return this.list().filter((tool) => tool.category === category);
    }
    async execute(name, params) {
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
            const v = params[k];
            if (typeof v === 'string' && (v === '~' || v.startsWith('~/'))) {
                params[k] = homeDir + v.slice(1);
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
                const v = params[k];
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
            const alwaysAllowed = (this.context.config?.permissions?.alwaysAllowTools || []).includes(name);
            if (!isLimitless && !alwaysAllowed) {
                let approved = false;
                if (typeof this.context.askUser === 'function') {
                    const choice = await this.context.askUser(`Run ${name}?`, ['Allow once', 'Allow always', 'Deny']).catch(() => null);
                    if (choice === 'Allow once') {
                        approved = true;
                    }
                    else if (choice === 'Allow always') {
                        approved = true;
                        try {
                            const perms = this.context.config.permissions;
                            perms.alwaysAllowTools = perms.alwaysAllowTools || [];
                            if (!perms.alwaysAllowTools.includes(name))
                                perms.alwaysAllowTools.push(name);
                            this.context.permissions.addAutoApprove?.(`"tool":"${name}"`);
                            // Persist across restarts (best-effort; CLI reads the same file).
                            globalThis.__cod3xPersistAlwaysAllow?.(perms.alwaysAllowTools);
                        }
                        catch { /* persistence is best-effort */ }
                    }
                }
                else {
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
        const installedNow = [];
        if (requiredBins.length) {
            const problems = [];
            for (const bin of requiredBins) {
                const chk = ensureBinary(bin, this.context.platform?.isTermux === true);
                if (chk.ok && chk.installed)
                    installedNow.push(bin);
                if (!chk.ok)
                    problems.push(chk.message || `'${bin}' is missing`);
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
    async loadDefaults() {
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
    getCount() {
        return this.tools.size;
    }
    setContext(context) {
        this.context = context;
    }
}
export default ToolRegistry;
//# sourceMappingURL=tool-registry.js.map