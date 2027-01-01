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
 * - Self-provisioning: if no `opencode` is on PATH, Cod3x installs the
 *   official binary on first use — the user never has to install OpenCode
 *   separately. On Termux/Android that is `pkg install -y opencode`
 *   (the GitHub linux binary is glibc and won't run on Android); elsewhere
 *   the GitHub release (anomalyco/opencode, SHA256SUMS-verified) lands in
 *   ~/.cod3x/bin. COD3X_OPENCODE_NO_PROVISION=1 opts out.
 * - Server handling: each run passes `--standalone`, which starts a
 *   private throwaway `opencode serve` for that invocation — no server
 *   needs to be running beforehand. Set COD3X_OPENCODE_SERVER=http://…
 *   to reuse an already-running server instead (faster: warm model +
 *   shared session). `ensureServer()` can also spawn a long-lived
 *   `opencode serve` on demand for COD3X_OPENCODE_SERVER=spawn.
 * ═══════════════════════════════════════════════════════════════
 */
import { execFile, spawn } from 'child_process';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
const DEFAULT_MODEL = 'opencode/muse-ember-1.1-free';
const OPENCODE_REPO = 'anomalyco/opencode';
const OPENCODE_API = `https://api.github.com/repos/${OPENCODE_REPO}/releases/latest`;
/** Map this platform/arch to a release asset filename, or null if unsupported. */
export function releaseAssetFor(platform = process.platform, arch = process.arch) {
    const a = arch === 'arm64' ? 'arm64' : arch === 'x64' ? 'x64' : null;
    if (!a)
        return null;
    if (platform === 'linux' || platform === 'android')
        return `opencode-linux-${a}.tar.gz`;
    if (platform === 'darwin')
        return `opencode-darwin-${a}.zip`;
    if (platform === 'win32')
        return `opencode-windows-${a}.zip`;
    return null;
}
/** Managed binary location: ~/.cod3x/bin/opencode (portable data/ handled by caller via COD3X_OPENCODE_BIN). */
export function managedBinPath() {
    const name = process.platform === 'win32' ? 'opencode.exe' : 'opencode';
    return path.join(os.homedir(), '.cod3x', 'bin', name);
}
function sha256Hex(data) {
    return crypto.createHash('sha256').update(data).digest('hex');
}
/** Extract trimmed assistant text parts from `opencode run --format json` stdout. */
export function extractTextParts(stdout) {
    const parts = [];
    for (const line of stdout.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('{'))
            continue;
        try {
            const evt = JSON.parse(trimmed);
            if (evt?.type === 'text' && evt?.part?.type === 'text' && evt.part.text) {
                const text = String(evt.part.text).trim();
                if (text)
                    parts.push(text);
            }
        }
        catch {
            // ignore non-JSON lines (banners/warnings on stdout)
        }
    }
    return parts;
}
export class OpencodeLocalProvider {
    id = 'opencode-local';
    name = 'OpenCode (local binary)';
    models = [
        'opencode/muse-ember-1.1-free',
        'opencode/deepseek-v4.1-flash-free',
        'opencode/big-pickle',
        'opencode/mimo-v2.6-flash-free',
        'opencode/iceman-free',
        'opencode/hy4-flash-free',
    ];
    bin;
    logger;
    currentChild = null;
    serverChild = null;
    serverUrl = null;
    serverReady = null;
    binExplicit;
    provisionPromise = null;
    constructor(bin, logger) {
        const explicit = bin || process.env.COD3X_OPENCODE_BIN || '';
        this.binExplicit = !!explicit;
        // Default to the managed path when it exists; otherwise 'opencode' on
        // PATH. ensureBinary() re-resolves (and provisions) before every run.
        this.bin = explicit || (fsSync.existsSync(managedBinPath()) ? managedBinPath() : 'opencode');
        this.logger = logger || console;
    }
    async binWorks(p) {
        return new Promise((resolve) => {
            execFile(p, ['--version'], { timeout: 5000 }, (err) => resolve(!err));
        });
    }
    /**
     * Resolve a runnable opencode binary:
     * 1. explicit COD3X_OPENCODE_BIN / constructor arg (as-is, never overwritten)
     * 2. managed ~/.cod3x/bin/opencode if it works
     * 3. `opencode` on PATH if it works
     * 4. download the official release (SHA256SUMS-verified) into ~/.cod3x/bin
     * Returns the path, or throws with install guidance.
     */
    async ensureBinary() {
        if (this.binExplicit)
            return this.bin;
        if (await this.binWorks(this.bin))
            return this.bin;
        const managed = managedBinPath();
        if (this.bin !== managed && fsSync.existsSync(managed) && (await this.binWorks(managed))) {
            this.bin = managed;
            return this.bin;
        }
        if (this.bin !== 'opencode' && (await this.binWorks('opencode'))) {
            this.bin = 'opencode';
            return this.bin;
        }
        if (process.env.COD3X_OPENCODE_NO_PROVISION === '1') {
            throw new Error('opencode binary not found on PATH and provisioning is disabled (COD3X_OPENCODE_NO_PROVISION=1). Install OpenCode (https://opencode.ai) or set COD3X_OPENCODE_BIN.');
        }
        if (!this.provisionPromise)
            this.provisionPromise = this.provision().catch((e) => { this.provisionPromise = null; throw e; });
        return this.provisionPromise;
    }
    /**
     * Termux route: the upstream linux tarball is a glibc binary and cannot
     * run on Android, so on Termux/Android provisioning means the distro
     * package (`pkg install -y opencode`), which puts a working binary on
     * PATH. Returns the resolved path, or null to fall through to download.
     */
    async provisionTermux() {
        const isTermux = process.platform === 'android' || !!process.env.TERMUX_VERSION;
        if (!isTermux)
            return null;
        const log = (m) => { try {
            this.logger.info?.(m);
        }
        catch { /* ignore */ } };
        log('opencode not found on Termux — installing via pkg (one-time)…');
        await new Promise((resolveP, rejectP) => {
            execFile('pkg', ['install', '-y', 'opencode'], { timeout: 600000, maxBuffer: 16 * 1024 * 1024 }, (err) => (err ? rejectP(err) : resolveP()));
        });
        if (await this.binWorks('opencode')) {
            this.bin = 'opencode';
            return 'opencode';
        }
        const managed = managedBinPath();
        if (fsSync.existsSync(managed) && (await this.binWorks(managed))) {
            this.bin = managed;
            return managed;
        }
        throw new Error('pkg install finished but `opencode` still does not run. Check `pkg install -y opencode` manually, or set COD3X_OPENCODE_BIN.');
    }
    /** Install the official binary: Termux package first, else verified download. */
    async provision() {
        const viaPkg = await this.provisionTermux();
        if (viaPkg)
            return viaPkg;
        const asset = releaseAssetFor();
        if (!asset)
            throw new Error(`Cannot provision OpenCode: unsupported platform ${process.platform}/${process.arch}. Install OpenCode manually (https://opencode.ai) or set COD3X_OPENCODE_BIN.`);
        const log = (m) => { try {
            this.logger.info?.(m);
        }
        catch { /* ignore */ } };
        log(`opencode not found — downloading ${asset} from ${OPENCODE_REPO} (one-time, ~130 MB)…`);
        const releaseRes = await fetch(OPENCODE_API, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'cod3x' }, signal: AbortSignal.timeout(30000) });
        if (!releaseRes.ok)
            throw new Error(`Provisioning failed: GitHub release lookup HTTP ${releaseRes.status}`);
        const release = await releaseRes.json();
        const tag = release.tag_name || '';
        const assets = Array.isArray(release.assets) ? release.assets : [];
        const assetEntry = assets.find((a) => a.name === asset);
        const sumsEntry = assets.find((a) => a.name === 'SHA256SUMS');
        if (!tag || !assetEntry?.browser_download_url || !sumsEntry?.browser_download_url) {
            throw new Error(`Provisioning failed: release ${tag || '(unknown)'} is missing ${asset} or SHA256SUMS.`);
        }
        const sumsRes = await fetch(sumsEntry.browser_download_url, { signal: AbortSignal.timeout(30000) });
        if (!sumsRes.ok)
            throw new Error(`Provisioning failed: SHA256SUMS download HTTP ${sumsRes.status}`);
        const sumsText = await sumsRes.text();
        const expected = sumsText.split('\n')
            .map((l) => l.trim().split(/\s+/))
            .find(([, name]) => name === asset)?.[0]?.toLowerCase();
        if (!expected)
            throw new Error(`Provisioning failed: no checksum entry for ${asset} in SHA256SUMS.`);
        const res = await fetch(assetEntry.browser_download_url, { redirect: 'follow', signal: AbortSignal.timeout(600000) });
        if (!res.ok || !res.body)
            throw new Error(`Provisioning failed: ${asset} download HTTP ${res.status}`);
        const chunks = [];
        for await (const chunk of res.body)
            chunks.push(Buffer.from(chunk));
        const buf = Buffer.concat(chunks);
        const actual = sha256Hex(buf);
        if (actual !== expected) {
            throw new Error(`Provisioning failed: checksum mismatch for ${asset} (expected ${expected.slice(0, 12)}…, got ${actual.slice(0, 12)}…). Refusing to install.`);
        }
        log(`Checksum verified (${asset}, ${(buf.length / 1048576).toFixed(0)} MB). Installing…`);
        const dest = managedBinPath();
        const dir = path.dirname(dest);
        await fs.mkdir(dir, { recursive: true });
        const archivePath = path.join(dir, `.download-${asset}`);
        await fs.writeFile(archivePath, buf);
        try {
            if (asset.endsWith('.tar.gz')) {
                await new Promise((resolveP, rejectP) => {
                    execFile('tar', ['-xzf', archivePath, '-C', dir], (err) => (err ? rejectP(err) : resolveP()));
                });
            }
            else if (asset.endsWith('.zip')) {
                await new Promise((resolveP, rejectP) => {
                    execFile('unzip', ['-o', archivePath, '-d', dir], (err) => (err ? rejectP(err) : resolveP()));
                });
            }
            else {
                throw new Error(`Unsupported archive type: ${asset}`);
            }
        }
        finally {
            await fs.rm(archivePath, { force: true }).catch(() => { });
        }
        const installed = [dest, path.join(dir, 'opencode')].find((p) => fsSync.existsSync(p)) || dest;
        if (process.platform !== 'win32') {
            try {
                await fs.chmod(installed, 0o755);
            }
            catch { /* best-effort */ }
        }
        if (!(await this.binWorks(installed))) {
            throw new Error(`Provisioning installed ${installed} but it does not run on this platform. Install OpenCode manually (https://opencode.ai) or set COD3X_OPENCODE_BIN.`);
        }
        this.bin = installed;
        log(`OpenCode provisioned at ${installed}.`);
        return installed;
    }
    /**
     * Server URL to attach runs to, if any:
     * - COD3X_OPENCODE_SERVER=http://host:port → reuse that server.
     * - COD3X_OPENCODE_SERVER=spawn → managed `opencode serve` (ensureServer).
     * - unset → null: each run uses --standalone (private throwaway server).
     */
    configuredServer() {
        const v = (process.env.COD3X_OPENCODE_SERVER || '').trim();
        if (!v || v === 'standalone')
            return null;
        return v;
    }
    /** Ensure a managed `opencode serve` is up (only for =spawn mode). */
    async ensureServer() {
        if (this.serverReady)
            return this.serverReady;
        const url = this.configuredServer();
        if (!url || url !== 'spawn')
            return false;
        this.serverReady = (async () => {
            for (let port = 4096; port <= 4105; port++) {
                const candidate = `http://127.0.0.1:${port}`;
                if (await this.probeServer(candidate)) {
                    this.serverUrl = candidate;
                    return true;
                }
            }
            const port = 4096;
            let bin;
            try {
                bin = await this.ensureBinary();
            }
            catch {
                return false;
            }
            try {
                this.serverChild = spawn(bin, ['serve', '--hostname', '127.0.0.1', '--port', String(port)], { stdio: 'ignore', detached: false });
                this.serverChild.on('error', () => { });
            }
            catch {
                return false;
            }
            for (let i = 0; i < 30; i++) {
                await new Promise((r) => setTimeout(r, 500));
                if (await this.probeServer(`http://127.0.0.1:${port}`)) {
                    this.serverUrl = `http://127.0.0.1:${port}`;
                    return true;
                }
            }
            return false;
        })();
        return this.serverReady;
    }
    async probeServer(url) {
        try {
            const res = await fetch(`${url.replace(/\/+$/, '')}/global/health`, { signal: AbortSignal.timeout(2000) });
            return res.ok;
        }
        catch {
            return false;
        }
    }
    /** Stop a serve process this provider spawned. Never touches user servers. */
    shutdown() {
        try {
            this.serverChild?.kill('SIGTERM');
        }
        catch { /* already gone */ }
        this.serverChild = null;
        this.serverUrl = null;
        this.serverReady = null;
    }
    /** Map a requested model name to a full `opencode/<model>` id. */
    modelFor(model) {
        const fallback = process.env.COD3X_OPENCODE_MODEL || DEFAULT_MODEL;
        if (!model)
            return fallback;
        if (model.startsWith('opencode/'))
            return model;
        if (model.endsWith('-free') || model === 'big-pickle')
            return `opencode/${model}`;
        return fallback;
    }
    async isAvailable() {
        // Cheap probe only (PATH/managed hit) — provisioning a ~130 MB binary
        // during a startup sweep would stall the TUI. ensureBinary() in chat()
        // is where first-use provisioning happens.
        // An explicitly configured binary is authoritative: if it does not
        // run, report unavailable rather than silently falling back to a
        // different opencode that happens to be on PATH.
        if (this.binExplicit)
            return this.binWorks(this.bin);
        if (await this.binWorks(this.bin))
            return true;
        const managed = managedBinPath();
        if (this.bin !== managed && fsSync.existsSync(managed))
            return this.binWorks(managed);
        if (this.bin !== 'opencode')
            return this.binWorks('opencode');
        return false;
    }
    flatten(messages) {
        const transcript = messages
            .map((m) => `[${m.role}]\n${m.content}`)
            .join('\n\n');
        return `${transcript}\n\nIMPORTANT BACKEND MODE: You are the language model behind Cod3x Code, not the outer agent. Do NOT call your own tools, read files, or run commands yourself, and do not merely describe actions. Reply with plain text only. If a Cod3x tool is needed, emit it exactly in the <cod3x-tool>name</cod3x-tool><cod3x-params>{...}</cod3x-params> format from the system instructions and nothing else.\n\n[assistant]\nRespond to the last user message.`;
    }
    async chat(messages, options) {
        const bin = await this.ensureBinary();
        const model = this.modelFor(options?.model);
        const prompt = this.flatten(messages);
        // Server routing: an explicit COD3X_OPENCODE_SERVER URL (or a spawned
        // managed serve) is reused; otherwise --standalone gives each run a
        // private server, so no `opencode serve` needs to be running first.
        const configured = this.configuredServer();
        let serverArgs = ['--standalone'];
        if (configured && configured !== 'spawn') {
            serverArgs = ['--server', configured];
        }
        else if (configured === 'spawn') {
            if (await this.ensureServer() && this.serverUrl)
                serverArgs = ['--server', this.serverUrl];
        }
        return new Promise((resolve, reject) => {
            const child = execFile(bin, ['run', ...serverArgs, '--format', 'json', '-m', model, prompt], { timeout: 300000, maxBuffer: 16 * 1024 * 1024 }, (err, stdout) => {
                if (this.currentChild === child)
                    this.currentChild = null;
                const texts = extractTextParts(stdout);
                if (texts.length > 0) {
                    resolve(texts.join('\n\n'));
                }
                else if (err) {
                    reject(new Error(`opencode run failed (${model}): ${err.message}`));
                }
                else {
                    reject(new Error('opencode run returned no text output'));
                }
            });
            this.currentChild = child;
        });
    }
    async stream(messages, onToken, options) {
        const full = await this.chat(messages, options);
        onToken(full);
        return full;
    }
    cancel() {
        try {
            this.currentChild?.kill('SIGTERM');
        }
        catch { /* already gone */ }
        this.currentChild = null;
    }
    countTokens(text) {
        return Math.ceil(text.length / 4);
    }
}
export default OpencodeLocalProvider;
//# sourceMappingURL=opencode-local-provider.js.map