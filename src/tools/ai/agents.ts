import { ToolDefinition } from '@codex-types/index';
import type { AgentOrchestrator } from '@agents/orchestrator';

/**
 * Central agent dispatch — the model at the center picks from ONE tool
 * list: the 80+ regular tools plus these, which delegate to the 14
 * specialist agents or to the full multi-agent swarm. There are no
 * separate chat/swarm/agent modes or entry points anymore; delegation
 * is just another tool choice based on demand.
 */
export function createAgentToolDefinitions(orchestrator: AgentOrchestrator): ToolDefinition[] {
  const agents = orchestrator.getAgents();
  const agentList = agents
    .map((a) => `${a.id} (${a.role}) — ${a.description}`)
    .join('; ');

  const runAgent: ToolDefinition = {
    name: 'run_agent',
    description: `Delegate one task to a specialist agent and return its result. Agents: ${agentList}. Pick by id or role. Use for a focused subtask with a specialist (review, test, git, security...); for decomposing a big objective across several agents use run_swarm instead. HANDOFF RULE: pass the FULL original objective and the exact target/path in BOTH task and context (the worker sees only what you pass — it does not share your conversation), tell it the precise evidence to return, and synthesize its result yourself; never forward its narrative verbatim.`,
    category: 'ai',
    requiresApproval: false,
    parameters: [
      { name: 'agent', type: 'string', description: `Agent id or role. One of: ${agents.map((a) => a.id).join(', ')}`, required: true },
      { name: 'task', type: 'string', description: 'Task description for the agent', required: true },
      { name: 'context', type: 'string', description: 'Extra context (paths, prior findings)', required: false },
      { name: 'files', type: 'array', description: 'Relevant file paths', required: false },
    ],
    handler: async (params, _context): Promise<any> => {
      const wanted = String(params.agent || '').trim();
      const task = String(params.task || '').trim();
      if (!wanted) return { success: false, output: '', error: 'agent is required (see tool description for the 14 agents)' };
      if (!task) return { success: false, output: '', error: 'task is required' };
      const agent = agents.find((a) => a.id === wanted || a.role === wanted)
        || orchestrator.getAgents().find((a) => a.id === wanted || a.role === wanted);
      if (!agent) {
        return { success: false, output: '', error: `Unknown agent "${wanted}". Available: ${agents.map((a) => `${a.id} (${a.role})`).join(', ')}` };
      }
      try {
        const result = await orchestrator.executeAgent(agent.id, {
          id: `run_agent-${Date.now()}`,
          description: task,
          context: params.context ? String(params.context) : undefined,
          files: Array.isArray(params.files) ? (params.files as string[]) : undefined,
        });
        return {
          success: result.success,
          output: result.output || result.summary || '',
          data: { agent: agent.id, role: agent.role, duration: result.duration },
          error: result.success ? undefined : (result.summary || 'Agent reported failure'),
        };
      } catch (e: any) {
        return { success: false, output: '', error: `Agent ${agent.id} failed: ${e?.message || e}` };
      }
    },
  };

  const runSwarm: ToolDefinition = {
    name: 'run_swarm',
    description: 'Run a complex multi-part objective with the full multi-agent swarm: it captures intent, decomposes into parallel subtasks for the specialist agents, executes them with tools, and synthesizes one final answer. Use when the task is large, multi-faceted, or needs parallel investigation; use run_agent for one focused subtask and plain tools for simple steps. HANDOFF RULE: objective must be the complete original ask with exact targets/paths, and context must carry prior findings/constraints the swarm needs — workers cannot see this conversation.',
    category: 'ai',
    requiresApproval: false,
    parameters: [
      { name: 'objective', type: 'string', description: 'The full objective to decompose and execute', required: true },
      { name: 'context', type: 'string', description: 'Extra context: prior conversation, named paths/targets, constraints', required: false },
    ],
    handler: async (params, _context): Promise<any> => {
      const objective = String(params.objective || '').trim();
      if (!objective) return { success: false, output: '', error: 'objective is required' };
      try {
        const result = await orchestrator.executeSwarm(
          objective,
          params.context ? String(params.context) : undefined,
        );
        return {
          success: result.success,
          output: result.output || result.summary || '',
          data: { duration: result.duration, tokensUsed: result.tokensUsed },
          error: result.success ? undefined : (result.summary || 'Swarm reported failure'),
        };
      } catch (e: any) {
        return { success: false, output: '', error: `Swarm failed: ${e?.message || e}` };
      }
    },
  };

  return [runAgent, runSwarm];
}

export default createAgentToolDefinitions;
