/**
 * Slash-command registry for the chat UI (pure data + filtering,
 * unit-testable without Ink).
 */

export interface SlashCommand {
  name: string;
  description: string;
  args?: string;
  aliases?: string[];
}

export const SLASH_COMMANDS: SlashCommand[] = [
  { name: 'exit', description: 'Exit Cod3x', aliases: ['quit'] },
  { name: 'models', description: 'Show or switch model', args: '[name]', aliases: ['model'] },
  { name: 'provider', description: 'Show or switch provider', args: '[name]', aliases: ['providers'] },
  { name: 'sessions', description: 'List session tabs (unlimited)' },
  { name: 'theme', description: 'Show or switch theme', args: '[name]' },
  { name: 'settings', description: 'Settings hub (model/provider/theme/...)', args: '[section]', aliases: ['setting'] },
  { name: 'status', description: 'Show status' },
  { name: 'tools', description: 'List all tools' },
  { name: 'agents', description: 'List all agents' },
  { name: 'mcp', description: 'Show MCP servers, or /mcp add <name> <command|url>', args: '[add <name> <command|url>]' },
  { name: 'skills', description: 'List loaded skills, or /skills add <name> to scaffold one', args: '[add <name>]' },
  { name: 'trail', description: 'Toggle trail view' },
  { name: 'doctor', description: 'Run diagnostics' },
  { name: 'version', description: 'Show version info' },
  { name: 'tokens', description: 'Show usage this session', aliases: ['usage'] },
  { name: 'new', description: 'Open a new session tab (unlimited)', aliases: ['newtab'] },
  { name: 'close', description: 'Close a session tab (current by default)', args: '[index|label]', aliases: ['closetab'] },
  { name: 'clear', description: 'Clear current session tab' },
  { name: 'compact', description: 'Compact conversation' },
  { name: 'help', description: 'Show help' },
];

/**
 * Filter commands by the typed input (which must start with '/').
 * Returns [] once the user is typing arguments (input contains a space),
 * so the palette only assists while choosing the command itself.
 */
export function filterCommands(input: string): SlashCommand[] {
  if (!input.startsWith('/')) return [];
  const typed = input.slice(1).toLowerCase();
  if (typed.includes(' ')) return [];
  if (!typed) return SLASH_COMMANDS;
  return SLASH_COMMANDS.filter(
    (c) => c.name.startsWith(typed) || c.aliases?.some((a) => a.startsWith(typed)),
  );
}
