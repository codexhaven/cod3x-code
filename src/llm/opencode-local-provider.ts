/**
 * ═══════════════════════════════════════════════════════════════
 * OpenCode Local Provider - Cod3x Code v4.0
 * Developed by CodexHaven
 *
 * Uses a locally installed OpenCode CLI (`opencode run`) as the LLM
 * backend — no proxy server and no API key needed, including
 * OpenCode's free-tier models (e.g. opencode/muse-ember-1.1-free)
 * which are restricted to the OpenCode client.
 *
 * Notes/limitations:
 * - The prompt is passed as a CLI argument, so very large contexts
 *   may hit OS ARG_MAX limits.
 * - `opencode run` is itself an agent: it may use its own tools while
 *   answering. This provider returns its text output, which makes it
 *   best suited to chat/Q&A style prompts from Cod3x.
 * - Binary override: COD3X_OPENCODE_BIN; default model override:
 *   COD3X_OPENCODE_MODEL.
 * - Server handling: each run passes `--standalone`, which starts a
 *   private throwaway `opencode serve` for that invocation — no server
 *   needs to be running beforehand. Set COD3X_OPENCODE_SERVER=http://…
 *   to reuse an already-running server instead (faster: warm model +
 *   shared session). `ensureServer()` can also spawn a long-lived
 *   `opencode serve` on demand for COD3X_OPENCODE_SERVER=spawn.
 * ═══════════════════════════════════════════════════════════════
 */

import { execFile, spawn, type ChildProcess } from 'child_process';
import { LLMProvider, ChatMessage, LLMOptions, Logger } from '@codex-types/index';

const DEFAULT_MODEL = 'opencode/muse-ember-1.1-free';

/** Extract trimmed assistant text parts from `opencode run --format json` stdout. */
export function extractTextParts(stdout: string): string[] {
  const parts: string[] = [];
  for (const line of stdout.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) continue;
    try {
      const evt = JSON.parse(trimmed);
      if (evt?.type === 'text' && evt?.part?.type === 'text' && evt.part.text) {
        const text = String(evt.part.text).trim();
        if (text) parts.push(text);
      }
    } catch {
      // ignore non-JSON lines (banners/warnings on stdout)
    }
  }
  return parts;
}

export class OpencodeLocalProvider implements LLMProvider {
  id = 'opencode-local' as const;
  name = 'OpenCode (local binary)';
  models = [
    'opencode/muse-ember-1.1-free',
    'opencode/deepseek-v4.1-flash-free',
    'opencode/big-pickle',
    'opencode/mimo-v2.6-flash-free',
    'opencode/iceman-free',
    'opencode/hy4-flash-free',
  ];

  private bin: string;
  private logger: Logger;
  private currentChild: ChildProcess | null = null;
  private serverChild: ChildProcess | null = null;
  private serverUrl: string | null = null;
  private serverReady: Promise<boolean> | null = null;

  constructor(bin?: string, logger?: Logger) {
    this.bin = bin || process.env.COD3X_OPENCODE_BIN || 'opencode';
    this.logger = logger || console as unknown as Logger;
  }

  /**
   * Server URL to attach runs to, if any:
   * - COD3X_OPENCODE_SERVER=http://host:port → reuse that server.
   * - COD3X_OPENCODE_SERVER=spawn → managed `opencode serve` (ensureServer).
   * - unset → null: each run uses --standalone (private throwaway server).
   */
  private configuredServer(): string | null {
    const v = (process.env.COD3X_OPENCODE_SERVER || '').trim();
    if (!v || v === 'standalone') return null;
    return v;
  }

  /** Ensure a managed `opencode serve` is up (only for =spawn mode). */
  async ensureServer(): Promise<boolean> {
    if (this.serverReady) return this.serverReady;
    const url = this.configuredServer();
    if (!url || url !== 'spawn') return false;
    this.serverReady = (async () => {
      for (let port = 4096; port <= 4105; port++) {
        const candidate = `http://127.0.0.1:${port}`;
        if (await this.probeServer(candidate)) { this.serverUrl = candidate; return true; }
      }
      const port = 4096;
      try {
        this.serverChild = spawn(this.bin, ['serve', '--hostname', '127.0.0.1', '--port', String(port)], { stdio: 'ignore', detached: false });
        this.serverChild.on('error', () => { /* surfaced via probe failures */ });
      } catch { return false; }
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 500));
        if (await this.probeServer(`http://127.0.0.1:${port}`)) { this.serverUrl = `http://127.0.0.1:${port}`; return true; }
      }
      return false;
    })();
    return this.serverReady;
  }

  private async probeServer(url: string): Promise<boolean> {
    try {
      const res = await fetch(`${url.replace(/\/+$/, '')}/global/health`, { signal: AbortSignal.timeout(2000) });
      return res.ok;
    } catch { return false; }
  }

  /** Stop a serve process this provider spawned. Never touches user servers. */
  shutdown(): void {
    try { this.serverChild?.kill('SIGTERM'); } catch { /* already gone */ }
    this.serverChild = null;
    this.serverUrl = null;
    this.serverReady = null;
  }

  /** Map a requested model name to a full `opencode/<model>` id. */
  modelFor(model?: string): string {
    const fallback = process.env.COD3X_OPENCODE_MODEL || DEFAULT_MODEL;
    if (!model) return fallback;
    if (model.startsWith('opencode/')) return model;
    if (model.endsWith('-free') || model === 'big-pickle') return `opencode/${model}`;
    return fallback;
  }

  async isAvailable(): Promise<boolean> {
    return new Promise((resolve) => {
      execFile(this.bin, ['--version'], { timeout: 5000 }, (err) => resolve(!err));
    });
  }

  private flatten(messages: ChatMessage[]): string {
    const transcript = messages
      .map((m) => `[${m.role}]\n${m.content}`)
      .join('\n\n');
    return `${transcript}\n\nIMPORTANT BACKEND MODE: You are the language model behind Cod3x Code, not the outer agent. Do NOT call your own tools, read files, or run commands yourself, and do not merely describe actions. Reply with plain text only. If a Cod3x tool is needed, emit it exactly in the <cod3x-tool>name</cod3x-tool><cod3x-params>{...}</cod3x-params> format from the system instructions and nothing else.\n\n[assistant]\nRespond to the last user message.`;
  }

  async chat(messages: ChatMessage[], options?: LLMOptions): Promise<string> {
    const model = this.modelFor(options?.model);
    const prompt = this.flatten(messages);
    // Server routing: an explicit COD3X_OPENCODE_SERVER URL (or a spawned
    // managed serve) is reused; otherwise --standalone gives each run a
    // private server, so no `opencode serve` needs to be running first.
    const configured = this.configuredServer();
    let serverArgs: string[] = ['--standalone'];
    if (configured && configured !== 'spawn') {
      serverArgs = ['--server', configured];
    } else if (configured === 'spawn') {
      if (await this.ensureServer() && this.serverUrl) serverArgs = ['--server', this.serverUrl];
    }
    return new Promise((resolve, reject) => {
      const child = execFile(
        this.bin,
        ['run', ...serverArgs, '--format', 'json', '-m', model, prompt],
        { timeout: 300000, maxBuffer: 16 * 1024 * 1024 },
        (err, stdout) => {
          if (this.currentChild === child) this.currentChild = null;
          const texts = extractTextParts(stdout);
          if (texts.length > 0) {
            resolve(texts.join('\n\n'));
          } else if (err) {
            reject(new Error(`opencode run failed (${model}): ${err.message}`));
          } else {
            reject(new Error('opencode run returned no text output'));
          }
        },
      );
      this.currentChild = child;
    });
  }

  async stream(messages: ChatMessage[], onToken: (token: string) => void, options?: LLMOptions): Promise<string> {
    const full = await this.chat(messages, options);
    onToken(full);
    return full;
  }

  cancel(): void {
    try { this.currentChild?.kill('SIGTERM'); } catch { /* already gone */ }
    this.currentChild = null;
  }

  countTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }
}

export default OpencodeLocalProvider;
