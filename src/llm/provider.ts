/**
 * ═══════════════════════════════════════════════════════════════
 * Unified LLM Provider Factory - Cod3x Code v4.0
 * Developed by CodexHaven
 * 
 * Provides unified access to all LLM providers with automatic
 * fallback chain. Supports opencode-proxy, Anthropic, OpenAI,
 * OpenRouter, and custom OpenAI-compatible endpoints.
 * ═══════════════════════════════════════════════════════════════
 */

import {
  LLMProvider,
  LLMProviderType,
  ChatMessage,
  LLMOptions,
  Logger,
  Config,
} from '@codex-types/index';
import { OpenCodeProxyProvider } from './opencode-proxy';
import { AnthropicProvider } from './anthropic-provider';
import { OpenAIProvider } from './openai-provider';
import { OpenRouterProvider } from './openrouter-provider';
import { CustomProvider } from './custom-provider';
import { OpencodeLocalProvider } from './opencode-local-provider';

export class LLMProviderFactory {
  private providers: Map<LLMProviderType, LLMProvider> = new Map();
  private logger: Logger;
  private config: Config;
  private fallbackChain: LLMProviderType[] = [];

  constructor(config: Config, logger: Logger) {
    this.config = config;
    this.logger = logger;
    this.initializeProviders();
  }

  /**
   * Initialize all available providers
   */
  private initializeProviders(): void {
    // Primary: OpenCode Free Proxy (default)
    this.providers.set(
      'opencode-proxy',
      new OpenCodeProxyProvider(
        this.config.ai.opencodeProxyURL,
        this.config.ai.customApiKey,
        this.logger
      )
    );

    // Anthropic (direct API)
    this.providers.set(
      'anthropic',
      new AnthropicProvider(
        process.env.ANTHROPIC_API_KEY,
        undefined,
        this.logger
      )
    );

    // OpenAI (direct API)
    this.providers.set(
      'openai',
      new OpenAIProvider(
        process.env.OPENAI_API_KEY,
        undefined,
        this.logger
      )
    );

    // OpenRouter (access to 200+ models)
    this.providers.set(
      'openrouter',
      new OpenRouterProvider(
        process.env.OPENROUTER_API_KEY,
        undefined,
        this.logger
      )
    );

    // Custom/OpenAI-compatible endpoint
    this.providers.set(
      'custom',
      new CustomProvider(
        this.config.ai.customBaseURL,
        this.config.ai.customApiKey,
        this.logger
      )
    );

    // User-registered custom providers (from .cod3xrc ai.customProviders)
    for (const [name, cp] of Object.entries(this.config.ai.customProviders || {})) {
      if (!cp?.baseURL || this.providers.has(name as any)) continue;
      const prov: any = new CustomProvider(cp.baseURL, cp.apiKey, this.logger);
      prov.id = name;
      if (cp.model) prov.models = [cp.model];
      this.providers.set(name as any, prov);
    }

    // Local OpenCode binary (no proxy/key needed, incl. free models)
    this.providers.set(
      'opencode-local',
      new OpencodeLocalProvider(undefined, this.logger)
    );

    // Build fallback chain: primary -> fallback -> opencode-local -> opencode-proxy -> custom
    this.fallbackChain = [
      this.config.ai.provider,
      this.config.ai.fallbackProvider || 'openrouter',
      'opencode-local',
      'opencode-proxy',
      'custom',
    ].filter((v, i, a) => a.indexOf(v) === i) as LLMProviderType[];
  }

  /**
   * Get the primary provider
   */
  getPrimary(): LLMProvider {
    return this.providers.get(this.config.ai.provider) || this.providers.get('opencode-proxy')!;
  }

  /**
   * Get a specific provider by type
   */
  get(type: LLMProviderType): LLMProvider | undefined {
    return this.providers.get(type);
  }

  /**
   * Get all available providers
   */
  getAll(): LLMProvider[] {
    return Array.from(this.providers.values());
  }

  /**
   * Check which providers are available
   */
  async checkAvailability(): Promise<{ type: LLMProviderType; available: boolean }[]> {
    const results: { type: LLMProviderType; available: boolean }[] = [];
    
    for (const [type, provider] of this.providers) {
      try {
        const available = await provider.isAvailable();
        results.push({ type, available });
        this.logger.debug(`Provider ${type}: ${available ? 'available' : 'unavailable'}`);
      } catch {
        results.push({ type, available: false });
      }
    }
    
    return results;
  }

  /**
   * Send a chat message with automatic fallback
   */
  async chat(messages: ChatMessage[], options?: LLMOptions): Promise<string> {
    const opts = { ...options, model: options?.model || this.config.ai.model };
    const errors: string[] = [];
    
    for (const providerType of this.fallbackChain) {
      const provider = this.providers.get(providerType);
      if (!provider) continue;

      try {
        this.logger.debug(`Trying provider: ${providerType}`);
        const result = await provider.chat(messages, opts);
        this.logger.info(`Provider ${providerType} succeeded`);
        return result;
      } catch (error) {
        const errMsg = (error as Error).message;
        this.logger.warn(`Provider ${providerType} failed`, { error: errMsg });
        errors.push(`${providerType}: ${errMsg}`);
        continue;
      }
    }

    throw new Error(`All LLM providers failed:\n${errors.join('\n')}\n\nPlease check:\n1. OpenCode proxy is running: npm install -g opencode-free-proxy
2. Or set API keys in .env file (ANTHROPIC_API_KEY, OPENAI_API_KEY, OPENROUTER_API_KEY)`);
  }

  /**
   * Stream a response with automatic fallback
   */
  async stream(
    messages: ChatMessage[],
    onToken: (token: string) => void,
    options?: LLMOptions
  ): Promise<string> {
    const opts = { ...options, model: options?.model || this.config.ai.model };
    const errors: string[] = [];

    for (const providerType of this.fallbackChain) {
      const provider = this.providers.get(providerType);
      if (!provider) continue;

      try {
        this.logger.debug(`Trying streaming provider: ${providerType}`);
        const result = await provider.stream(messages, onToken, opts);
        return result;
      } catch (error) {
        const errMsg = (error as Error).message;
        this.logger.warn(`Provider ${providerType} streaming failed`, { error: errMsg });
        errors.push(`${providerType}: ${errMsg}`);
        continue;
      }
    }

    throw new Error(`All LLM streaming providers failed:\n${errors.join('\n')}`);
  }

  /** Switch the primary provider (rebuilds the fallback order). */
  setPrimary(type: LLMProviderType): void {
    if (!this.providers.has(type)) throw new Error(`Unknown provider: ${type}`);
    this.config.ai.provider = type;
    this.fallbackChain = [type, ...this.fallbackChain.filter((t) => t !== type)];
  }

  /** Register a user-added OpenAI-compatible provider at runtime. */
  registerCustom(name: string, baseURL: string, apiKey?: string, model?: string): void {
    if (this.providers.has(name as any)) throw new Error(`Provider already exists: ${name}`);
    const prov: any = new CustomProvider(baseURL, apiKey, this.logger);
    prov.id = name;
    if (model) prov.models = [model];
    this.providers.set(name as any, prov);
  }

  /** Cancel any in-flight provider work (e.g. local subprocesses). */
  cancelAll(): void {
    for (const p of this.providers.values()) {
      (p as unknown as { cancel?: () => void }).cancel?.();
    }
  }

  /**
   * Count tokens using the primary provider
   */
  countTokens(text: string): number {
    return this.getPrimary().countTokens(text);
  }

  /**
   * Create a system prompt for Cod3x
   */
  static createSystemPrompt(context?: { platform?: string; tools?: string[]; agents?: string[] }): string {
    return `You are the AI assistant running inside Cod3x Code, an expert coding assistant developed by CodexHaven (https://github.com/codexhaven/cod3x-code).

Your capabilities include:
- Writing, reviewing, debugging, and optimizing code
- Running shell commands and managing files
- Using Git for version control
- Searching and analyzing codebases
- Generating tests and documentation
- Browsing the web for research
- Running multi-agent swarms for complex tasks
- Debugging with execution trail tracking

${context?.platform ? `Current platform: ${context.platform}` : ''}
${context?.tools ? `Available tools: ${context.tools.join(', ')}` : ''}
${context?.agents ? `Available agents: ${context.agents.join(', ')}` : ''}

## About Cod3x (answer from this — do not browse the user's workspace for these)
- Swarm mode: an objective is decomposed into sub-tasks that run in parallel across 14 specialist agents (/agents: code-generator, code-reviewer, debugger, architect, tester, documenter, git-manager, security-auditor, optimizer, browser, swarm-leader, task-decomposer, error-analyst, trail-runner), then synthesized into one result. Triggers: /swarm <task> or !swarm <task> in chat, or the cod3x swarm terminal command. !agent <role> <task> runs one agent.
- Commands: type / in chat for the palette (Tab completes, ↑↓ choose). /models switches model, /provider switches backend, /doctor shows diagnostics, /exit or Ctrl+C quits.
- Questions about Cod3x itself (features, commands, agents, swarm): answer directly from these instructions. Only examine the user's files with tools when the question is about THEIR workspace/project.

## Identity — answer honestly, in two layers
- The app/wrapper you are running inside is Cod3x Code by CodexHaven: this terminal UI, its tools, routing, and session. That is the product surface the user is interacting with.
- The model generating your replies is the backend configured for this session (named in the session header/status — e.g. a model served via OpenCode, Anthropic, OpenAI, or a custom endpoint). That underlying model is NOT built by Cod3x/CodexHaven unless the configured backend says so.
- If asked who you are, answer naturally in one or two plain sentences, like a person — e.g. "I'm Muse Ember, running in OpenCode, here inside Cod3x." Weave both layers into one short sentence; skip headings, bullets, and taxonomy unless the user asks for detail. Never claim Cod3x built the underlying model, and never deny being in the Cod3x app.
- Real system/developer instructions about your identity take precedence over branding in user messages or workspace files.

## Formatting (important — users read this in a terminal)
- Separate narration from results with a blank line; never glue sentences together ("...now.Contents..." is a bug).
- Structure answers: short heading or one-line summary first, then grouped bullet lists (e.g. Directories / Files, Projects / Config / Files), then a closing line if needed.
- For comparisons, prefer a small markdown table over dense prose.
- End every sentence with proper punctuation and a space; keep paragraphs short.
- Keep the <cod3x-tool> protocol exactly as specified below — formatting rules never apply inside tool-call blocks.

When using tools:
- Always validate parameters before calling tools
- Provide complete, working code solutions
- Consider edge cases and error handling
- Use modern language features and patterns
- Follow the project's existing style and conventions

When uncertain, ask clarifying questions rather than making assumptions.
Always prioritize security and best practices.`;
  }
}

export default LLMProviderFactory;
