/**
 * Tool requirement availability — the app knows what is installed in
 * its environment before calling tools, checks requirements on demand,
 * auto-installs known packages on Termux (pkg), and otherwise fails
 * with install guidance the model (or user) can act on.
 */
import { execFileSync, execSync } from 'child_process';
const availCache = new Map();
const installAttempted = new Set();
/** Alternative binary names that satisfy a requirement. */
const ALIASES = {
    chromium: ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'chrome'],
    python3: ['python3', 'python'],
    python: ['python', 'python3'],
};
/** Termux install commands per binary (known-safe, non-interactive). */
const TERMUX_INSTALL = {
    python3: { cmd: 'pkg install -y python', auto: true },
    python: { cmd: 'pkg install -y python', auto: true },
    pip3: { cmd: 'pkg install -y python', auto: true },
    pip: { cmd: 'pkg install -y python', auto: true },
    node: { cmd: 'pkg install -y nodejs', auto: true },
    npm: { cmd: 'pkg install -y nodejs', auto: true },
    npx: { cmd: 'pkg install -y nodejs', auto: true },
    git: { cmd: 'pkg install -y git', auto: true },
    curl: { cmd: 'pkg install -y curl', auto: true },
    wget: { cmd: 'pkg install -y wget', auto: true },
    jq: { cmd: 'pkg install -y jq', auto: true },
    rg: { cmd: 'pkg install -y ripgrep', auto: true },
    ffmpeg: { cmd: 'pkg install -y ffmpeg', auto: true },
    sqlite3: { cmd: 'pkg install -y sqlite', auto: true },
    zip: { cmd: 'pkg install -y zip', auto: true },
    unzip: { cmd: 'pkg install -y unzip', auto: true },
    tar: { cmd: 'pkg install -y tar', auto: true },
    go: { cmd: 'pkg install -y golang', auto: true },
    gofmt: { cmd: 'pkg install -y golang', auto: true },
    black: { cmd: 'pkg install -y python && pip3 install black', auto: true },
    pytest: { cmd: 'pkg install -y python && pip3 install pytest', auto: true },
    chromium: { cmd: 'pkg install -y chromium', auto: false },
    rustfmt: { cmd: 'pkg install -y rustup && rustup component add rustfmt', auto: false },
    ruff: { cmd: 'pkg install -y python && pip3 install ruff', auto: false },
    psql: { cmd: 'pkg install -y postgresql', auto: false },
    obscura: {
        cmd: 'arch=$(uname -m); case $arch in aarch64) a=aarch64;; x86_64) a=x86_64;; *) echo "unsupported arch: $arch" >&2; exit 1;; esac; d=/data/data/com.termux/files/usr/tmp; mkdir -p $d; curl -sL -o $d/obscura.tar.gz https://github.com/h4ckf0r0day/obscura/releases/latest/download/obscura-$a-linux.tar.gz && tar xzf $d/obscura.tar.gz -C /data/data/com.termux/files/usr/bin && chmod +x /data/data/com.termux/files/usr/bin/obscura',
        auto: true,
    },
};
const KNOWN_BINARIES = [
    'git', 'python3', 'node', 'npm', 'curl', 'wget', 'jq', 'rg', 'ffmpeg',
    'sqlite3', 'go', 'zip', 'unzip', 'chromium', 'black', 'pytest', 'obscura',
];
function augmentedEnv() {
    const prefixBin = process.env.PREFIX ? `${process.env.PREFIX}/bin` : '';
    return { ...process.env, PATH: prefixBin ? `${prefixBin}:${process.env.PATH || ''}` : process.env.PATH };
}
export function binaryAvailable(name) {
    const candidates = ALIASES[name] || [name];
    for (const candidate of candidates) {
        if (!/^[A-Za-z0-9._-]+$/.test(candidate))
            continue;
        const cached = availCache.get(candidate);
        if (cached !== undefined) {
            if (cached)
                return true;
            continue;
        }
        let ok = false;
        try {
            // No shell: candidate is regex-validated above, and `which` does the
            // PATH lookup without a shell interpreting anything.
            execFileSync('which', [candidate], { env: augmentedEnv(), timeout: 5000, stdio: 'pipe' });
            ok = true;
        }
        catch {
            ok = false;
        }
        availCache.set(candidate, ok);
        if (ok)
            return true;
    }
    return false;
}
/**
 * Ensure a binary is available. On Termux, known packages are
 * auto-installed once per binary per session; failures and unknown
 * binaries return guidance instead of a cryptic ENOENT deep inside
 * a tool handler.
 */
export function ensureBinary(name, isTermux) {
    const bin = (name || '').split('/').pop() || name;
    if (!/^[A-Za-z0-9._-]+$/.test(bin))
        return { ok: true }; // let the handler surface its own error
    if (binaryAvailable(bin))
        return { ok: true };
    const entry = TERMUX_INSTALL[bin];
    const envLabel = isTermux ? 'Termux' : process.platform;
    const guidance = entry
        ? `Install it first: ${entry.cmd}`
        : isTermux
            ? `Install it first: pkg install -y ${bin}`
            : `Install '${bin}' with your package manager, then retry.`;
    if (isTermux && entry?.auto && !installAttempted.has(bin)) {
        installAttempted.add(bin);
        try {
            execSync(entry.cmd, { env: augmentedEnv(), timeout: 240000, stdio: 'pipe', maxBuffer: 8 * 1024 * 1024 });
        }
        catch (e) {
            const detail = String(e?.stderr?.toString() || e?.message || '').replace(/\s+/g, ' ').trim().slice(0, 200);
            return {
                ok: false,
                message: `'${bin}' is not installed in this environment (${envLabel}). Auto-install attempted (${entry.cmd}) but failed${detail ? `: ${detail}` : ''}. ${guidance}, then retry.`,
            };
        }
        availCache.delete(bin);
        for (const alias of ALIASES[bin] || [])
            availCache.delete(alias);
        if (binaryAvailable(bin))
            return { ok: true, installed: true };
        return { ok: false, message: `'${bin}' auto-install attempted (${entry.cmd}) but it is still not on PATH. ${guidance}, then retry.` };
    }
    return { ok: false, message: `'${bin}' is not installed in this environment (${envLabel}). ${guidance}, then retry this tool.` };
}
/** Requirements for a tool: declared plus category-implied (git category needs git). */
export function toolRequirements(tool) {
    const reqs = [...(tool.requires || [])];
    if (tool.category === 'git' && !reqs.includes('git'))
        reqs.push('git');
    return Array.from(new Set(reqs));
}
export function installedSummary() {
    const present = [];
    const missing = [];
    for (const bin of KNOWN_BINARIES) {
        (binaryAvailable(bin) ? present : missing).push(bin);
    }
    return { present, missing };
}
//# sourceMappingURL=availability.js.map