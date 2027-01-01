/**
 * ═══════════════════════════════════════════════════════════════
 * Web Search Tool - Cod3x Code v4.0 by CodexHaven
 *
 * Sources, in order:
 * 1. GitHub API directly when the query names a repo (owner/repo)
 *    or explicitly asks about GitHub (search/repositories)
 * 2. DuckDuckGo lite (the html.duckduckgo.com endpoint now answers
 *    bots with a 202 challenge page containing zero results)
 * 3. DuckDuckGo html (legacy parser, kept as fallback)
 * Failure to find anything is reported as a failure (success:false
 * with the attempted sources) — never as a successful empty result.
 * ═══════════════════════════════════════════════════════════════
 */
import { execFileSync } from 'child_process';
import https from 'https';
export const definition = {
    name: 'web_search',
    description: 'Search the web (GitHub repo lookup, DuckDuckGo). Use for current/external info; for a known URL use fetch_url instead.',
    category: 'network',
    requiresApproval: false,
    parameters: [
        { name: 'query', type: 'string', description: 'Search query, or a GitHub repo as owner/repo or github.com/owner/repo', required: true },
        { name: 'maxResults', type: 'number', description: 'Maximum results to return', required: false, default: 5 },
    ],
    handler: async (params, context) => {
        const query = String(params.query || '').trim();
        const maxResults = params.maxResults || 5;
        if (!query) {
            return { success: false, output: '', error: 'web_search requires a non-empty "query" parameter.' };
        }
        const tried = [];
        const format = (results, source) => ({
            success: true,
            output: results.map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}\n   ${r.snippet}`).filter((s) => !s.endsWith('   ')).join('\n\n'),
            data: { query, results: results.length, source },
        });
        // 1) GitHub repo named directly in the query
        const repoMatch = query.match(/(?:github\.com\/)?([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/);
        if (repoMatch && !/\s/.test(query.replace(repoMatch[0], '').trim())) {
            tried.push('github-api(repo)');
            try {
                const repo = await fetchJson(`https://api.github.com/repos/${repoMatch[1]}/${repoMatch[2]}`);
                if (repo && repo.full_name) {
                    return format([{
                            title: repo.full_name,
                            url: repo.html_url,
                            snippet: [
                                repo.description || 'No description.',
                                `Stars: ${repo.stargazers_count ?? '?'} · Forks: ${repo.forks_count ?? '?'} · Language: ${repo.language || 'n/a'}`,
                                `Updated: ${repo.pushed_at || repo.updated_at || 'n/a'}`,
                            ].join('\n   '),
                        }], 'github-api(repo)');
                }
            }
            catch { /* fall through to general search */ }
        }
        // 2) DuckDuckGo lite (works where the html endpoint challenges bots)
        tried.push('duckduckgo-lite');
        try {
            const url = `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`;
            const html = await fetchText(context, url);
            const results = parseLiteResults(html, maxResults);
            if (results.length)
                return format(results, 'duckduckgo-lite');
        }
        catch { /* fall through */ }
        // 3) Bing (DuckDuckGo rate-limits bots with a 202 challenge after a
        // few queries; Bing answers reliably from this device)
        tried.push('bing');
        try {
            const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}`;
            const html = await fetchText(context, url);
            const results = parseBingResults(html, maxResults);
            if (results.length)
                return format(results, 'bing');
        }
        catch { /* fall through */ }
        // 4) DuckDuckGo html (legacy)
        tried.push('duckduckgo-html');
        try {
            const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
            const html = await fetchText(context, url);
            const results = parseDuckDuckGoResults(html, maxResults);
            if (results.length)
                return format(results, 'duckduckgo-html');
        }
        catch { /* fall through */ }
        // 5) GitHub repository search when the query is about GitHub
        if (/github/i.test(query)) {
            tried.push('github-api(search)');
            try {
                const q = encodeURIComponent(query.replace(/github/gi, '').trim() || query);
                const data = await fetchJson(`https://api.github.com/search/repositories?q=${q}&per_page=${maxResults}`);
                const items = (data?.items || []).slice(0, maxResults);
                if (items.length) {
                    return format(items.map((r) => ({
                        title: r.full_name,
                        url: r.html_url,
                        snippet: `${r.description || 'No description.'} · ★${r.stargazers_count ?? 0} · ${r.language || 'n/a'}`,
                    })), 'github-api(search)');
                }
            }
            catch { /* fall through */ }
        }
        return {
            success: false,
            output: '',
            error: `No results found for "${query}" (tried: ${tried.join(', ')}). Try different keywords, or use fetch_url with a directly known URL (e.g. https://github.com/owner/repo).`,
        };
    },
};
function cleanText(s) {
    return s
        .replace(/<[^>]*>/g, '')
        .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"').replace(/&#0?39;/g, "'").replace(/&#x27;/gi, "'")
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
        .replace(/&amp;/gi, '&')
        .replace(/\s+/g, ' ')
        .trim();
}
function decodeDDGUrl(href) {
    let url = href.replace(/&amp;/gi, '&');
    if (url.startsWith('//'))
        url = 'https:' + url;
    try {
        const u = new URL(url);
        const uddg = u.searchParams.get('uddg');
        if (uddg)
            return uddg;
    }
    catch { /* keep raw */ }
    return url;
}
function parseLiteResults(html, max) {
    const titleRe = /<a[^>]*href="([^"]*)"[^>]*class=['"]result-link['"][^>]*>(.*?)<\/a>/gi;
    const snippetRe = /class=['"]result-snippet['"]>([\s\S]*?)<\/td>/gi;
    const titles = [];
    const snippets = [];
    let m;
    while ((m = titleRe.exec(html)) !== null && titles.length < max) {
        titles.push({ url: decodeDDGUrl(m[1]), title: cleanText(m[2]) });
    }
    while ((m = snippetRe.exec(html)) !== null && snippets.length < max) {
        snippets.push(cleanText(m[1]));
    }
    return titles.map((t, i) => ({ title: t.title, url: t.url, snippet: snippets[i] || '' }));
}
function decodeBingUrl(href) {
    const clean = href.replace(/&amp;/gi, '&');
    try {
        const u = new URL(clean);
        const token = u.searchParams.get('u');
        if (token && token.startsWith('a1')) {
            const decoded = Buffer.from(token.slice(2), 'base64').toString('utf-8');
            if (/^https?:\/\//.test(decoded))
                return decoded;
        }
    }
    catch { /* keep raw */ }
    return clean;
}
function parseBingResults(html, max) {
    const results = [];
    const blockRe = /<li class="b_algo"[^>]*>([\s\S]*?)<\/li>/gi;
    let block;
    while ((block = blockRe.exec(html)) !== null && results.length < max) {
        const body = block[1];
        const titleM = body.match(/<h2[^>]*><a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/i);
        if (!titleM)
            continue;
        const snippetM = body.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
        results.push({
            title: cleanText(titleM[2]),
            url: decodeBingUrl(titleM[1]),
            snippet: snippetM ? cleanText(snippetM[1]) : '',
        });
    }
    return results;
}
function parseDuckDuckGoResults(html, max) {
    const results = [];
    const resultRegex = /<a[^>]*class="result__a"[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/gi;
    const snippetRegex = /<a[^>]*class="result__snippet"[^>]*>(.*?)<\/a>/gi;
    let titleMatch;
    let snippetMatch;
    const titles = [];
    const snippets = [];
    while ((titleMatch = resultRegex.exec(html)) !== null && titles.length < max) {
        titles.push({ url: decodeDDGUrl(titleMatch[1]), title: cleanText(titleMatch[2]) });
    }
    while ((snippetMatch = snippetRegex.exec(html)) !== null && snippets.length < max) {
        snippets.push(cleanText(snippetMatch[1]));
    }
    for (let i = 0; i < titles.length; i++) {
        results.push({ title: titles[i].title, url: titles[i].url, snippet: snippets[i] || '' });
    }
    return results;
}
/** Fetch text via curl on Termux (better TLS/UA behaviour), else https. */
async function fetchText(context, url) {
    if (context.platform.isTermux || context.platform.isMobile) {
        try {
            const out = execFileSync('curl', ['-s', '-L', '--max-time', '15', '-A', 'Mozilla/5.0', '-w', '\nHTTP:%{http_code}', url], { encoding: 'utf-8', timeout: 20000, maxBuffer: 4 * 1024 * 1024 });
            const idx = out.lastIndexOf('\nHTTP:');
            if (idx >= 0) {
                const code = parseInt(out.slice(idx + 6).trim(), 10);
                if (code >= 400 || code === 202)
                    throw new Error(`HTTP ${code}`);
                return out.slice(0, idx);
            }
            return out;
        }
        catch (e) {
            if (e?.message?.startsWith('HTTP '))
                throw e;
            // fall through to Node fetch
        }
    }
    return fetchWithNode(url);
}
async function fetchJson(url) {
    const body = await fetchWithNode(url, { Accept: 'application/vnd.github+json' });
    return JSON.parse(body);
}
function fetchWithNode(url, extraHeaders = {}) {
    return new Promise((resolve, reject) => {
        const req = https.get(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.5',
                ...extraHeaders,
            },
            timeout: 15000,
        }, (res) => {
            if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                fetchWithNode(res.headers.location, extraHeaders).then(resolve).catch(reject);
                return;
            }
            if (!res.statusCode || res.statusCode >= 400 || res.statusCode === 202) {
                res.resume();
                reject(new Error(`HTTP ${res.statusCode}`));
                return;
            }
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => resolve(data));
        });
        req.on('error', reject);
        req.on('timeout', () => { req.destroy(); reject(new Error('Timeout')); });
    });
}
export default definition;
//# sourceMappingURL=web-search.js.map