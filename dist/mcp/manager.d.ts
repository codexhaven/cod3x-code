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
import { ToolDefinition, MCPManager as IMCPManager, MCPConfig, MCPServerStatus } from '@codex-types/index';
export declare class MCPManager implements IMCPManager {
    private config;
    private servers;
    /** Tool names this manager registered (for /mcp + doctor + cleanup). */
    registeredTools: string[];
    constructor(config?: MCPConfig);
    private headersFor;
    private connectServer;
    connectAll(registry?: {
        register: (t: ToolDefinition) => void;
    }): Promise<void>;
    private getToolDefinitionsFor;
    getToolDefinitions(): ToolDefinition[];
    getStatuses(): MCPServerStatus[];
    listServers(): Promise<void>;
    addServer(name: string, urlOrCommand: string): Promise<void>;
    removeServer(name: string): Promise<void>;
    disconnectAll(): Promise<void>;
}
export default MCPManager;
//# sourceMappingURL=manager.d.ts.map