/**
 * ═══════════════════════════════════════════════════════════════
 * Custom/OpenAI-Compatible Provider - Cod3x Code v4.0
 * Developed by CodexHaven
 * 
 * Generic provider for any OpenAI-compatible API endpoint
 * ═══════════════════════════════════════════════════════════════
 */

import http from 'http';
import https from 'https';
import { URL } from 'url';
import { LLMProvider, ChatMessage, LLMOptions, Logger } from '@codex-types/index';

export class CustomProvider implements LLMProvider {
  id = 'custom' as const;
  name = 'Custom/OpenAI-Compatible';
  models: string[] = [];

  private apiKey: string;
  private baseURL: string;
  private logger: Logger;

  constructor(baseURL?: string, apiKey?: string, logger?: Logger) {
    this.baseURL = baseURL || process.env.COD3X_CUSTOM_BASE_URL || 'http://localhost:11434/v1';
    this.apiKey = apiKey || process.env.COD3X_CUSTOM_API_KEY || '';
    this.logger = logger || console as unknown as Logger;
  }

  async isAvailable(): Promise<boolean> {
    return new Promise((resolve) => {
      try {
        const url = new URL(this.baseURL + '/models');
        const client = url.protocol === 'https:' ? https : http;
        const headers: Record<string, string> = {};
        if (this.apiKey) headers['Authorization'] = `Bearer ${this.apiKey}`;

        const req = client.request({
          hostname: url.hostname,
          port: url.port || (url.protocol === 'https:' ? 443 : 80),
          path: url.pathname,
          method: 'GET',
          headers,
          timeout: 5000,
        }, (res) => {
          if (res.statusCode !== 200) { resolve(false); return; }
          let body = '';
          res.on('data', (chunk: Buffer) => { body += chunk; });
          res.on('end', () => {
            try {
              const json = JSON.parse(body);
              const ids = (json?.data || []).map((m: any) => m?.id).filter(Boolean);
              if (ids.length > 0) this.models = ids.slice(0, 100);
            } catch { /* keep existing models list */ }
            resolve(true);
          });
        });
        req.on('error', () => resolve(false));
        req.on('timeout', () => { req.destroy(); resolve(false); });
        req.end();
      } catch {
        resolve(false);
      }
    });
  }

  async chat(messages: ChatMessage[], options?: LLMOptions): Promise<string> {
    const data = JSON.stringify({
      model: options?.model || 'default',
      messages: messages.map(m => ({ role: m.role, content: m.content })),
      max_tokens: options?.maxTokens || 4096,
      temperature: options?.temperature ?? 0.7,
      top_p: options?.topP ?? 1.0,
      stream: false,
    });

    return this.makeRequest(data);
  }

  async stream(messages: ChatMessage[], onToken: (token: string) => void, options?: LLMOptions): Promise<string> {
    const data = JSON.stringify({
      model: options?.model || 'default',
      messages: messages.map(m => ({ role: m.role, content: m.content })),
      max_tokens: options?.maxTokens || 4096,
      temperature: options?.temperature ?? 0.7,
      stream: true,
    });

    return this.makeStreamingRequest(data, onToken);
  }

  countTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }

  private makeRequest(data: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const url = new URL(this.baseURL + '/chat/completions');
      const client = url.protocol === 'https:' ? https : http;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Content-Length': String(Buffer.byteLength(data)),
      };
      if (this.apiKey) headers['Authorization'] = `Bearer ${this.apiKey}`;

      const req = client.request({
        hostname: url.hostname,
        port: url.port || (url.protocol === 'https:' ? 443 : 80),
        path: url.pathname,
        method: 'POST',
        headers,
        timeout: 120000,
      }, (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          try {
            const json = JSON.parse(body);
            if (json.choices?.[0]?.message?.content) {
              resolve(json.choices[0].message.content);
            } else if (json.error) {
              reject(new Error(`Custom API error: ${json.error.message || json.error}`));
            } else {
              reject(new Error('Unexpected response from custom API'));
            }
          } catch {
            reject(new Error(`Parse error: ${body.slice(0, 200)}`));
          }
        });
      });
      req.on('error', (e) => reject(new Error(`Request failed: ${e.message}`)));
      req.on('timeout', () => { req.destroy(); reject(new Error('Request timeout')); });
      req.write(data);
      req.end();
    });
  }

  private makeStreamingRequest(data: string, onToken: (token: string) => void): Promise<string> {
    return new Promise((resolve, reject) => {
      const url = new URL(this.baseURL + '/chat/completions');
      const client = url.protocol === 'https:' ? https : http;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Content-Length': String(Buffer.byteLength(data)),
        'Accept': 'text/event-stream',
      };
      if (this.apiKey) headers['Authorization'] = `Bearer ${this.apiKey}`;

      let fullText = '';
      // Timers: some endpoints queue for minutes before the first token
      // (or stall mid-stream). Fail over to the next provider instead of
      // leaving the user staring at "Streaming..." indefinitely.
      let firstTokenTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
        req.destroy();
        if (fullText) resolve(fullText);
        else reject(new Error('Stream timeout: no first token within 60s (provider queued/unreachable?)'));
      }, 60000);
      let idleTimer: ReturnType<typeof setTimeout> | null = null;
      const armIdle = () => {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          req.destroy();
          if (fullText) resolve(fullText);
          else reject(new Error('Stream timeout: no data for 90s'));
        }, 90000);
      };
      const clearTimers = () => {
        if (firstTokenTimer) { clearTimeout(firstTokenTimer); firstTokenTimer = null; }
        if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
      };
      const req = client.request({
        hostname: url.hostname,
        port: url.port || (url.protocol === 'https:' ? 443 : 80),
        path: url.pathname,
        method: 'POST',
        headers,
        timeout: 300000,
      }, (res) => {
        armIdle();
        if ((res.statusCode || 0) >= 400) {
          let errBody = '';
          res.on('data', (chunk: Buffer) => { errBody += chunk; armIdle(); });
          res.on('end', () => { clearTimers(); reject(new Error(`Custom API error ${res.statusCode}: ${errBody.slice(0, 300)}`)); });
          return;
        }
        // Buffer partial SSE lines: a JSON event split across TCP chunks
        // previously failed to parse and its content (often a tool-call
        // fragment) was silently dropped.
        let buf = '';
        const handleLine = (line: string) => {
          if (!line.startsWith('data: ')) return;
          const jsonStr = line.slice(6);
          if (jsonStr === '[DONE]') return;
          try {
            const json = JSON.parse(jsonStr);
            const content = json.choices?.[0]?.delta?.content || '';
            if (content) {
              if (firstTokenTimer) { clearTimeout(firstTokenTimer); firstTokenTimer = null; }
              fullText += content;
              onToken(content);
            }
          } catch {
            // Ignore malformed/partial events
          }
        };
        res.on('data', (chunk: Buffer) => {
          armIdle();
          buf += chunk.toString();
          const lines = buf.split('\n');
          buf = lines.pop() || '';
          for (const line of lines) handleLine(line);
        });
        res.on('end', () => {
          clearTimers();
          if (buf) handleLine(buf);
          if (fullText) resolve(fullText);
          else reject(new Error('Stream ended with no content (empty response from provider)'));
        });
      });
      req.on('error', (e) => {
        clearTimers();
        if (fullText) resolve(fullText);
        else reject(new Error(`Stream error: ${e.message}`));
      });
      req.on('timeout', () => {
        clearTimers();
        req.destroy();
        if (fullText) resolve(fullText);
        else reject(new Error('Stream timeout'));
      });
      req.write(data);
      req.end();
    });
  }
}

export default CustomProvider;
