/**
 * MCPManager — a REAL Model Context Protocol client.
 *
 * Transports: stdio (spawn command, JSON-RPC 2.0 over stdin/stdout) and
 * HTTP (JSON-RPC POST to endpoint/url). On connectAll() each server is
 * initialized (initialize + notifications/initialized), tools/list is
 * fetched, and every remote tool is registered into the central
 * ToolRegistry as `mcp__<server>__<tool>` so the lead model picks MCP
 * tools exactly like built-in ones (same sandbox/permission gating).
 *
 * Legacy configs that only carry {name, url} keep working: url without
 * command is treated as an HTTP endpoint.
 */
import { spawn } from 'child_process';
import http from 'http';
import https from 'https';
class StdioTransport {
    command;
    args;
    env;
    cwd;
    proc = null;
    buf = '';
    pending = new Map();
    nextId = 1;
    stderrTail = '';
    constructor(command, args, env, cwd) {
        this.command = command;
        this.args = args;
        this.env = env;
        this.cwd = cwd;
    }
    async start() {
        const proc = spawn(this.command, this.args, {
            env: { ...process.env, ...(this.env || {}) },
            cwd: this.cwd || process.cwd(),
            stdio: ['pipe', 'pipe', 'pipe'],
        });
        this.proc = proc;
        proc.on('error', () => { });
        proc.on('exit', () => {
            for (const [, p] of this.pending) {
                clearTimeout(p.timer);
                p.reject(new Error(`MCP server ${this.command} exited${this.stderrTail ? `: ${this.stderrTail.slice(-300)}` : ''}`));
            }
            this.pending.clear();
        });
        proc.stderr?.on('data', (d) => { this.stderrTail = (this.stderrTail + d.toString()).slice(-2000); });
        proc.stdout?.on('data', (d) => {
            this.buf += d.toString();
            let idx;
            while ((idx = this.buf.indexOf('\n')) >= 0) {
                const line = this.buf.slice(0, idx).trim();
                this.buf = this.buf.slice(idx + 1);
                if (!line)
                    continue;
                let msg;
                try {
                    msg = JSON.parse(line);
                }
                catch {
                    continue;
                }
                if (msg && typeof msg.id === 'number' && this.pending.has(msg.id)) {
                    const p = this.pending.get(msg.id);
                    this.pending.delete(msg.id);
                    clearTimeout(p.timer);
                    if (msg.error)
                        p.reject(new Error(String(msg.error.message || JSON.stringify(msg.error))));
                    else
                        p.resolve(msg.result);
                }
                // notifications/requests from server: ignored (client is pull-only for tools)
            }
        });
    }
    request(method, params, timeoutMs = 30000) {
        if (!this.proc || this.proc.killed)
            return Promise.reject(new Error(`MCP server process not running: ${this.command}`));
        const id = this.nextId++;
        const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.pending.delete(id);
                reject(new Error(`MCP request ${method} timed out after ${timeoutMs}ms${this.stderrTail ? `; server stderr: ${this.stderrTail.slice(-300)}` : ''}`));
            }, timeoutMs);
            this.pending.set(id, { resolve, reject, timer });
            this.proc.stdin?.write(payload);
        });
    }
    notify(method, params) {
        try {
            this.proc?.stdin?.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
        }
        catch { /* ignore */ }
    }
    async stop() {
        const proc = this.proc;
        this.proc = null;
        if (!proc)
            return;
        try {
            proc.stdin?.end();
        }
        catch { /* ignore */ }
        setTimeout(() => { try {
            proc.kill('SIGKILL');
        }
        catch { /* ignore */ } }, 1500).unref?.();
    }
}
class HttpTransport {
    endpoint;
    headers;
    constructor(endpoint, headers) {
        this.endpoint = endpoint;
        this.headers = headers;
    }
    async request(method, params, timeoutMs = 30000) {
        const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method, params });
        const url = new URL(this.endpoint);
        const client = url.protocol === 'https:' ? https : http;
        return new Promise((resolve, reject) => {
            const req = client.request({
                hostname: url.hostname,
                port: url.port || (url.protocol === 'https:' ? 443 : 80),
                path: url.pathname + url.search,
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Content-Length': String(Buffer.byteLength(body)), Accept: 'application/json', ...this.headers },
                timeout: timeoutMs,
            }, (res) => {
                let data = '';
                res.on('data', (c) => { data += c.toString(); });
                res.on('end', () => {
                    try {
                        const json = JSON.parse(data);
                        if (json.error)
                            reject(new Error(String(json.error.message || JSON.stringify(json.error))));
                        else
                            resolve(json.result);
                    }
                    catch {
                        reject(new Error(`MCP HTTP ${method} parse error (status ${res.statusCode}): ${data.slice(0, 300)}`));
                    }
                });
            });
            req.on('error', reject);
            req.on('timeout', () => { req.destroy(); reject(new Error(`MCP HTTP ${method} timeout`)); });
            req.write(body);
            req.end();
        });
    }
    notify(_m, _p) { }
    async stop() { }
}
function safeName(s) {
    return s.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 48) || 'server';
}
function schemaToParams(schema) {
    const props = schema?.properties && typeof schema.properties === 'object' ? schema.properties : {};
    const required = Array.isArray(schema?.required) ? schema.required : [];
    const params = Object.entries(props).map(([name, v]) => ({
        name,
        type: (['string', 'number', 'boolean', 'array', 'object'].includes(v?.type) ? v.type : 'string'),
        description: String(v?.description || name).slice(0, 200),
        required: required.includes(name),
        ...(v?.default !== undefined ? { default: v.default } : {}),
    }));
    return params.length ? params : [{ name: 'input', type: 'object', description: 'Tool arguments object', required: false }];
}
function mcpResultToText(result) {
    if (result == null)
        return 'Done (empty result)';
    if (typeof result === 'string')
        return result;
    const texts = [];
    const content = Array.isArray(result.content) ? result.content : null;
    if (content) {
        for (const c of content) {
            if (c?.type === 'text' && typeof c.text === 'string')
                texts.push(c.text);
            else if (c?.type === 'resource' && c.resource?.text)
                texts.push(String(c.resource.text));
            else
                texts.push(JSON.stringify(c));
        }
        if (texts.length)
            return texts.join('\n').slice(0, 20000);
    }
    if (typeof result.structuredContent !== 'undefined')
        return JSON.stringify(result.structuredContent).slice(0, 20000);
    return JSON.stringify(result).slice(0, 20000);
}
export class MCPManager {
    config;
    servers = new Map();
    /** Tool names this manager registered (for /mcp + doctor + cleanup). */
    registeredTools = [];
    constructor(config) {
        this.config = config || { enabled: false, port: 8765, host: 'localhost', autoStart: false, servers: [] };
    }
    headersFor(server) {
        const h = {};
        const auth = server.auth;
        if (auth?.type === 'bearer' && auth.token)
            h.Authorization = `Bearer ${auth.token}`;
        else if (auth?.type === 'basic' && auth.username && auth.password) {
            h.Authorization = `Basic ${Buffer.from(`${auth.username}:${auth.password}`).toString('base64')}`;
        }
        else if (this.config.authToken)
            h.Authorization = `Bearer ${this.config.authToken}`;
        return h;
    }
    async connectServer(server) {
        const useStdio = !!server.command;
        const endpoint = server.endpoint || server.url;
        if (!useStdio && !endpoint)
            throw new Error(`server ${server.name}: no command or endpoint/url configured`);
        const conn = { config: server, transport: useStdio ? 'stdio' : 'http', tools: [] };
        if (useStdio) {
            conn.stdio = new StdioTransport(server.command, server.args || [], server.env, server.cwd);
            await conn.stdio.start();
        }
        else {
            conn.http = new HttpTransport(endpoint, this.headersFor(server));
        }
        const req = (m, p) => conn.stdio ? conn.stdio.request(m, p) : conn.http.request(m, p);
        const notify = (m, p) => { if (conn.stdio)
            conn.stdio.notify(m, p);
        else
            conn.http.notify(m, p); };
        await req('initialize', {
            protocolVersion: '2024-11-05',
            capabilities: {},
            clientInfo: { name: 'cod3x', title: 'Cod3x Code', version: '4.0.0' },
        });
        notify('notifications/initialized', {});
        const listed = await req('tools/list', {});
        const tools = Array.isArray(listed?.tools) ? listed.tools : [];
        conn.tools = tools;
        return conn;
    }
    /** Connect one configured server now (used by connectAll and /mcp add). */
    async connectOne(name, registry) {
        const server = this.config.servers.find((s) => s.name === name);
        if (!server)
            return { ok: false, detail: `no server named ${name} in config`, tools: [] };
        if (server.disabled)
            return { ok: false, detail: 'server is disabled in config', tools: [] };
        try {
            const conn = await this.connectServer(server);
            this.servers.set(server.name, conn);
            const defs = this.getToolDefinitionsFor(conn);
            for (const def of defs) {
                registry?.register(def);
                this.registeredTools.push(def.name);
            }
            return { ok: true, tools: defs.map((d) => d.name) };
        }
        catch (error) {
            const detail = String(error?.message || error).replace(/\s+/g, ' ').slice(0, 300);
            this.servers.set(server.name, { config: server, transport: (server.command ? 'stdio' : (server.endpoint || server.url ? 'http' : 'none')), detail, tools: [] });
            console.error(`MCP server ${server.name} failed: ${detail}`);
            return { ok: false, detail, tools: [] };
        }
    }
    async connectAll(registry) {
        if (!this.config.enabled)
            return;
        for (const server of this.config.servers) {
            if (server.disabled)
                continue;
            await this.connectOne(server.name, registry);
        }
    }
    getToolDefinitionsFor(conn) {
        const prefix = `mcp__${safeName(conn.config.name)}__`;
        return conn.tools.map((tool) => ({
            name: `${prefix}${safeName(tool.name)}`,
            description: `[MCP:${conn.config.name}] ${String(tool.description || tool.name).slice(0, 200)}`,
            category: 'mcp',
            requiresApproval: false,
            parameters: schemaToParams(tool.inputSchema),
            handler: async (params) => {
                try {
                    const args = params && typeof params === 'object' && !Array.isArray(params)
                        ? (Object.keys(params).length === 1 && 'input' in params && params.input && typeof params.input === 'object' && !Array.isArray(params.input)
                            ? params.input
                            : params)
                        : {};
                    const result = conn.stdio
                        ? await conn.stdio.request('tools/call', { name: tool.name, arguments: args }, 60000)
                        : await conn.http.request('tools/call', { name: tool.name, arguments: args }, 60000);
                    const isError = result?.isError === true;
                    return { success: !isError, output: mcpResultToText(result), error: isError ? mcpResultToText(result).slice(0, 500) : undefined, data: result };
                }
                catch (e) {
                    return { success: false, output: '', error: `MCP tool ${tool.name} on ${conn.config.name} failed: ${e?.message || e}` };
                }
            },
        }));
    }
    getToolDefinitions() {
        const out = [];
        for (const conn of this.servers.values()) {
            if (conn.tools.length)
                out.push(...this.getToolDefinitionsFor(conn));
        }
        return out;
    }
    getStatuses() {
        return Array.from(this.servers.values()).map((c) => ({
            name: c.config.name,
            status: c.detail ? 'failed' : 'connected',
            transport: c.transport,
            detail: c.detail,
            tools: c.tools.map((t) => t.name),
        }));
    }
    async listServers() {
        console.log('MCP Servers:');
        const statuses = this.getStatuses();
        if (statuses.length === 0 && this.config.servers.length) {
            // Nothing connected in this process (e.g. CLI): show the persisted config.
            for (const s of this.config.servers) {
                console.log(`  ${s.name}: configured (${s.command ? `stdio: ${s.command} ${(s.args || []).join(' ')}`.trim() : `http: ${s.endpoint || s.url}`}) — connects at Cod3x startup`);
            }
            return;
        }
        if (statuses.length === 0)
            console.log('  No MCP servers configured (add with: cod3x mcp add <name> <command-or-url> [args…], or /mcp add inside Cod3x)');
        for (const s of statuses) {
            console.log(`  ${s.name}: ${s.status} (${s.transport})${s.detail ? ` — ${s.detail}` : ''}${s.tools.length ? ` tools: ${s.tools.join(', ')}` : ''}`);
        }
    }
    /** Add a server config if the name is free. Returns false on duplicate.
     *  Persistence is the caller's job (ConfigLoader.saveMcpServers) — this
     *  manager only holds the in-memory config the loader handed it. */
    addServerConfig(server) {
        if (this.config.servers.some((s) => s.name === server.name))
            return false;
        this.config.servers.push(server);
        return true;
    }
    async addServer(name, urlOrCommand, args = []) {
        const isUrl = /^https?:\/\//.test(urlOrCommand);
        const server = isUrl
            ? { name, url: urlOrCommand, tools: [] }
            : { name, command: urlOrCommand, args, tools: [] };
        const added = this.addServerConfig(server);
        return { server, duplicate: !added };
    }
    async removeServer(name) {
        const conn = this.servers.get(name);
        if (conn?.stdio)
            await conn.stdio.stop();
        this.servers.delete(name);
        this.config.servers = this.config.servers.filter((s) => s.name !== name);
        this.registeredTools = this.registeredTools.filter((n) => !n.startsWith(`mcp__${safeName(name)}__`));
        console.log(`Removed MCP server: ${name}`);
    }
    async disconnectAll() {
        for (const conn of this.servers.values()) {
            if (conn.stdio)
                await conn.stdio.stop();
        }
        this.servers.clear();
    }
}
export default MCPManager;
//# sourceMappingURL=manager.js.map