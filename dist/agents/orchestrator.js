/**
 * ═══════════════════════════════════════════════════════════════
 * Enhanced Agent Orchestrator - Cod3x Code v4.0
 * Developed by CodexHaven
 *
 * Multi-agent orchestration with swarm support, task decomposition,
 * agent chaining, and 14 specialized agents for comprehensive
 * code assistance
 * ═══════════════════════════════════════════════════════════════
 */
import { homedir } from 'os';
import { SwarmEngine } from '../swarm/engine.js';
import { extractFirstToolCall } from '../utils/tool-call.js';
import { TaskDecomposer } from '../swarm/decomposer.js';
export class AgentOrchestrator {
    agents = new Map();
    config;
    logger;
    llm;
    tools;
    swarmEngine;
    decomposer;
    executionHistory = [];
    progressCb = null;
    /** Live progress reporting (task start/finish, synthesis) to the UI. */
    setProgressCallback(cb) {
        this.progressCb = cb;
        if (this.swarmEngine) {
            this.swarmEngine.onProgress = cb ? (m) => cb(m) : undefined;
        }
    }
    constructor(config, llm, logger, tools) {
        this.config = config;
        this.llm = llm;
        this.logger = logger;
        this.tools = tools;
        this.initializeDefaultAgents();
    }
    /**
     * Initialize swarm components if enabled
     */
    initializeSwarm(swarmConfig) {
        if (!swarmConfig.enabled)
            return;
        this.swarmEngine = new SwarmEngine({
            enabled: true,
            maxConcurrent: Math.min(swarmConfig.maxConcurrent, 3),
            strategy: swarmConfig.strategy,
            timeout: swarmConfig.timeout,
            retryAttempts: swarmConfig.retryAttempts,
        }, this.logger);
        if (this.progressCb) {
            const cb = this.progressCb;
            this.swarmEngine.onProgress = (m) => cb(m);
        }
        this.decomposer = new TaskDecomposer(this.llm, this.logger);
        this.logger.info('Swarm engine initialized');
    }
    /**
     * Initialize all 14 default agents with CodexHaven branding
     */
    initializeDefaultAgents() {
        const defaultAgents = [
            {
                id: 'code-gen',
                name: 'Code Generator',
                description: 'Generate production-ready code from specifications',
                role: 'code-generator',
                systemPrompt: `You are an expert code generator for Cod3x by CodexHaven. You write clean, efficient, well-documented code. Always consider edge cases, error handling, and best practices. Follow the existing code style of the project. When generating code:
1. Provide complete, working implementations
2. Include error handling and input validation
3. Add JSDoc comments for functions
4. Use modern language features
5. Consider performance implications`,
                tools: ['write_file', 'read_file', 'edit_file', 'bash', 'write_json'],
                execute: this.createAgentExecutor('code-generator'),
            },
            {
                id: 'code-review',
                name: 'Code Reviewer',
                description: 'Review code for quality, security, and best practices',
                role: 'code-reviewer',
                systemPrompt: `You are a senior code reviewer for Cod3x by CodexHaven. You analyze code for correctness, performance, security vulnerabilities, maintainability, and adherence to best practices. Provide specific, actionable feedback with line numbers where possible. Rate each issue as: critical, warning, or suggestion.`,
                tools: ['read_file', 'analyze_code', 'lint_code', 'grep_search'],
                execute: this.createAgentExecutor('code-reviewer'),
            },
            {
                id: 'debugger',
                name: 'Debugger',
                description: 'Debug errors and fix issues with root cause analysis',
                role: 'debugger',
                systemPrompt: `You are an expert debugger for Cod3x by CodexHaven. You trace through code execution, identify root causes of bugs, and implement minimal, correct fixes. Always explain:
1. Why the bug occurred (root cause)
2. How your fix resolves it
3. How to prevent similar issues in the future`,
                tools: ['read_file', 'bash', 'grep_search', 'git_log', 'eval_code'],
                execute: this.createAgentExecutor('debugger'),
            },
            {
                id: 'architect',
                name: 'Architect',
                description: 'Design system architecture and patterns',
                role: 'architect',
                systemPrompt: `You are a software architect for Cod3x by CodexHaven. You design scalable, maintainable systems. Consider trade-offs between complexity, performance, and maintainability. Document your architectural decisions with rationale.`,
                tools: ['read_file', 'write_file', 'analyze_code', 'write_json'],
                execute: this.createAgentExecutor('architect'),
            },
            {
                id: 'tester',
                name: 'Tester',
                description: 'Generate comprehensive tests and verify coverage',
                role: 'tester',
                systemPrompt: `You are a QA engineer for Cod3x by CodexHaven. You write thorough tests covering happy paths, edge cases, and error conditions. Aim for high coverage without brittle tests. Include:
1. Unit tests for individual functions
2. Integration tests for component interactions
3. Edge case and boundary tests
4. Error handling verification`,
                tools: ['generate_tests', 'run_tests', 'coverage_report', 'read_file', 'write_file'],
                execute: this.createAgentExecutor('tester'),
            },
            {
                id: 'documenter',
                name: 'Documenter',
                description: 'Generate comprehensive documentation',
                role: 'documenter',
                systemPrompt: `You are a technical writer for Cod3x by CodexHaven. You create clear, comprehensive documentation including READMEs, API docs, and inline comments. Make complex concepts accessible. Follow documentation best practices.`,
                tools: ['generate_docs', 'readme_generator', 'read_file', 'write_file'],
                execute: this.createAgentExecutor('documenter'),
            },
            {
                id: 'git-manager',
                name: 'Git Manager',
                description: 'Manage git workflows and version control',
                role: 'git-manager',
                systemPrompt: `You are a Git expert for Cod3x by CodexHaven. You manage branches, commits, merges, and releases following best practices. Write clear commit messages and handle conflicts gracefully. Prefer rebase for clean history.`,
                tools: ['git_status', 'git_commit', 'git_branch', 'git_diff', 'git_log', 'git_checkout', 'git_stash', 'git_merge', 'git_remote'],
                execute: this.createAgentExecutor('git-manager'),
            },
            {
                id: 'security',
                name: 'Security Auditor',
                description: 'Audit code for security vulnerabilities',
                role: 'security-auditor',
                systemPrompt: `You are a security expert for Cod3x by CodexHaven. You identify vulnerabilities including injection flaws, insecure dependencies, authentication issues, and data exposure. Provide severity ratings (critical/high/medium/low) and specific remediation steps.`,
                tools: ['analyze_code', 'grep_search', 'read_file', 'read_json'],
                execute: this.createAgentExecutor('security-auditor'),
            },
            {
                id: 'optimizer',
                name: 'Optimizer',
                description: 'Optimize code performance and resource usage',
                role: 'optimizer',
                systemPrompt: `You are a performance engineer for Cod3x by CodexHaven. You identify bottlenecks, reduce complexity, and optimize resource usage. Measure before and after to demonstrate improvements. Focus on algorithmic efficiency and memory usage.`,
                tools: ['analyze_code', 'refactor_code', 'read_file', 'bash'],
                execute: this.createAgentExecutor('optimizer'),
            },
            {
                id: 'browser',
                name: 'Web Browser',
                description: 'Browse web pages and extract information',
                role: 'browser',
                systemPrompt: `You are a web research agent for Cod3x by CodexHaven. You browse websites, extract relevant information, and summarize findings. Respect robots.txt and terms of service. Provide concise summaries with source URLs.`,
                tools: ['fetch_url', 'web_search', 'download_file', 'browse_page'],
                execute: this.createAgentExecutor('browser'),
            },
            {
                id: 'swarm-leader',
                name: 'Swarm Leader',
                description: 'Coordinate multi-agent swarm execution',
                role: 'swarm-leader',
                systemPrompt: `You are a swarm coordinator for Cod3x by CodexHaven. You break down complex tasks, delegate to specialized agents, and synthesize their results into coherent outputs. Track progress and handle failures gracefully.`,
                tools: ['read_file', 'write_file', 'bash', 'analyze_code'],
                execute: this.createAgentExecutor('swarm-leader'),
            },
            {
                id: 'task-decomposer',
                name: 'Task Decomposer',
                description: 'Break down complex tasks into subtasks',
                role: 'task-decomposer',
                systemPrompt: `You are a task decomposition specialist for Cod3x by CodexHaven. You analyze complex requirements and break them into manageable, independent subtasks with clear dependencies. Ensure each subtask is specific and actionable.`,
                tools: ['read_file', 'analyze_code', 'write_json'],
                execute: this.createAgentExecutor('task-decomposer'),
            },
            {
                id: 'error-analyst',
                name: 'Error Analyst',
                description: 'Analyze errors and provide detailed diagnostics',
                role: 'error-analyst',
                systemPrompt: `You are an error analysis expert for Cod3x by CodexHaven. You parse stack traces, identify root causes, and provide step-by-step remediation guidance. Include relevant documentation links when possible.`,
                tools: ['read_file', 'bash', 'grep_search', 'git_log'],
                execute: this.createAgentExecutor('error-analyst'),
            },
            {
                id: 'trail-runner',
                name: 'Trail Runner',
                description: 'Execute and trace code with detailed logging',
                role: 'trail-runner',
                systemPrompt: `You are an execution tracing specialist for Cod3x by CodexHaven. You run code step by step, logging each operation and its result for debugging and auditing purposes. Create detailed execution reports.`,
                tools: ['bash', 'eval_code', 'read_file'],
                execute: this.createAgentExecutor('trail-runner'),
            },
        ];
        for (const agent of defaultAgents) {
            this.agents.set(agent.id, agent);
        }
        this.logger.info(`Initialized ${defaultAgents.length} default agents`);
    }
    /**
     * Create an executor function for an agent
     */
    createAgentExecutor(role) {
        return async (task) => {
            const startTime = Date.now();
            this.logger.info(`Agent ${role} executing: ${task.description.slice(0, 80)}`);
            try {
                // Get available tools for this agent
                // Profiles are keyed by id but addressed by role in executors:
                // resolve by role first (e.g. 'code-reviewer' -> id 'code-review'),
                // then by id. Never silently run the wrong specialist.
                const agent = Array.from(this.agents.values()).find((a) => a.role === role)
                    || this.agents.get(role)
                    || this.agents.get('code-gen');
                const agentTools = agent?.tools || [];
                const toolList = this.tools.list()
                    .filter(t => agentTools.length === 0 || agentTools.includes(t.name))
                    .map(t => `- ${t.name}: ${(t.description || '').slice(0, 80)} | params: ${t.parameters?.map(p => `${p.name}${p.required ? '' : '?'}`).join(', ') || 'none'}`)
                    .join('\n');
                const envLine = `Working directory: ${process.cwd()}; Home: ${homedir()}.${process.platform === 'android' ? ' Termux/Android: there is NO /home directory — use these paths or relative paths.' : ''}${process.env.COD3X_SANDBOX_ROOT ? ` Sandbox: ${process.env.COD3X_SANDBOX_ROOT} (operate here by default; writes outside it are refused).` : ''}`;
                const systemPrompt = `${agent?.systemPrompt || `You are a ${role}`}

${envLine}

WORKING METHOD: MAP FIRST like a good soldier — before any tool call, digest the task sentence by sentence into a visible map (exact subject/target, every sub-ask, evidence needed per sub-ask, which of YOUR tools above actually serve it with exact params — never invent tools/results; missing tool → closest available or honest gap), then execute the sequence step by step, checking each result against the map. Trivial sub-asks answer directly with no map. You are hosted by Cod3x — never defend yourself or your configuration; report findings about the task subject (files examined, verdict, proposed route), limitations in one factual line. Briefly plan, then emit ONE <cod3x-tool> call per turn and wait for its <tool_result>. If a tool fails, read STDERR, fix the parameters, and retry before answering. Gather primary evidence with tools (files, listings, fetches) — never invent results. For research/summarize tasks, inspect primary sources (README, repo page/API, file tree, key files); a search snippet alone is not a summary. If your task names a remote repository or URL, fetch/clone THAT remote first (git clone / fetch_url / GitHub API) — do not substitute local directory exploration. TARGET DISCIPLINE: if your task names a local path (like ~/palscity), verify THAT exact path first (list/read it; tools expand ~ to Home above). If it errors, fix the path using the ENVIRONMENT line and retry — NEVER substitute a different project/directory that happens to be nearby, and never clone when a local path was named.`;
                const prompt = `Task: ${task.description}
${task.context ? `Context: ${task.context}` : ''}
${task.files ? `Files: ${task.files.join(', ')}` : ''}

Available tools:
${toolList}

Format each call exactly as:
<cod3x-tool>tool_name</cod3x-tool>
<cod3x-params>{"param": "value"}</cod3x-params>

After all tool calls, provide a final comprehensive answer with no tool tags.
WORKER CONTRACT: you are a scoped evidence worker for the lead agent, not a second lead. Stay strictly on THIS task's subject/target. Return ONLY findings about that subject: files/paths examined, concrete evidence, verdicts, and gaps. Never re-ask the user what to do, never switch topics, never present raw listings/dumps as your answer, and never claim the overall objective is done — the lead synthesizes. If evidence is insufficient, say exactly what is missing.`;
                // Iterative agent loop (like the chat loop): feed each tool
                // result back so the agent can correct, follow up, and finally
                // answer from evidence — instead of firing all calls blind from
                // one response and appending their outputs.
                const messages = [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: prompt },
                ];
                // Progress-based stopping like chat: generous ceiling, but bail
                // after 5 consecutive failed tool turns (failStreak) instead of
                // burning every turn against the same wall.
                const MAX_TURNS = 40;
                let finalText = '';
                let toolCallCount = 0;
                // One retry per turn: parallel agents burst free endpoints, which
                // intermittently return empty/error responses on the first call.
                const chatWithRetry = async () => {
                    let lastErr;
                    for (let i = 0; i < 2; i++) {
                        try {
                            return await this.llm.chat(messages);
                        }
                        catch (e) {
                            lastErr = e;
                            if (i === 0)
                                await new Promise((r) => setTimeout(r, 2500));
                        }
                    }
                    throw lastErr;
                };
                let failStreak = 0;
                for (let turn = 0; turn < MAX_TURNS; turn++) {
                    if (turn > 0 && failStreak >= 5)
                        break;
                    const response = await chatWithRetry();
                    const toolCall = extractFirstToolCall(response);
                    if (!toolCall || !toolCall.name) {
                        finalText = response;
                        break;
                    }
                    const toolName = toolCall.name;
                    let toolResultText;
                    try {
                        const toolParams = JSON.parse(toolCall.paramsJson);
                        this.logger.info(`Agent executing tool: ${toolName}`, toolParams);
                        const toolResult = await this.tools.execute(toolName, toolParams);
                        const outText = String(toolResult.output || '');
                        const errText = toolResult.error ? String(toolResult.error) : '';
                        const combined = [outText, errText && errText !== outText ? `STDERR: ${errText}` : ''].filter(Boolean).join('\n');
                        toolResultText = `${toolResult.success ? 'SUCCESS' : 'FAILED'} - ${combined.slice(0, 2000) || (toolResult.success ? 'done' : 'no output')}`;
                    }
                    catch (e) {
                        toolResultText = `ERROR - ${e.message}`;
                    }
                    toolCallCount++;
                    messages.push({ role: 'assistant', content: toolCall.raw });
                    const failed = toolResultText.startsWith('FAILED') || toolResultText.startsWith('ERROR');
                    failStreak = failed ? failStreak + 1 : 0;
                    const notFound = /ENOENT|no such file|not found|cannot stat|Failed to read/i.test(toolResultText);
                    messages.push({
                        role: 'user',
                        content: `TASK ANCHOR (unchanged): ${task.description}${task.context ? ` | Context: ${task.context.slice(0, 600)}` : ''}\n<tool_result>${toolResultText}</tool_result>\n${failed
                            ? notFound
                                ? 'That path does not exist. LOCATE it before concluding anything: list the working directory (.) and Home, then run a bounded find by name under Home and /sdcard (e.g. find ~ /sdcard -maxdepth 3 -iname \'*name*\' 2>/dev/null; watch case/hyphen variants), then retry with the real path. Do not report it missing until you have searched those places.'
                                : failStreak >= 2
                                    ? `STOP retrying the same approach — ${failStreak} failures in a row. Switch strategy entirely: diagnose the root cause above, then take a DIFFERENT route (different directory/tool/method — unwritable dir -> TMPDIR/workspace, missing binary -> fallback tool, missing path -> locate procedure). If no route works, report blocked with what you tried and the exact error.`
                                    : 'Diagnose the error, fix the ROOT CAUSE (paths/cwd/TMPDIR), and retry DIFFERENTLY — never resend the identical failing call. If this route is blocked, switch to another tool/method instead of repeating it.'
                            : 'Continue the task. If this result does not yet contain or prove what you are looking for (e.g. a listing without the named target), that is not evidence it is missing — keep searching: list Home, then bounded find by name under Home and /sdcard, before concluding. Give the final answer only when the task is actually done.'}`,
                    });
                }
                if (!finalText) {
                    finalText = toolCallCount > 0
                        ? `Completed ${toolCallCount} tool step(s) but produced no final narrative (stopped: no progress or turn ceiling).`
                        : '';
                }
                const enhancedOutput = (finalText || '')
                    .replace(/<cod3\d?x-tool>[\s\S]*?(?:<\/cod3\d?x-tool>|$)/g, '')
                    .replace(/<plan>([\s\S]*?)<\/plan>/gi, '$1')
                    .trim();
                const result = {
                    success: true,
                    output: enhancedOutput,
                    summary: `Agent ${role} completed task: ${task.description.slice(0, 100)}`,
                    tokensUsed: this.llm.countTokens(messages.map(m => m.content).join('\n')),
                    duration: Date.now() - startTime,
                };
                this.executionHistory.push({ timestamp: Date.now(), agent: role, task: task.description, result });
                return result;
            }
            catch (error) {
                this.logger.error(`Agent ${role} failed`, { error: error.message });
                return {
                    success: false,
                    output: '',
                    summary: `Agent ${role} failed: ${error.message}`,
                    duration: Date.now() - startTime,
                };
            }
        };
    }
    /**
     * Execute agents in a chain - output of one feeds into the next
     */
    async executeChain(tasks) {
        this.logger.info(`Executing agent chain with ${tasks.length} tasks`);
        const results = [];
        let previousOutput = '';
        for (let i = 0; i < tasks.length; i++) {
            const { task, agentId, usePreviousOutput } = tasks[i];
            if (usePreviousOutput && previousOutput) {
                task.context = `${task.context || ''}\n\nPrevious step output:\n${previousOutput.slice(0, 3000)}`;
            }
            this.logger.info(`Chain step ${i + 1}/${tasks.length}: ${agentId}`);
            const result = await this.executeAgent(agentId, task);
            results.push(result);
            if (result.success) {
                previousOutput = result.output;
            }
            else {
                this.logger.warn(`Chain step ${i + 1} failed, continuing with empty context`);
                previousOutput = '';
            }
        }
        this.logger.info(`Agent chain complete: ${results.filter(r => r.success).length}/${tasks.length} succeeded`);
        return results;
    }
    /**
     * Execute using swarm for complex tasks
     */
    async executeSwarm(objective, context) {
        const startTime = Date.now();
        if (!this.swarmEngine || !this.decomposer) {
            // Fallback to single agent execution
            return this.executeAgent('code-gen', { id: 'fallback', description: objective, context });
        }
        this.logger.info('Executing with swarm', { objective: objective.slice(0, 100) });
        this.progressCb?.(`Swarm: decomposing “${objective.slice(0, 60)}”`);
        // Decompose into subtasks
        const graph = await this.decomposer.decompose(objective, context);
        const intent = graph.intent;
        if (intent?.subject) {
            this.progressCb?.(`Swarm: understood — ${String(intent.subject).slice(0, 60)} (${intent.intent || 'task'})`);
            for (const n of graph.nodes) {
                n.task.context = `Intent — Subject: ${intent.subject}; Intent: ${intent.intent}; Target: ${intent.target || 'n/a'}; Success: ${intent.success || 'complete evidence-backed answer'}.\n${n.task.context || ''}`.trim();
            }
        }
        this.progressCb?.(`Swarm plan (${graph.nodes.length} tasks): ${graph.nodes.map(n => n.task.description.slice(0, 45)).join(' · ').slice(0, 200)}`);
        // Give every task the prior conversation so follow-up objectives in
        // swarm mode stay connected to what was asked/answered before.
        if (context) {
            for (const n of graph.nodes) {
                n.task.context = `${n.task.context || ''}\nPrior conversation (for continuity):\n${context}`.trim();
            }
        }
        // Register agents with swarm
        this.swarmEngine.registerAgents(Array.from(this.agents.values()));
        // Execute
        const tasks = graph.nodes.map(n => n.task);
        const result = await this.swarmEngine.execute(tasks);
        // Synthesize results
        this.progressCb?.('Swarm: synthesizing final answer…');
        const outputs = result.tasks
            .filter(t => t.result?.success)
            .map(t => `### ${t.task.description}\n${t.result.output}`)
            .join('\n\n---\n\n');
        const failed = result.tasks.filter(t => !t.result?.success);
        const summary = `Swarm completed ${result.tasks.filter(t => t.result?.success).length}/${result.tasks.length} tasks in ${result.duration}ms.${failed.length > 0 ? `\nFailed tasks: ${failed.map(f => f.task.description).join(', ')}` : ''}`;
        // Synthesize one thorough final answer from the agents' evidence
        // (concatenated raw dumps read as shallow and jarring).
        let synthesized = outputs;
        try {
            const synth = await this.llm.chat([
                {
                    role: 'system',
                    content: 'You are the synthesis lead for a Cod3x swarm. Merge the specialist agents\' findings into ONE thorough, well-structured final answer to the objective. Be specific: name files, paths, URLs, commands and concrete findings from the outputs. Cover every subtask, resolve overlaps/contradictions, and drop tool syntax/assistant chatter. For research/summarize objectives structure it as: what it is, structure/stack, key features/code, how to run/use it — using only evidence present in the outputs; flag gaps instead of inventing. FIRST verify the outputs are about the objective\'s named subject (path/repo/topic): if agents explored a different project or directory than the objective names, lead by saying so explicitly and answering only from outputs that match the objective — never present the wrong subject\'s details as the answer.',
                },
                { role: 'user', content: `Objective: ${objective}${intent?.subject ? `\nIntent: subject=${intent.subject}; target=${intent.target || 'n/a'}; success=${intent.success || 'n/a'}` : ''}${context ? `\nPrior conversation (for continuity):\n${context}` : ''}\n\nAgent outputs:\n${outputs.slice(0, 12000)}` },
            ]);
            const cleaned = (synth || '').replace(/<plan>([\s\S]*?)<\/plan>/gi, '$1').trim();
            if (cleaned.length > 80)
                synthesized = cleaned;
        }
        catch (e) {
            this.logger.warn('Swarm synthesis failed, using raw agent outputs', { error: e.message });
        }
        return {
            success: result.success,
            output: synthesized,
            summary,
            duration: Date.now() - startTime,
            tokensUsed: result.tokensUsed,
        };
    }
    getAgents() {
        return Array.from(this.agents.values());
    }
    getAgent(id) {
        return this.agents.get(id);
    }
    async executeAgent(id, task) {
        const agent = this.agents.get(id);
        if (!agent)
            throw new Error(`Agent not found: ${id}`);
        return agent.execute(task);
    }
    getExecutionHistory() {
        return this.executionHistory;
    }
    clearHistory() {
        this.executionHistory = [];
    }
}
export default AgentOrchestrator;
//# sourceMappingURL=orchestrator.js.map