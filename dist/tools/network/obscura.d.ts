import { ToolDefinition } from '@codex-types/index';
/**
 * Obscura fetch tool - drives the Obscura headless browser engine
 * (Rust, no Chromium) via its CLI:
 *   obscura fetch <url> --dump <text|html|links|markdown|assets|original>
 *   obscura fetch <url> --eval "<js>" [--selector <css>] [--wait-until load|domcontentloaded|networkidle0]
 *   obscura fetch <url> -s <file.png>
 */
export declare const definition: ToolDefinition;
//# sourceMappingURL=obscura.d.ts.map