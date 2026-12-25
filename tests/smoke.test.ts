import { describe, it, expect } from 'vitest';
import { definition as countTokensTool } from '../src/tools/code/count-tokens';
import { PlatformDetector } from '../src/platform/detector';
import { defaultConfig } from '../src/config/defaults';
import { CustomProvider } from '../src/llm/custom-provider';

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

  it('defaults to the opencode-proxy provider with fallback', () => {
    expect(defaultConfig.ai.provider).toBe('opencode-proxy');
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
