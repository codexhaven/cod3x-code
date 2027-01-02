import { describe, it, expect } from 'vitest';
import { definition as countTokensTool } from '../src/tools/code/count-tokens';
import { PlatformDetector } from '../src/platform/detector';
import { defaultConfig } from '../src/config/defaults';
import { CustomProvider } from '../src/llm/custom-provider';
import { OpencodeLocalProvider, extractTextParts } from '../src/llm/opencode-local-provider';
import { LLMProviderFactory } from '../src/llm/provider';
import { displayModel, fitText } from '../src/ui/header-utils';
import { filterCommands } from '../src/ui/slash-commands';
import { tokenizeChunk } from '../src/ui/chat';
import { definition as thinkTool } from '../src/tools/ai/think';

describe('count_tokens tool', () => {
  it('counts characters, words, lines and approx tokens for inline text', async () => {
    const res = await countTokensTool.handler(
      { text: 'hello cod3x world' },
      { cwd: process.cwd() } as any,
    );
    expect(res.success).toBe(true);
    expect(res.data).toEqual({ charCount: 17, wordCount: 3, lineCount: 1, approxTokens: 5 });
  });

  it('counts multiline text', async () => {
    const res = await countTokensTool.handler(
      { text: 'one two\nthree' },
      { cwd: process.cwd() } as any,
    );
    expect(res.data.charCount).toBe(13);
    expect(res.data.wordCount).toBe(3);
    expect(res.data.lineCount).toBe(2);
  });

  it('treats missing text as empty', async () => {
    const res = await countTokensTool.handler({}, { cwd: process.cwd() } as any);
    expect(res.data).toEqual({ charCount: 0, wordCount: 0, lineCount: 1, approxTokens: 0 });
  });
});

describe('PlatformDetector', () => {
  it('detects the current platform with sane defaults', async () => {
    const info = await PlatformDetector.getInstance().detect();
    expect(['termux', 'android', 'linux', 'darwin', 'win32', 'unknown']).toContain(info.type);
    expect(info.nodeVersion).toBe(process.version);
    expect(info.homeDir.length).toBeGreaterThan(0);
    if (info.type === 'termux') {
      expect(info.isTermux).toBe(true);
      expect(info.isMobile).toBe(true);
      expect(info.maxConcurrency).toBe(2);
      expect(info.supportsGUI).toBe(false);
    }
  });

  it('returns platform command adaptations', () => {
    const det = PlatformDetector.getInstance();
    const linux = det.getCommandAdaptations({
      type: 'linux', isTermux: false, isMobile: false, isWindows: false, isLinux: true,
      isMac: false, shell: '/bin/bash', homeDir: '/home/x', tempDir: '/tmp',
      nodeVersion: 'v20.0.0', supportsGUI: true, supportsPuppeteer: true, maxConcurrency: 4,
    } as any);
    expect(linux.pathSeparator).toBe('/');
    expect(linux.pythonPath).toBe('python3');
  });
});

describe('defaultConfig', () => {
  it('ships safe permission defaults', () => {
    expect(defaultConfig.permissions.askBeforeBash).toBe(true);
    expect(defaultConfig.permissions.blockedCommands).toContain('sudo');
    expect(defaultConfig.permissions.autoDenyPatterns.length).toBeGreaterThan(5);
  });

  it('defaults to the free opencode-local provider with fallback', () => {
    expect(defaultConfig.ai.provider).toBe('opencode-local');
    expect(defaultConfig.ai.model).toBe('opencode/muse-ember-1.1-free');
    expect(defaultConfig.ai.fallbackProvider).toBeTruthy();
  });

  it('declares 14 default agent roles and excludes node_modules from context', () => {
    expect(defaultConfig.agents.roles).toHaveLength(14);
    expect(defaultConfig.context.excludePatterns).toContain('node_modules/**');
    expect(defaultConfig.limits.maxToolCalls).toBe(50);
  });
});

describe('CustomProvider', () => {
  it('estimates tokens at ~4 chars/token without any network call', () => {
    const p = new CustomProvider('http://localhost:11434/v1', '', undefined as any);
    expect(p.countTokens('12345678')).toBe(2);
    expect(p.countTokens('')).toBe(0);
    expect(p.countTokens('a')).toBe(1);
  });
});

describe('OpencodeLocalProvider', () => {
  it('maps bare and -free model names to opencode/<model>', () => {
    const p = new OpencodeLocalProvider('opencode', undefined as any);
    expect(p.modelFor('opencode/big-pickle')).toBe('opencode/big-pickle');
    expect(p.modelFor('deepseek-v4.1-flash-free')).toBe('opencode/deepseek-v4.1-flash-free');
    expect(p.modelFor('big-pickle')).toBe('opencode/big-pickle');
    expect(p.modelFor('claude-sonnet-4')).toBe('opencode/muse-ember-1.1-free');
    expect(p.modelFor(undefined)).toBe('opencode/muse-ember-1.1-free');
  });

  it('reports unavailable when the binary is missing', async () => {
    const p = new OpencodeLocalProvider('/nonexistent/opencode-x', undefined as any);
    expect(await p.isAvailable()).toBe(false);
    expect(p.countTokens('12345678')).toBe(2);
  });
});

describe('header layout helpers', () => {
  it('strips the opencode/ prefix for display', () => {
    expect(displayModel('opencode/muse-ember-1.1-free')).toBe('muse-ember-1.1-free');
    expect(displayModel('gpt-4o')).toBe('gpt-4o');
    expect(displayModel('nvidia/nemotron-3.5-super-vl-120b-a12b', 34)).toBe('nemotron-3.5-super-vl-120b-a12b');
  });

  it('truncates long model names with an ellipsis instead of overflowing', () => {
    const long = 'a-very-long-model-name-over-26-chars';
    const out = displayModel('opencode/' + long);
    expect(out.length).toBe(26);
    expect(out.endsWith('…')).toBe(true);
  });

  it('fitText respects the max width', () => {
    expect(fitText('short', 10)).toBe('short');
    expect(fitText('short', 3)).toBe('sh…');
  });
});

describe('extractTextParts', () => {
  it('extracts and trims text parts from opencode json events, ignoring noise', () => {
    const stdout = [
      'some banner line',
      JSON.stringify({ type: 'step_start', part: { type: 'step-start' } }),
      JSON.stringify({ type: 'text', part: { type: 'text', text: 'Listing your directory now.' } }),
      JSON.stringify({ type: 'text', part: { type: 'text', text: '  Contents of /home:  ' } }),
      JSON.stringify({ type: 'step_finish', part: { type: 'step-finish' } }),
    ].join('\n');
    expect(extractTextParts(stdout)).toEqual(['Listing your directory now.', 'Contents of /home:']);
  });
});

describe('identity wrapper + provider switching', () => {
  it('system prompt describes wrapper vs underlying model honestly', () => {
    const prompt = LLMProviderFactory.createSystemPrompt();
    expect(prompt).toContain('wrapper');
    expect(prompt.toLowerCase()).toContain('underlying model');
    expect(prompt).toContain('Cod3x');
    expect(prompt).toContain('Formatting');
  });

  it('setPrimary switches the primary provider and rejects unknowns', () => {
    const cfg = JSON.parse(JSON.stringify(defaultConfig));
    const f = new LLMProviderFactory(cfg, console as any);
    f.setPrimary('custom');
    expect(f.getPrimary().id).toBe('custom');
    expect(() => f.setPrimary('nope' as any)).toThrow();
    expect(() => f.cancelAll()).not.toThrow();
  });

  it('opencode-local cancel() is safe with no active child', () => {
    const p = new OpencodeLocalProvider('opencode', undefined as any);
    expect(() => p.cancel()).not.toThrow();
  });
});

describe('slash command palette filtering', () => {
  it('shows all commands for a bare slash', () => {
    expect(filterCommands('/').length).toBeGreaterThan(10);
  });

  it('filters by prefix as the user types', () => {
    const names = filterCommands('/mod').map((c) => c.name);
    expect(names).toContain('models');
  });

  it('matches aliases (quit -> exit, usage -> tokens)', () => {
    expect(filterCommands('/qu').map((c) => c.name)).toContain('exit');
    expect(filterCommands('/us').map((c) => c.name)).toContain('tokens');
    expect(filterCommands('/providers').map((c) => c.name)).toContain('provider');
    expect(filterCommands('/provid').map((c) => c.name)).toContain('provider');
  });

  it('returns nothing for non-slash input or while typing arguments', () => {
    expect(filterCommands('hello')).toEqual([]);
    expect(filterCommands('/models gpt')).toEqual([]);
  });
});

describe('custom provider registration', () => {
  it('registers a user-added provider from config and can switch to it', () => {
    const cfg = JSON.parse(JSON.stringify(defaultConfig));
    cfg.ai.customProviders = { acme: { baseURL: 'https://api.acme.example/v1', apiKey: 'k', model: 'acme-1' } };
    const f = new LLMProviderFactory(cfg, console as any);
    const prov: any = f.get('acme' as any);
    expect(prov).toBeTruthy();
    expect(prov.models).toContain('acme-1');
    f.setPrimary('acme' as any);
    expect(f.getPrimary().id).toBe('acme');
  });

  it('registerCustom adds a provider at runtime and rejects duplicates', () => {
    const cfg = JSON.parse(JSON.stringify(defaultConfig));
    const f = new LLMProviderFactory(cfg, console as any);
    f.registerCustom('myapi', 'https://api.my.example/v1', 'secret', 'm1');
    expect(f.get('myapi' as any)).toBeTruthy();
    expect(() => f.registerCustom('myapi', 'https://x.example/v1')).toThrow();
  });
});

describe('obscura_fetch tool', () => {
  it('builds the correct obscura CLI args and passes through stdout', async () => {
    const os = await import('os');
    const fs = await import('fs');
    const path = await import('path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'obscura-stub-'));
    const binPath = path.join(dir, 'obscura');
    fs.writeFileSync(binPath, '#!/bin/sh\necho "ARGS: $@"\necho "stub output"\n');
    fs.chmodSync(binPath, 0o755);
    const prevPath = process.env.PATH;
    process.env.PATH = `${dir}:${prevPath}`;
    try {
      const { definition: obscuraFetch } = await import('../src/tools/network/obscura');
      const res = await obscuraFetch.handler(
        { url: 'https://example.com', dump: 'text' },
        { cwd: process.cwd() } as any,
      );
      expect(res.success).toBe(true);
      expect(String(res.output)).toContain('fetch https://example.com');
      expect(String(res.output)).toContain('--dump text');
      expect(String(res.output)).toContain('stub output');
    } finally {
      process.env.PATH = prevPath;
    }
  });

  it('rejects an invalid dump format', async () => {
    const { definition: obscuraFetch } = await import('../src/tools/network/obscura');
    const res = await obscuraFetch.handler(
      { url: 'https://example.com', dump: 'bogus' },
      { cwd: process.cwd() } as any,
    );
    expect(res.success).toBe(false);
    expect(String(res.error)).toContain('Invalid dump');
  });
});

describe('session tabs (unified chat/swarm)', () => {
  it('session tabs are unlimited (no cap exported)', async () => {
    const tabs = await import('../src/ui/tabs');
    expect((tabs as any).MAX_SESSION_TABS).toBeUndefined();
  });

  it('discovers /newtab via the new alias', () => {
    expect(filterCommands('/newt').map((c) => c.name)).toContain('new');
    expect(filterCommands('/new').map((c) => c.name)).toContain('new');
  });
});

describe('central agent dispatch (run_agent / run_swarm)', () => {
  const fakeAgents = [
    { id: 'debugger', role: 'debugger', name: 'Debugger', description: 'Debug errors' },
    { id: 'code-gen', role: 'code-generator', name: 'Code Generator', description: 'Generate code' },
  ];
  function fakeOrchestrator() {
    const calls: any[] = [];
    return {
      calls,
      getAgents: () => fakeAgents,
      executeAgent: async (id: string, task: any) => {
        calls.push({ kind: 'agent', id, task });
        return { success: true, output: `agent ${id} done: ${task.description}`, summary: 'ok', duration: 5 };
      },
      executeSwarm: async (objective: string, context?: string) => {
        calls.push({ kind: 'swarm', objective, context });
        return { success: true, output: `swarm done: ${objective}`, summary: 'ok', duration: 9 };
      },
    } as any;
  }

  it('run_agent resolves a role to its agent id', async () => {
    const { createAgentToolDefinitions } = await import('../src/tools/ai/agents');
    const orch = fakeOrchestrator();
    const [runAgent] = createAgentToolDefinitions(orch);
    expect(runAgent.name).toBe('run_agent');
    const res = await runAgent.handler({ agent: 'code-generator', task: 'write a util' }, {} as any);
    expect(res.success).toBe(true);
    expect(orch.calls[0].id).toBe('code-gen');
    expect(String(res.output)).toContain('agent code-gen done');
  });

  it('run_agent rejects an unknown agent with the available list', async () => {
    const { createAgentToolDefinitions } = await import('../src/tools/ai/agents');
    const [runAgent] = createAgentToolDefinitions(fakeOrchestrator());
    const res = await runAgent.handler({ agent: 'nope', task: 'x' }, {} as any);
    expect(res.success).toBe(false);
    expect(String(res.error)).toContain('Unknown agent');
    expect(String(res.error)).toContain('debugger');
  });

  it('run_swarm forwards objective and context', async () => {
    const { createAgentToolDefinitions } = await import('../src/tools/ai/agents');
    const orch = fakeOrchestrator();
    const [, runSwarm] = createAgentToolDefinitions(orch);
    expect(runSwarm.name).toBe('run_swarm');
    const res = await runSwarm.handler({ objective: 'Build an API', context: 'prior chat' }, {} as any);
    expect(res.success).toBe(true);
    expect(orch.calls[0]).toEqual({ kind: 'swarm', objective: 'Build an API', context: 'prior chat' });
  });
});

describe('git_log directory path', () => {
  it('logs the repo at a directory path even from a non-repo cwd', async () => {
    const { definition: gitLog } = await import('../src/tools/git/log');
    const os = await import('os');
    const res = await gitLog.handler(
      { path: process.cwd(), limit: 3 },
      { cwd: os.homedir() } as any,
    );
    expect(res.success).toBe(true);
    expect(String(res.output)).not.toContain('not a git repository');
  });
});

describe('tolerant tool-call extraction (mangled model output)', () => {
  it('salvages the first call when closing tags are typo\'d and calls are fused', async () => {
    const { extractFirstToolCall } = await import('../src/utils/tool-call');
    const garbled = 'Let me search.\n<cod3x-tool>glob_search</cod32x-tool>\n<cod3x-params>{"pattern": "**/*palscity*", "limit": 20}</cod3x-params>\n</cod3x-tool>\n<cod3x-tool>web_search({"query":"palscity","maxResults":5})';
    const call = extractFirstToolCall(garbled);
    expect(call?.name).toBe('glob_search');
    expect(JSON.parse(call!.paramsJson)).toEqual({ pattern: '**/*palscity*', limit: 20 });
  });

  it('parses a well-formed call', async () => {
    const { extractFirstToolCall } = await import('../src/utils/tool-call');
    const call = extractFirstToolCall('<cod3x-tool>read_file</cod3x-tool>\n<cod3x-params>{"path": "a.ts"}</cod3x-params>');
    expect(call?.name).toBe('read_file');
    expect(JSON.parse(call!.paramsJson)).toEqual({ path: 'a.ts' });
  });

  it('balanced-brace params keep nested objects and braces in strings', async () => {
    const { extractFirstToolCall } = await import('../src/utils/tool-call');
    const call = extractFirstToolCall('<cod3x-tool>bash</cod3x-tool><cod3x-params>{"command": "echo {hi}", "opts": {"a": 1}}</cod3x-params>');
    expect(JSON.parse(call!.paramsJson)).toEqual({ command: 'echo {hi}', opts: { a: 1 } });
  });

  it('stripToolCallMarkup removes typo\'d and fused markup, keeps narration', async () => {
    const { stripToolCallMarkup } = await import('../src/utils/tool-call');
    const garbled = 'Working on it.\n<cod3x-tool>glob_search</cod32x-tool>\n<cod3x-params>{"pattern": "**/*palscity*"}</cod3x-params>\n</cod3x-tool>\n<cod3x-tool>web_search({"query":"palscity"})';
    const out = stripToolCallMarkup(garbled);
    expect(out).toContain('Working on it.');
    expect(out).not.toContain('cod32x');
    expect(out).not.toContain('palscity*');
    expect(out).not.toContain('cod3x-tool');
  });
});

describe('session tab naming from first prompt', () => {
  it('uses the first prompt as the tab label', async () => {
    const { sessionLabelFromPrompt, defaultSessionLabel } = await import('../src/ui/tabs');
    expect(defaultSessionLabel(2)).toBe('S2');
    expect(sessionLabelFromPrompt('summarize this,~palscity')).toBe('summarize this,~palscity');
    expect(sessionLabelFromPrompt('  check   the\n palscity  dir ')).toBe('check the palscity dir');
    expect(sessionLabelFromPrompt('!swarm Build a REST API')).toBe('Build a REST API');
    expect(sessionLabelFromPrompt('   ')).toBe('');
    const long = sessionLabelFromPrompt('x'.repeat(60));
    expect(long.length).toBeLessThanOrEqual(28);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('settings hub entry', () => {
  it('discovers /setting and /settings in the palette', () => {
    expect(filterCommands('/setting').map((c) => c.name)).toContain('settings');
    expect(filterCommands('/sett').map((c) => c.name)).toContain('settings');
  });
});

describe('persisted sandbox config', () => {
  it('honours the hand-written {enabled, path} shape, resolving relative to Home', async () => {
    const os = await import('os');
    const path = await import('path');
    const { ConfigLoader } = await import('../src/config/loader');
    const loader: any = new ConfigLoader();
    loader.localSandbox = { enabled: true, path: './sandbox' };
    expect(loader.persistedSandbox()).toEqual({ enabled: true, root: path.join(os.homedir(), 'sandbox') });
    loader.localSandbox = { enabled: true, root: '/tmp/ws' };
    expect(loader.persistedSandbox()).toEqual({ enabled: true, root: '/tmp/ws' });
    loader.localSandbox = { enabled: false, root: '/tmp/ws' };
    expect(loader.persistedSandbox()).toBeNull();
    loader.localSandbox = null;
    expect(loader.persistedSandbox()).toBeNull();
  });
});

describe('bash tool refinements', () => {
  const bashCtx: any = {
    cwd: process.cwd(),
    platform: { isTermux: true, isWindows: false, shell: '/bin/bash' },
    config: { permissions: { blockedCommands: [], autoDenyPatterns: [] }, limits: { maxOutputSize: 100000 } },
  };

  it('rewrites cd /tmp to the real TMPDIR on Termux', async () => {
    const { definition: bashTool } = await import('../src/tools/execution/bash');
    const res = await bashTool.handler({ command: 'cd /tmp && pwd' }, bashCtx);
    expect(res.success).toBe(true);
    const os = await import('os');
    const expectedTmp = process.env.TMPDIR || os.tmpdir();
    expect(String(res.output)).toContain(expectedTmp);
  });

  it('background mode returns a pid + log file immediately', async () => {
    const fs = await import('fs');
    const { definition: bashTool } = await import('../src/tools/execution/bash');
    const res = await bashTool.handler({ command: 'echo bg-hello', background: true }, bashCtx);
    expect(res.success).toBe(true);
    expect(String(res.output)).toContain('Started in background');
    expect((res.data as any)?.pid).toBeTruthy();
    expect(fs.existsSync((res.data as any).logFile)).toBe(true);
  });
});

describe('tab tap rects (touch switching)', () => {
  it('lays out ordered, disjoint rects starting after the padding', async () => {
    const { computeTabRects } = await import('../src/ui/tabs');
    const rects = computeTabRects([{ id: 1, label: 'S1' }, { id: 2, label: 'hello world prompt' }], 72);
    expect(rects).toHaveLength(2);
    expect(rects[0].start).toBe(2);
    expect(rects[0].end).toBeLessThan(rects[1].start);
    expect(rects[1].start).toBe(10); // +2 cols for the first tab's ✕ close zone
  });

  it('includes the short model in rects on wide terminals', async () => {
    const { computeTabRects } = await import('../src/ui/tabs');
    const wide = computeTabRects([{ id: 1, label: 'S1', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' }], 120);
    const narrow = computeTabRects([{ id: 1, label: 'S1', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' }], 72);
    expect(wide[0].end).toBeGreaterThan(narrow[0].end);
  });
});

describe('ask_user tool', () => {
  it('requires a question and 2+ options', async () => {
    const { definition: askUser } = await import('../src/tools/ai/ask-user');
    expect((await askUser.handler({ options: ['a', 'b'] }, {} as any)).success).toBe(false);
    expect((await askUser.handler({ question: 'which?', options: ['only'] }, {} as any)).success).toBe(false);
  });

  it('fails honestly (no fake answer) without an interactive surface', async () => {
    const { definition: askUser } = await import('../src/tools/ai/ask-user');
    const res = await askUser.handler({ question: 'which repo?', options: ['a/repo', 'b/repo'] }, { cwd: process.cwd() } as any);
    expect(res.success).toBe(false);
    expect(String(res.error)).toContain('No interactive prompt available');
  });

  it('returns the user pick as the tool result', async () => {
    const { definition: askUser } = await import('../src/tools/ai/ask-user');
    const ctx: any = { cwd: process.cwd(), askUser: async () => 'b/repo' };
    const res = await askUser.handler({ question: 'which repo?', options: ['a/repo', 'b/repo'] }, ctx);
    expect(res.success).toBe(true);
    expect(String(res.output)).toContain('b/repo');
    expect(res.data.answer).toBe('b/repo');
  });

  it('surfaces dismissal honestly', async () => {
    const { definition: askUser } = await import('../src/tools/ai/ask-user');
    const ctx: any = { cwd: process.cwd(), askUser: async () => null };
    const res = await askUser.handler({ question: 'which?', options: ['a', 'b'] }, ctx);
    expect(res.success).toBe(false);
    expect(String(res.error)).toContain('dismissed');
  });
});


describe('nested LLM tool model routing', () => {
  it('think uses the factory-configured model instead of the raw provider default', async () => {
    const seen: any[] = [];
    const cfg = JSON.parse(JSON.stringify(defaultConfig));
    cfg.ai.provider = 'custom';
    cfg.ai.model = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
    const factory = new LLMProviderFactory(cfg, console as any);
    const custom: any = factory.get('custom' as any);
    custom.chat = async (_messages: any[], options: any) => {
      seen.push(options);
      return 'reasoned';
    };
    const context: any = { llm: factory };
    const res = await thinkTool.handler({ problem: 'test problem' }, context);
    expect(res.success).toBe(true);
    expect(seen).toEqual([expect.objectContaining({ model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' })]);
  });
});

describe('bracketed paste tokenization', () => {
  it('keeps a complete paste as buffered text, including its trailing newline', () => {
    const { tokens, rest } = tokenizeChunk('\x1b[200~first line\nsecond line\n\x1b[201~');
    expect(rest).toBe('');
    expect(tokens).toEqual([
      { raw: '\x1b[200~', key: { pasteStart: true } },
      { raw: 'first line\nsecond line\n', key: { pasteStart: true } },
      { raw: '\x1b[201~', key: { pasteEnd: true } },
    ]);
    expect(tokens.some((t) => t.key.return)).toBe(false);
  });

  it('does not turn a pasted newline into Enter', () => {
    const { tokens } = tokenizeChunk('\x1b[200~hello\n\x1b[201~');
    expect(tokens.filter((t) => t.key.return)).toHaveLength(0);
  });
});


describe('split bracketed paste tokenization', () => {
  it('preserves paste state and text across chunk boundaries', () => {
    const first = tokenizeChunk('\x1b[200~first', false);
    const second = tokenizeChunk(' line\nsecond\n\x1b[201~', first.inPaste);
    expect(first.inPaste).toBe(true);
    expect(second.inPaste).toBe(false);
    expect(second.tokens.some((t) => t.key.return)).toBe(false);
    expect([...first.tokens, ...second.tokens].map((t) => t.raw).join('')).toContain('first line\nsecond\n');
  });
});

describe('unbracketed bulk paste detection', () => {
  it('flags long or newline-bearing chunks, not ordinary keystrokes', async () => {
    const { isBulkPasteChunk } = await import('../src/ui/chat');
    expect(isBulkPasteChunk('a')).toBe(false);
    expect(isBulkPasteChunk('hello')).toBe(false);
    expect(isBulkPasteChunk('x'.repeat(24))).toBe(true);
    expect(isBulkPasteChunk('short\nsecond line')).toBe(true);
    expect(isBulkPasteChunk('short\r\nsecond line')).toBe(true);
    // Bare Enter / Ctrl+J chunks must NOT be treated as paste (regression:
    // they were swallowed and nothing could be submitted).
    expect(isBulkPasteChunk('\r')).toBe(false);
    expect(isBulkPasteChunk('\n')).toBe(false);
    expect(isBulkPasteChunk('  \n  ')).toBe(false);
  });
});

describe('lead<->worker contract', () => {
  it('specialist executors resolve profiles by role, not by map key', async () => {
    const { AgentOrchestrator } = await import('../src/agents/orchestrator');
    const cfg: any = JSON.parse(JSON.stringify(defaultConfig));
    const fakeLlm: any = {
      chat: async () => 'scoped findings: file.ts reviewed, no issues',
      countTokens: (t: string) => Math.ceil(t.length / 4),
    };
    const orch: any = new AgentOrchestrator(cfg.agents, fakeLlm, console as any, { list: () => [] } as any);
    const agents = orch.getAgents();
    const reviewer = agents.find((a: any) => a.role === 'code-reviewer');
    const res = await orch.executeAgent('code-review', { id: 't1', description: 'review src/x.ts' });
    expect(res.success).toBe(true);
    expect(String(res.output)).toContain('scoped findings');
    // executeAgent by role string should also resolve via the profile's own executor
    const byRole = agents.find((a: any) => a.role === 'debugger');
    expect(byRole).toBeTruthy();
    expect(reviewer.id).toBe('code-review');
  });

  it('run_agent forwards the full task and context to the worker', async () => {
    const { createAgentToolDefinitions } = await import('../src/tools/ai/agents');
    let seen: any = null;
    const fakeOrch: any = {
      getAgents: () => [{ id: 'code-review', role: 'code-reviewer', name: 'Reviewer', description: 'reviews' }],
      executeAgent: async (_id: string, task: any) => { seen = task; return { success: true, output: 'ok', summary: 'ok', duration: 1 }; },
      executeSwarm: async () => ({ success: true, output: '', summary: '', duration: 1 }),
    };
    const [runAgent] = createAgentToolDefinitions(fakeOrch);
    const res = await runAgent.handler({ agent: 'code-reviewer', task: 'Review ~/cod3x-code/src/ui/chat.tsx for layout bugs', context: 'Original objective: review your own code; target ~/cod3x-code' }, {} as any);
    expect(res.success).toBe(true);
    expect(seen.description).toContain('Review ~/cod3x-code');
    expect(seen.context).toContain('Original objective');
  });
});

describe('truncated tool-call salvage', () => {
  it('recovers a bash command cut mid-string', async () => {
    const { extractFirstToolCall } = await import('../src/utils/tool-call');
    const truncated = '<cod3x-tool>bash</cod3x-tool><cod3x-params>{"command": "ls ~/cod3x-code/src | head -20';
    const call = extractFirstToolCall(truncated);
    expect(call?.name).toBe('bash');
    expect(() => JSON.parse(call!.paramsJson)).not.toThrow();
    expect(JSON.parse(call!.paramsJson).command).toContain('ls');
  });

  it('recovers params cut after a key', async () => {
    const { extractFirstToolCall } = await import('../src/utils/tool-call');
    const truncated = '<cod3x-tool>read_file</cod3x-tool><cod3x-params>{"path": "src/main.tsx", "lim';
    const call = extractFirstToolCall(truncated);
    expect(JSON.parse(call!.paramsJson)).toEqual({ path: 'src/main.tsx' });
  });
});

describe('persisted session tabs', () => {
  it('round-trips tabs with pending prompts through save/load', async () => {
    const os = await import('os');
    const fs = await import('fs');
    const path = await import('path');
    const { savePersistedTabs, loadPersistedTabsSync, normalizePersistedTabs } = await import('../src/core/session-tabs');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cod3x-tabs-'));
    const file = path.join(dir, 'sessions.json');
    await savePersistedTabs({
      activeIndex: 1,
      tabs: [
        { id: 1, label: 'review code', provider: 'nvidia', model: 'm1', messages: [{ role: 'user', content: 'hi' }] },
        { id: 2, label: 'S2', provider: 'custom', model: '', messages: [], pendingPrompt: 'review your own code', interrupted: true },
      ],
    }, file);
    const loaded = loadPersistedTabsSync(file);
    expect(loaded?.activeIndex).toBe(1);
    expect(loaded?.tabs).toHaveLength(2);
    expect(loaded?.tabs[1].pendingPrompt).toBe('review your own code');
    expect(loaded?.tabs[1].interrupted).toBe(true);
  });

  it('normalizes corrupt/oversized state defensively', async () => {
    const { normalizePersistedTabs } = await import('../src/core/session-tabs');
    expect(normalizePersistedTabs(null)).toBeNull();
    expect(normalizePersistedTabs({ tabs: [] })).toBeNull();
    const many = normalizePersistedTabs({
      activeIndex: 99,
      tabs: [1, 2, 3, 4].map((id) => ({ id, label: `S${id}`, provider: 'custom', model: '', messages: [{ role: 'bogus', content: 'x' }, { role: 'user', content: 'ok' }] })),
    });
    expect(many?.tabs).toHaveLength(4);
    expect(many?.activeIndex).toBe(3);
    expect(many?.tabs[0].messages).toEqual([{ role: 'user', content: 'ok' }]);
  });
});


describe('unlimited tab window', () => {
  it('windows around the active tab and maps rects to absolute indices', async () => {
    const { tabWindow, computeTabRects } = await import('../src/ui/tabs');
    const many = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, label: `tab-${i + 1}` }));
    const win = tabWindow(many, 10, 72);
    expect(win.start).toBeLessThanOrEqual(10);
    expect(win.end).toBeGreaterThan(10);
    expect(win.end - win.start).toBeLessThan(12);
    const rects = computeTabRects(many, 72, 10);
    expect(rects.length).toBe(win.end - win.start);
    expect(rects.map((r: any) => r.index)).toEqual(Array.from({ length: win.end - win.start }, (_, k) => win.start + k));
    const activeRect = rects.find((r: any) => r.index === 10);
    expect(activeRect).toBeTruthy();
  });

  it('shows every tab when they fit', async () => {
    const { tabWindow } = await import('../src/ui/tabs');
    const two = [{ id: 1, label: 'S1' }, { id: 2, label: 'S2' }];
    expect(tabWindow(two, 0, 72)).toEqual({ start: 0, end: 2 });
  });
});

describe('mouse residue filtering', () => {
  it('drops split SGR mouse fragments so they never become draft text', async () => {
    const { tokenizeChunk } = await import('../src/ui/chat');
    const { tokens } = tokenizeChunk('65;43;14M');
    expect(tokens).toHaveLength(1);
    expect(tokens[0].key.mouse).toBe(true);
    const plain = tokenizeChunk('hello');
    expect(plain.tokens[0].key.mouse).toBeFalsy();
    expect(plain.tokens[0].raw).toBe('hello');
  });
});

describe('map-first discipline', () => {
  it('requires a map only for substantial prompts', async () => {
    const { promptNeedsMap, looksLikeMap } = await import('../src/utils/tool-call');
    expect(promptNeedsMap('hi')).toBe(false);
    expect(promptNeedsMap('who are you')).toBe(false);
    expect(promptNeedsMap('thanks')).toBe(false);
    expect(promptNeedsMap('review your own code')).toBe(true);
    expect(promptNeedsMap('summarize ~/palscity please')).toBe(true);
    expect(promptNeedsMap('check src/ui and explain the tabs component. Then suggest a route.')).toBe(true);
    expect(promptNeedsMap('x'.repeat(90))).toBe(true);
    expect(looksLikeMap('Map:\n1. Locate cod3x-code under Home\n2. Inspect src/ui')).toBe(true);
    expect(looksLikeMap('Let me look at that file now.')).toBe(false);
  });
});

describe('git_clone tool', () => {
  it('clones a local repo deterministically and fetches on re-run', async () => {
    const { execFileSync } = await import('child_process');
    const os = await import('os');
    const fs = await import('fs');
    const path = await import('path');
    const { definition: gitClone } = await import('../src/tools/git/clone');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cod3x-gitclone-'));
    const src = path.join(root, 'src-repo');
    fs.mkdirSync(src);
    const git = (args: string[], cwd: string) => execFileSync('git', args, { cwd, encoding: 'utf-8' });
    git(['init', '-q'], src);
    git(['config', 'user.email', 't@t.t'], src);
    git(['config', 'user.name', 't'], src);
    fs.writeFileSync(path.join(src, 'README.md'), 'hello\n');
    git(['add', '.'], src);
    git(['commit', '-qm', 'init'], src);
    const dest = path.join(root, 'dest');
    const ctx: any = { cwd: root, platform: { isWindows: false }, config: { permissions: { blockedCommands: [], autoDenyPatterns: [] } } };
    const res = await gitClone.handler({ url: src, path: dest, depth: 1 }, ctx);
    expect(res.success).toBe(true);
    expect(fs.existsSync(path.join(dest, 'README.md'))).toBe(true);
    const again = await gitClone.handler({ url: src, path: dest, depth: 1 }, ctx);
    expect(again.success).toBe(true);
    expect(String(again.output)).toContain('Fetched/updated');
  });
});

describe('persisted pending evidence', () => {
  it('round-trips pendingEvidence through normalize/save/load', async () => {
    const { normalizePersistedTabs } = await import('../src/core/session-tabs');
    const st = normalizePersistedTabs({
      activeIndex: 0,
      tabs: [{ id: 1, label: 'x', provider: 'custom', model: '', messages: [], pendingPrompt: 'review code', pendingEvidence: ['read_file: contents', 'bash: ok'] }],
    });
    expect(st?.tabs[0].pendingEvidence).toEqual(['read_file: contents', 'bash: ok']);
  });
});

describe('extensions: skills, plugins, MCP', () => {
  it('loads skills from project dirs and parses front-matter', async () => {
    const os = await import('os');
    const fs = await import('fs');
    const path = await import('path');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cod3x-skills-'));
    const dir = path.join(root, '.cod3x', 'skills', 'my-skill');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'SKILL.md'), '---\nname: my-skill\ndescription: Does a neat thing\n---\nBody instructions here.\n');
    const { loadSkills, skillsCatalog } = await import('../src/extensions/skills');
    const skills = await loadSkills(root, []);
    expect(skills).toHaveLength(1);
    expect(skills[0].name).toBe('my-skill');
    expect(skills[0].body).toContain('Body instructions here.');
    expect(skillsCatalog(skills)).toContain('my-skill');
    const { useSkill } = await import('../src/tools/ai/skills-meta');
    const res = await useSkill.handler({ name: 'my-skill' }, { skills: { 'my-skill': { description: skills[0].description, body: skills[0].body, path: skills[0].path } } } as any);
    expect(res.success).toBe(true);
    expect(String(res.output)).toContain('Body instructions here.');
  });

  it('loads plugin tools into a registry, built-ins win on conflict', async () => {
    const os = await import('os');
    const fs = await import('fs');
    const path = await import('path');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'cod3x-plugins-'));
    const dir = path.join(root, '.cod3x', 'plugins', 'demo');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'plugin.json'), JSON.stringify({ name: 'demo' }));
    fs.writeFileSync(path.join(dir, 'index.js'), `export const tools = [{ name: 'demo_echo', description: 'echo', category: 'plugin', requiresApproval: false, parameters: [{ name: 'text', type: 'string', required: true }], handler: async (p) => ({ success: true, output: 'echo:' + p.text }) }];\n`);
    const { loadPlugins } = await import('../src/extensions/plugins');
    const registered: any[] = [];
    const registry: any = { register: (t: any) => registered.push(t), get: () => undefined };
    const loaded = await loadPlugins(root, registry, []);
    expect(loaded).toHaveLength(1);
    expect(registered.map((t) => t.name)).toEqual(['demo_echo']);
    const out = await registered[0].handler({ text: 'hi' }, {});
    expect(out.output).toBe('echo:hi');
  });

  it('MCP stdio client discovers and calls tools from a real server process', async () => {
    const os = await import('os');
    const fs = await import('fs');
    const path = await import('path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cod3x-mcp-echo-'));
    const serverFile = path.join(dir, 'echo-server.mjs');
    fs.writeFileSync(serverFile, [
      "let buf = '';",
      "process.stdin.on('data', (d) => {",
      "  buf += d;",
      "  let i;",
      "  while ((i = buf.indexOf('\\n')) >= 0) {",
      "    const line = buf.slice(0, i); buf = buf.slice(i + 1);",
      "    if (!line.trim()) continue;",
      "    const m = JSON.parse(line);",
      "    const reply = (result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }) + '\\n');",
      "    if (m.method === 'initialize') reply({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'echo', version: '1' } });",
      "    else if (m.method === 'tools/list') reply({ tools: [{ name: 'echo', description: 'echo text', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } }] });",
      "    else if (m.method === 'tools/call') reply({ content: [{ type: 'text', text: 'echo:' + m.params.arguments.text }] });",
      "  }",
      "});",
      "",
    ].join('\n'));
    const { MCPManager } = await import('../src/mcp/manager');
    const mgr = new MCPManager({
      enabled: true, port: 8765, host: 'localhost', autoStart: false,
      servers: [{ name: 'echo-srv', command: process.execPath, args: [serverFile], tools: [] }],
    } as any);
    const registered: any[] = [];
    await mgr.connectAll({ register: (t: any) => registered.push(t) } as any);
    expect(registered.map((t) => t.name)).toEqual(['mcp__echo-srv__echo']);
    const res = await registered[0].handler({ text: 'hello mcp' }, {});
    expect(res.success).toBe(true);
    expect(String(res.output)).toContain('echo:hello mcp');
    expect(mgr.getStatuses()[0].status).toBe('connected');
    await mgr.disconnectAll();
  });
});
