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
export declare const SLASH_COMMANDS: SlashCommand[];
/**
 * Filter commands by the typed input (which must start with '/').
 * Returns [] once the user is typing arguments (input contains a space),
 * so the palette only assists while choosing the command itself.
 */
export declare function filterCommands(input: string): SlashCommand[];
//# sourceMappingURL=slash-commands.d.ts.map