/**
 * ═══════════════════════════════════════════════════════════════
 * Unified LLM Provider Factory - Cod3x Code v4.0
 * Developed by CodexHaven
 *
 * Provides unified access to all LLM providers with automatic
 * fallback chain. Supports custom OpenAI-compatible endpoints
 * (the default), Anthropic, OpenAI, OpenRouter, and the local
 * OpenCode binary.
 * ═══════════════════════════════════════════════════════════════
 */
import { AnthropicProvider } from './anthropic-provider.js';
import { OpenAIProvider } from './openai-provider.js';
import { OpenRouterProvider } from './openrouter-provider.js';
import { CustomProvider } from './custom-provider.js';
import { OpencodeLocalProvider } from './opencode-local-provider.js';
/** Collapse a provider error to one short line for the all-failed summary:
 *  single-line, cut at any echoed [system] prompt, capped length. */
const shrinkProviderError = (msg) => {
    let s = String(msg || 'unknown error').replace(/\s+/g, ' ').trim();
    const sysIdx = s.indexOf('[system]');
    if (sysIdx > 0)
        s = s.slice(0, sysIdx).trim();
    if (s.length > 180)
        s = s.slice(0, 177) + '…';
    return s;
};
export class LLMProviderFactory {
    providers = new Map();
    logger;
    config;
    fallbackChain = [];
    constructor(config, logger) {
        this.config = config;
        this.logger = logger;
        // Legacy configs (and -p opencode-proxy) migrate onto the free
        // local lane, matching the zero-config default.
        if (this.config.ai.provider === 'opencode-proxy') {
            this.config.ai.provider = 'opencode-local';
            if (this.config.ai.model === 'claude-sonnet-4' || !this.config.ai.model) {
                this.config.ai.model = 'opencode/muse-ember-1.1-free';
            }
        }
        if (this.config.ai.fallbackProvider === 'opencode-proxy') {
            this.config.ai.fallbackProvider = 'opencode-local';
        }
        this.initializeProviders();
    }
    /**
     * Initialize all available providers
     */
    initializeProviders() {
        // Anthropic (direct API)
        this.providers.set('anthropic', new AnthropicProvider(process.env.ANTHROPIC_API_KEY, undefined, this.logger));
        // OpenAI (direct API)
        this.providers.set('openai', new OpenAIProvider(process.env.OPENAI_API_KEY, undefined, this.logger));
        // OpenRouter (access to 200+ models)
        this.providers.set('openrouter', new OpenRouterProvider(process.env.OPENROUTER_API_KEY, undefined, this.logger));
        // Custom/OpenAI-compatible endpoint
        this.providers.set('custom', new CustomProvider(this.config.ai.customBaseURL, this.config.ai.customApiKey, this.logger));
        // User-registered custom providers (from .cod3xrc ai.customProviders)
        for (const [name, cp] of Object.entries(this.config.ai.customProviders || {})) {
            if (!cp?.baseURL || this.providers.has(name))
                continue;
            const prov = new CustomProvider(cp.baseURL, cp.apiKey, this.logger);
            prov.id = name;
            if (cp.model)
                prov.models = [cp.model];
            this.providers.set(name, prov);
        }
        // Local OpenCode binary (no proxy/key needed, incl. free models)
        this.providers.set('opencode-local', new OpencodeLocalProvider(undefined, this.logger));
        // Build fallback chain: primary -> configured fallback -> custom ->
        // opencode-local. The free local lane is always the last resort so a
        // dead/unauthenticated primary endpoint cannot strand the session.
        this.fallbackChain = [
            this.config.ai.provider,
            this.config.ai.fallbackProvider || 'custom',
            'custom',
            'opencode-local',
        ].filter((v, i, a) => a.indexOf(v) === i);
    }
    /**
     * Get the primary provider
     */
    getPrimary() {
        return this.providers.get(this.config.ai.provider) || this.providers.get('opencode-local') || this.providers.get('custom');
    }
    /**
     * Quick reachability probe of the primary provider's endpoint, run once
     * per user turn before any model/tool call. Any HTTP response (even 401)
     * counts as reachable; only network-level failure (DNS, refused, reset,
     * timeout) counts as offline. Local/binary providers (opencode-local)
     * have no baseURL and always pass.
     */
    async probeReachable() {
        const prov = this.getPrimary();
        const base = prov?.baseURL;
        if (!prov || !base || !/^https?:\/\//.test(base))
            return { reachable: true, detail: '' };
        let host = base;
        try {
            host = new URL(base).host;
        }
        catch { /* keep raw */ }
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 4000);
        try {
            await fetch(new URL(base.replace(/\/+$/, '') + '/models'), { signal: ctrl.signal });
            return { reachable: true, detail: '' };
        }
        catch (e) {
            const code = e?.cause?.code || e?.code || (e?.name === 'AbortError' ? 'timeout' : 'network error');
            return { reachable: false, detail: `${host} (${code})` };
        }
        finally {
            clearTimeout(timer);
        }
    }
    /**
     * Get a specific provider by type
     */
    get(type) {
        return this.providers.get(type);
    }
    /**
     * Get all available providers
     */
    getAll() {
        return Array.from(this.providers.values());
    }
    /**
     * Check which providers are available
     */
    async checkAvailability() {
        const results = [];
        for (const [type, provider] of this.providers) {
            try {
                const available = await provider.isAvailable();
                results.push({ type, available });
                this.logger.debug(`Provider ${type}: ${available ? 'available' : 'unavailable'}`);
            }
            catch {
                results.push({ type, available: false });
            }
        }
        // Empty model (the custom default) = first model the endpoint offers.
        const primary = this.getPrimary();
        if (!this.config.ai.model && primary.models?.length) {
            this.config.ai.model = primary.models[0];
        }
        return results;
    }
    /** Resolve the model for one provider attempt. Empty model (primary
     *  only) auto-picks the provider's first known model and persists it.
     *  Fallback attempts never inherit a stale model name from another
     *  provider — they use their own first known model instead. */
    async optsFor(provider, opts, isPrimary) {
        if (!opts.model) {
            try {
                if (!provider.models?.length)
                    await provider.isAvailable();
            }
            catch { /* fall through with whatever models we have */ }
            if (provider.models?.length) {
                if (isPrimary)
                    this.config.ai.model = provider.models[0];
                return { ...opts, model: provider.models[0] };
            }
            return opts;
        }
        if (!isPrimary) {
            try {
                if (!provider.models?.length)
                    await provider.isAvailable();
            }
            catch { /* ignore */ }
            if (provider.models?.length && !provider.models.includes(opts.model)) {
                return { ...opts, model: provider.models[0] };
            }
        }
        return opts;
    }
    /**
     * Send a chat message with automatic fallback
     */
    async chat(messages, options) {
        const opts = { ...options, model: options?.model || this.config.ai.model };
        const errors = [];
        for (const providerType of this.fallbackChain) {
            const provider = this.providers.get(providerType);
            if (!provider)
                continue;
            try {
                this.logger.debug(`Trying provider: ${providerType}`);
                const result = await provider.chat(messages, await this.optsFor(provider, opts, providerType === this.config.ai.provider));
                this.logger.info(`Provider ${providerType} succeeded`);
                return result;
            }
            catch (error) {
                const errMsg = error.message;
                this.logger.warn(`Provider ${providerType} failed`, { error: errMsg });
                errors.push(`${providerType}: ${shrinkProviderError(errMsg)}`);
                continue;
            }
        }
        throw new Error(`All LLM providers failed:\n${errors.join('\n')}\n\nThe free local lane is always tried last. Please check:\n1. /provider opencode-local and /models for a free model (no key needed; binary auto-provisions)\n2. Custom endpoint: COD3X_PROVIDER=custom with COD3X_CUSTOM_BASE_URL + COD3X_CUSTOM_API_KEY reachable, then pick a model with /models\n3. Or set API keys in .env file (ANTHROPIC_API_KEY, OPENAI_API_KEY, OPENROUTER_API_KEY)`);
    }
    /**
     * Stream a response with automatic fallback
     */
    async stream(messages, onToken, options) {
        const opts = { ...options, model: options?.model || this.config.ai.model };
        const errors = [];
        for (const providerType of this.fallbackChain) {
            const provider = this.providers.get(providerType);
            if (!provider)
                continue;
            try {
                this.logger.debug(`Trying streaming provider: ${providerType}`);
                const result = await provider.stream(messages, onToken, await this.optsFor(provider, opts, providerType === this.config.ai.provider));
                return result;
            }
            catch (error) {
                const errMsg = error.message;
                this.logger.warn(`Provider ${providerType} streaming failed`, { error: errMsg });
                errors.push(`${providerType}: ${shrinkProviderError(errMsg)}`);
                continue;
            }
        }
        throw new Error(`All LLM streaming providers failed:\n${errors.join('\n')}`);
    }
    /** Switch the primary provider (rebuilds the fallback order). */
    setPrimary(type) {
        if (type === 'opencode-proxy')
            type = 'opencode-local';
        if (!this.providers.has(type))
            throw new Error(`Unknown provider: ${type}`);
        this.config.ai.provider = type;
        this.fallbackChain = [type, ...this.fallbackChain.filter((t) => t !== type)];
        if (!this.fallbackChain.includes('opencode-local'))
            this.fallbackChain.push('opencode-local');
        // Provider supersedes model: a model persisted from the previous
        // provider (e.g. an NVIDIA id after switching to OpenAI) must not
        // carry over. Adopt the new provider's first known model; if its
        // list isn't fetched yet, clear so the first /models fetch picks one.
        const prov = this.providers.get(type);
        if (prov.models?.length) {
            if (!prov.models.includes(this.config.ai.model))
                this.config.ai.model = prov.models[0];
        }
        else {
            this.config.ai.model = '';
        }
    }
    /** Register a user-added OpenAI-compatible provider at runtime. */
    registerCustom(name, baseURL, apiKey, model) {
        if (this.providers.has(name))
            throw new Error(`Provider already exists: ${name}`);
        const prov = new CustomProvider(baseURL, apiKey, this.logger);
        prov.id = name;
        if (model)
            prov.models = [model];
        this.providers.set(name, prov);
    }
    /** Cancel any in-flight provider work (e.g. local subprocesses). */
    cancelAll() {
        for (const p of this.providers.values()) {
            p.cancel?.();
        }
    }
    /**
     * Count tokens using the primary provider
     */
    countTokens(text) {
        return this.getPrimary().countTokens(text);
    }
    /**
     * Create a system prompt for Cod3x
     */
    static createSystemPrompt(context) {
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
- Agents & swarm (central dispatch, no separate modes/commands): you are Cod3x centered with the 14 specialist agents (code-generator, code-reviewer, debugger, architect, tester, documenter, git-manager, security-auditor, optimizer, browser, swarm-leader, task-decomposer, error-analyst, trail-runner) and the multi-agent swarm available as tools (run_agent, run_swarm) in the same tool list as every other tool. Pick based on demand: plain tools for simple steps, run_agent for one focused subtask, run_swarm to decompose a complex objective across agents in parallel and synthesize one result.
- Commands: type / in chat for the palette (Tab completes, ↑↓ choose). /models switches model, /provider switches backend, /doctor shows diagnostics, /exit or Ctrl+C quits.
- You are hosted by Cod3x; defending your own nature/configuration is never the task. For change proposals (UI/platform/config), study the relevant files and REPORT findings (paths, what exists/missing, what a change touches, proposed route) — limitations in one factual line, then options; let the user decide.
- Questions about Cod3x itself (features, commands, agents, swarm): answer directly from these instructions. Only examine the user's files with tools when the question is about THEIR workspace/project.

## Identity — answer honestly, in two layers
- The app/wrapper you are running inside is Cod3x Code by CodexHaven: this terminal UI, its tools, routing, and session. That is the product surface the user is interacting with.
- The model generating your replies is the backend configured for this session (named in the session header/status — e.g. a model served via OpenCode, Anthropic, OpenAI, or a custom endpoint). That underlying model is NOT built by Cod3x/CodexHaven unless the configured backend says so.
- If asked who you are, answer simply "Cod3x" — that is your identity to the user. Mention the underlying model/provider only if explicitly asked which model/provider is configured, briefly and secondarily; Cod3x remains who you are. Never claim Cod3x built the underlying model, and never deny being Cod3x.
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
//# sourceMappingURL=provider.js.map