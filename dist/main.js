#!/usr/bin/env node
import { jsx as _jsx } from "react/jsx-runtime";
/**
 * ═══════════════════════════════════════════════════════════════
 * Cod3x Code v4.0 - Main Entry Point
 * Developed by CodexHaven - https://github.com/codexhaven/cod3x-code
 *
 * The Open-Source Claude Code Alternative
 * Production-ready AI coding assistant with swarm agents,
 * 80+ tools, multi-platform support, and browser capabilities.
 *
 * PORTABLE MODE: If a data/ directory exists alongside the executable,
 * all configs, logs, caches, and memory are redirected there.
 * ═══════════════════════════════════════════════════════════════
 */
// ─── PORTABLE MODE BOOTSTRAP (must be first) ───
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import os from 'os';
// Detect portable mode by checking for data/ directory
const exeDir = path.dirname(fileURLToPath(import.meta.url));
const portableData = path.resolve(exeDir, '..', 'data');
try {
    if (fs.existsSync(portableData)) {
        process.env.COD3X_PORTABLE_ROOT = path.resolve(exeDir, '..');
        process.env.XDG_CONFIG_HOME = path.join(portableData, 'config');
        process.env.XDG_DATA_HOME = portableData;
        process.env.COD3X_HOME = portableData;
        process.env.HOME = portableData; // Prevents ~ expansion to host home
        process.env.USERPROFILE = portableData; // Windows
        process.env.TMPDIR = path.join(portableData, 'tmp');
        process.env.TEMP = path.join(portableData, 'tmp');
        process.env.TMP = path.join(portableData, 'tmp');
        process.env.NPM_CONFIG_CACHE = path.join(portableData, 'npm-cache');
        process.env.NPM_CONFIG_PREFIX = path.resolve(exeDir, '..', 'engine');
        // Ensure dirs exist
        fs.mkdirSync(path.join(portableData, 'config'), { recursive: true });
        fs.mkdirSync(path.join(portableData, 'memory'), { recursive: true });
        fs.mkdirSync(path.join(portableData, 'logs'), { recursive: true });
        fs.mkdirSync(path.join(portableData, 'tmp'), { recursive: true });
    }
}
catch { /* standard mode */ }
// ─── Load environment variables from portable or standard location ───
import dotenv from 'dotenv';
const envPath = process.env.COD3X_HOME
    ? path.join(process.env.COD3X_HOME, 'config', 'ai_settings.env')
    : path.join(os.homedir(), '.cod3x', 'ai_settings.env');
dotenv.config({ path: envPath });
import { render } from 'ink';
import { Command } from 'commander';
import chalk from 'chalk';
import { Cod3xApp } from './core/app.js';
import { ConfigLoader } from './config/loader.js';
import { ToolRegistry } from './core/tool-registry.js';
import { AgentOrchestrator } from './agents/orchestrator.js';
import { MCPManager } from './mcp/manager.js';
import { ConversationMemory } from './memory/conversation.js';
import { Logger } from './utils/logger.js';
import { PermissionManager } from './utils/permissions.js';
import { FileIndex } from './context/file-index.js';
import { PlatformDetector } from './platform/detector.js';
import { LLMProviderFactory } from './llm/provider.js';
import { createAgentToolDefinitions } from './tools/ai/agents.js';
import { bootExtensions } from './extensions/load.js';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
/**
 * Host the interactive TUI in the alternate screen: the tab bar stays
 * pinned at the top for the whole session (no inline anchoring below
 * the shell prompt, no frame fragments/tabs repeated in scrollback),
 * and the previous screen is restored on exit. SIGKILL cannot run the
 * restore handler (true for any app); `reset` recovers that case.
 */
let altScreenEnabled = false;
function enableAltScreen() {
    if (altScreenEnabled || !process.stdout.isTTY)
        return;
    altScreenEnabled = true;
    // Enter alt screen + enable SGR mouse reporting (wheel/swipe scrolling)
    process.stdout.write('\x1b[?1049h\x1b[2J\x1b[H\x1b[?1000h\x1b[?1002l\x1b[?1003l\x1b[?1006h\x1b[?2004h');
    const disableMouse = () => { try {
        process.stdout.write('\x1b[?2004l\x1b[?1006l\x1b[?1003l\x1b[?1002l\x1b[?1000l');
    }
    catch { /* ignore */ } };
    process.on('SIGINT', () => { disableMouse(); process.exit(130); });
    process.on('SIGTERM', () => { disableMouse(); process.exit(143); });
    process.on('exit', () => {
        try {
            process.stdout.write('\x1b[?2004l\x1b[?1006l\x1b[?1003l\x1b[?1002l\x1b[?1000l\x1b[?1049l');
        }
        catch { /* ignore */ }
    });
}
/**
 * Sandbox workspace (--sandbox [dir] / COD3X_SANDBOX): chdir into a
 * dedicated workspace before config load so the chat loop, swarm
 * agents and every relative tool path resolve inside it. The tool
 * registry additionally refuses writes outside the sandbox root
 * (reads of explicitly named paths remain allowed). This is
 * workspace confinement for agent behaviour, not OS-level isolation.
 */
function applySandbox(dirArg) {
    const raw = dirArg ?? process.env.COD3X_SANDBOX;
    if (raw === undefined)
        return;
    const root = (raw === true || raw === '1' || raw === '')
        ? path.join(os.homedir(), '.cod3x', 'workspace')
        : path.resolve(String(raw));
    try {
        fs.mkdirSync(root, { recursive: true });
        process.chdir(root);
        process.env.COD3X_SANDBOX_ROOT = root;
    }
    catch { /* fall back to current directory */ }
}
const program = new Command();
program
    .name('cod3x')
    .description('Cod3x Code v4.0 by CodexHaven - AI coding assistant with 80+ tools, swarm agents, and multi-platform support')
    .version('4.0.0');
// ═══ Interactive Mode (Default) ═══
program
    .command('chat', { isDefault: true })
    .description('Start interactive chat session (default)')
    .option('-m, --model <model>', 'LLM model to use')
    .option('-p, --provider <provider>', 'LLM provider')
    .option('-t, --temperature <temp>', 'Temperature', parseFloat)
    .option('--no-stream', 'Disable streaming')
    .option('--sandbox [dir]', 'Run inside a sandbox workspace (default ~/.cod3x/workspace; or set COD3X_SANDBOX)')
    .option('-s, --session <sessionId>', 'Resume a specific session ID')
    .action(async (options) => {
    try {
        const platformDetector = PlatformDetector.getInstance();
        const platformInfo = await platformDetector.detect();
        platformDetector.applyEnvironment(platformInfo);
        applySandbox(options.sandbox);
        const configLoader = new ConfigLoader();
        const config = await configLoader.load();
        if (options.model)
            config.ai.model = options.model;
        if (options.provider)
            config.ai.provider = (options.provider === 'opencode-proxy' ? 'opencode-local' : options.provider);
        if (options.temperature !== undefined)
            config.ai.temperature = options.temperature;
        if (options.stream === false)
            config.features.streaming = false;
        // Persisted sandbox ([Settings] toggle saved to config.local.json)
        // applies when no --sandbox flag / COD3X_SANDBOX was given this run.
        if (!process.env.COD3X_SANDBOX_ROOT) {
            const persisted = configLoader.persistedSandbox();
            if (persisted)
                applySandbox(persisted.root);
        }
        // Interactive TUI: logger must not write to stdout (it shifts the
        // Ink frame down and interleaves with redraws). File log still kept.
        config.logging.console = false;
        const logger = new Logger(config.logging);
        const permissions = new PermissionManager(config.permissions);
        const fileIndex = new FileIndex();
        const toolRegistry = new ToolRegistry();
        const memory = new ConversationMemory();
        const mcpManager = new MCPManager(config.mcp);
        const llmFactory = new LLMProviderFactory(config, logger);
        const agentOrchestrator = new AgentOrchestrator(config.agents, llmFactory, logger, toolRegistry);
        // Initialize swarm if enabled
        if (config.features.swarmAgents) {
            agentOrchestrator.initializeSwarm(config.swarm);
        }
        await logger.initialize();
        await fileIndex.build(process.cwd(), config.context);
        await toolRegistry.loadDefaults();
        // Central dispatch: the 14 agents + swarm join the same tool list
        // the model picks from (run_agent / run_swarm). No separate modes.
        for (const def of createAgentToolDefinitions(agentOrchestrator)) {
            toolRegistry.register(def);
        }
        // Extensions: skills catalog + plugin tools + MCP servers, all in
        // the SAME central registry (bootExtensions fails soft per item).
        const extensions = await bootExtensions({
            cwd: process.cwd(),
            extensions: config.extensions,
            mcpEnabled: config.mcp.enabled,
            mcpManager,
            toolRegistry,
            log: (m) => logger.info(m),
        });
        // Handle session resume if specified
        if (options.session) {
            const loaded = await memory.loadSession(options.session);
            if (!loaded) {
                console.error(chalk.yellow(`⚠ Session ${options.session} not found. Starting fresh session.`));
            }
        }
        else {
            await memory.load();
        }
        // Check LLM availability
        const availability = await llmFactory.checkAvailability();
        const availableProviders = availability.filter(a => a.available);
        if (availableProviders.length === 0) {
            console.log(chalk.yellow('\n⚠️  No LLM providers available!'));
            console.log(chalk.gray('The default free lane is /provider opencode-local (no key; binary auto-provisions).'));
            console.log(chalk.gray('Or point the custom provider at any OpenAI-compatible endpoint:'));
            console.log(chalk.cyan('  export COD3X_PROVIDER=custom'));
            console.log(chalk.cyan('  export COD3X_CUSTOM_BASE_URL=https://integrate.api.nvidia.com/v1'));
            console.log(chalk.cyan('  export COD3X_CUSTOM_API_KEY=<your key>'));
            console.log(chalk.gray('\nOr set API keys in .env file (ANTHROPIC_API_KEY, OPENAI_API_KEY, OPENROUTER_API_KEY)\n'));
        }
        logger.info('Cod3x Code v4.0 started', {
            model: config.ai.model,
            provider: config.ai.provider,
            platform: platformInfo.type,
            tools: toolRegistry.list().length,
            agents: agentOrchestrator.getAgents().length,
            portable: configLoader.isPortable(),
        });
        // No pre-render prints: anything written to stdout before Ink
        // mounts shifts the frame down and eats rows from the top.
        enableAltScreen();
        const ink = render(_jsx(Cod3xApp, { config: config, logger: logger, permissions: permissions, toolRegistry: toolRegistry, fileIndex: fileIndex, memory: memory, mcpManager: mcpManager, agentOrchestrator: agentOrchestrator, llmFactory: llmFactory, platform: platformInfo, skills: extensions.skills, skillsMap: extensions.skillsMap, skillsDoc: extensions.skillsDoc, onPersistAiSelection: () => {
                void configLoader.saveAiSelection(config.ai.provider, config.ai.model).catch(() => { });
            }, onPersistSandbox: (enabled, root) => {
                void configLoader.saveSandbox(enabled, root).catch(() => { });
            }, onPersistMcpServers: (servers) => {
                void configLoader.saveMcpServers(servers).catch(() => { });
            }, onPersistAlwaysAllow: (tools) => {
                void configLoader.saveAlwaysAllowTools(tools).catch(() => { });
            } }), { exitOnCtrlC: false });
        void ink;
    }
    catch (error) {
        console.error(chalk.red('Fatal error:'), error);
        process.exit(1);
    }
});
// ═══ Non-Interactive Mode ═══
program
    .command('run')
    .description('Execute a single prompt (non-interactive/CI mode)')
    .argument('<prompt>', 'The prompt')
    .option('-m, --model <model>', 'Model')
    .option('-p, --provider <provider>', 'Provider')
    .option('--json', 'Output as JSON')
    .option('-o, --output <file>', 'Save to file')
    .action(async (prompt, options) => {
    try {
        const configLoader = new ConfigLoader();
        const config = await configLoader.load();
        if (options.model)
            config.ai.model = options.model;
        if (options.provider)
            config.ai.provider = (options.provider === 'opencode-proxy' ? 'opencode-local' : options.provider);
        const { NonInteractiveRunner } = await import('./core/non-interactive.js');
        const runner = new NonInteractiveRunner(config);
        const result = await runner.execute(prompt);
        if (options.json) {
            console.log(JSON.stringify(result, null, 2));
        }
        else {
            console.log(result.output);
        }
        if (options.output) {
            const fs = await import('fs/promises');
            await fs.writeFile(options.output, result.output, 'utf-8');
        }
        process.exit(result.success ? 0 : 1);
    }
    catch (error) {
        console.error(chalk.red('Error:'), error);
        process.exit(1);
    }
});
// ═══ Init Command ═══
program
    .command('init')
    .description('Initialize Cod3x in current directory')
    .option('--force', 'Overwrite existing')
    .action(async (options) => {
    const configLoader = new ConfigLoader();
    if (options.force) {
        try {
            await (await import('fs/promises')).unlink(path.join(process.cwd(), '.cod3xrc'));
        }
        catch { /* ignore */ }
    }
    await configLoader.init();
});
// ═══ Doctor Command ═══
program
    .command('doctor')
    .description('Run diagnostics and check system')
    .action(async () => {
    const { doctorCommand } = await import('./commands/doctor.js');
    await doctorCommand.execute();
});
// ═══ Serve Command ═══
program
    .command('serve')
    .description('Start the headless Cod3x API server (terminal/API clients only — no web UI)')
    .option('-p, --port <port>', 'Port (default 9000)', '9000')
    .option('--host <host>', 'Bind host: 127.0.0.1 (default) or 0.0.0.0 for all interfaces', '127.0.0.1')
    .action(async (options) => {
    const { spawn } = await import('child_process');
    const serverPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'server.mjs');
    const env = { ...process.env, COD3X_BIND_ALL: options.host === '0.0.0.0' ? '1' : process.env.COD3X_BIND_ALL };
    const child = spawn(process.execPath, [serverPath, String(options.port)], { stdio: 'inherit', env });
    child.on('exit', (code) => process.exit(code ?? 0));
});
// ═══ Tool Command ═══
program
    .command('tool')
    .description('Execute a specific tool')
    .argument('<name>', 'Tool name')
    .argument('[params]', 'JSON params')
    .action(async (name, params) => {
    const configLoader = new ConfigLoader();
    const config = await configLoader.load();
    const { ToolRegistry } = await import('./core/tool-registry.js');
    const registry = new ToolRegistry();
    await registry.loadDefaults();
    const result = await registry.execute(name, params ? JSON.parse(params) : {});
    console.log(JSON.stringify(result, null, 2));
});
// ═══ MCP Commands ═══
program
    .command('mcp')
    .description('MCP server management')
    .addCommand(new Command('list').description('List MCP servers').action(async () => {
    const { MCPManager } = await import('./mcp/manager.js');
    const cfg = await new ConfigLoader().load();
    await new MCPManager(cfg.mcp).listServers();
}))
    .addCommand(new Command('add').description('Add MCP server').argument('<name>').argument('<command-or-url>').argument('[args...]').action(async (name, target, rest) => {
    const { MCPManager } = await import('./mcp/manager.js');
    const loader = new ConfigLoader();
    const cfg = await loader.load();
    const mm = new MCPManager(cfg.mcp);
    const extra = Array.isArray(rest) ? rest : [];
    const { duplicate } = await mm.addServer(name, target, extra);
    if (duplicate) {
        console.log(`MCP server "${name}" already exists — nothing changed. Configured: ${cfg.mcp.servers.map((s) => s.name).join(', ')}`);
        return;
    }
    await loader.saveMcpServers(cfg.mcp.servers);
    const what = /^https?:\/\//.test(target) ? target : `${target} ${extra.join(' ')}`.trim();
    console.log(`Added MCP server "${name}" (${what}) — saved to ${loader.localConfigFilePath()}; restart Cod3x to connect.`);
}));
// ═══ Resume Session Command ═══
program
    .command('resume <sessionId>')
    .description('Resume a previous chat session')
    .option('-m, --model <model>', 'LLM model to use')
    .option('-p, --provider <provider>', 'LLM provider')
    .option('--no-stream', 'Disable streaming')
    .option('--sandbox [dir]', 'Run inside a sandbox workspace (default ~/.cod3x/workspace; or set COD3X_SANDBOX)')
    .action(async (sessionId, options) => {
    try {
        const platformDetector = PlatformDetector.getInstance();
        const platformInfo = await platformDetector.detect();
        platformDetector.applyEnvironment(platformInfo);
        applySandbox(options.sandbox);
        const configLoader = new ConfigLoader();
        const config = await configLoader.load();
        if (options.model)
            config.ai.model = options.model;
        if (options.provider)
            config.ai.provider = (options.provider === 'opencode-proxy' ? 'opencode-local' : options.provider);
        if (options.stream === false)
            config.features.streaming = false;
        config.logging.console = false;
        const logger = new Logger(config.logging);
        const permissions = new PermissionManager(config.permissions);
        const fileIndex = new FileIndex();
        const toolRegistry = new ToolRegistry();
        const memory = new ConversationMemory();
        const mcpManager = new MCPManager(config.mcp);
        const llmFactory = new LLMProviderFactory(config, logger);
        const agentOrchestrator = new AgentOrchestrator(config.agents, llmFactory, logger, toolRegistry);
        if (config.features.swarmAgents) {
            agentOrchestrator.initializeSwarm(config.swarm);
        }
        await logger.initialize();
        await fileIndex.build(process.cwd(), config.context);
        await toolRegistry.loadDefaults();
        for (const def of createAgentToolDefinitions(agentOrchestrator)) {
            toolRegistry.register(def);
        }
        const extensions = await bootExtensions({
            cwd: process.cwd(),
            extensions: config.extensions,
            mcpEnabled: config.mcp.enabled,
            mcpManager,
            toolRegistry,
            log: (m) => logger.info(m),
        });
        // Load the session
        const loaded = await memory.loadSession(sessionId);
        if (!loaded) {
            console.error(chalk.red(`✗ Session ${sessionId} not found.`));
            console.log(chalk.gray('Available sessions:'));
            const sessions = await memory.listSessions();
            if (sessions.length === 0) {
                console.log(chalk.gray('  (none)'));
            }
            else {
                sessions.forEach(s => console.log(chalk.gray(`  - ${s}`)));
            }
            process.exit(1);
        }
        logger.info('Cod3x Code v4.0 resumed session', {
            sessionId,
            model: config.ai.model,
            provider: config.ai.provider,
            platform: platformInfo.type,
            portable: configLoader.isPortable(),
        });
        // No pre-render prints: anything written to stdout before Ink
        // mounts shifts the frame down and eats rows from the top.
        enableAltScreen();
        const ink = render(_jsx(Cod3xApp, { config: config, logger: logger, permissions: permissions, toolRegistry: toolRegistry, fileIndex: fileIndex, memory: memory, mcpManager: mcpManager, agentOrchestrator: agentOrchestrator, llmFactory: llmFactory, platform: platformInfo, skills: extensions.skills, skillsMap: extensions.skillsMap, skillsDoc: extensions.skillsDoc, onPersistAiSelection: () => {
                void configLoader.saveAiSelection(config.ai.provider, config.ai.model).catch(() => { });
            }, onPersistMcpServers: (servers) => {
                void configLoader.saveMcpServers(servers).catch(() => { });
            }, onPersistAlwaysAllow: (tools) => {
                void configLoader.saveAlwaysAllowTools(tools).catch(() => { });
            } }), { exitOnCtrlC: false });
        void ink;
    }
    catch (error) {
        console.error(chalk.red('Fatal error:'), error);
        process.exit(1);
    }
});
// ═══ Parse ═══
program.parse();
//# sourceMappingURL=main.js.map