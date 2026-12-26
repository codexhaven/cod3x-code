/**
 * ═══════════════════════════════════════════════════════════════
 * Task Decomposer - Cod3x Code v4.0
 * Developed by CodexHaven
 *
 * Intelligently decomposes complex tasks into subtasks
 * for swarm execution with dependency analysis
 * ═══════════════════════════════════════════════════════════════
 */
import { homedir } from 'os';
export class TaskDecomposer {
    logger;
    llm;
    constructor(llm, logger) {
        this.llm = llm;
        this.logger = logger;
    }
    /**
     * Decompose a complex objective into subtasks
     */
    /**
     * Stage 1 — capture what the user actually means BEFORE planning.
     * Requests may be abbreviated, typo'd or conversational ("do self
     * evalu", "summarize this ~palscity"); pronouns like "you" refer to
     * Cod3x Code itself unless clearly otherwise. Without this stage the
     * planner literal-reads surface words and plans for the wrong subject.
     */
    async understand(objective, context) {
        const fallback = { subject: objective, intent: 'other', target: '', success: '' };
        try {
            const response = await this.llm.chat([
                {
                    role: 'system',
                    content: 'You interpret user requests for a coding agent swarm. Read the request, infer the full intent (expand abbreviations/typos, resolve pronouns: "you" means the Cod3x Code app itself unless clearly otherwise), and output ONLY these four lines:\nSUBJECT: <exact project/path/topic the request is about>\nINTENT: <summarize|evaluate|build|fix|research|explain|other>\nTARGET: <exact path or URL to work on, or "this app (Cod3x Code)"; use the environment facts>\nSUCCESS: <what a complete answer must contain>\nCRITICAL disambiguation: if the request mentions another tool used TO MODIFY this app ("using opencode to edit you"), that tool is NOT the subject — the subject is still Cod3x Code itself. "Self-evaluation" of "you" always means evaluate Cod3x Code. Example: "i have been using opencode to edit you can you do self evalu" -> SUBJECT: Cod3x Code itself (self-evaluation); INTENT: evaluate; TARGET: this app (Cod3x Code).',
                },
                {
                    role: 'user',
                    content: `Request: ${objective}\n${context ? `Context: ${context}\n` : ''}Environment: working directory ${process.cwd()}, home ${homedir()}${process.platform === 'android' ? ' (Termux/Android: there is NO /home)' : ''}.`,
                },
            ]);
            const grab = (label) => response.match(new RegExp(`${label}:\\s*(.+)`, 'i'))?.[1]?.trim() || '';
            const brief = {
                subject: grab('SUBJECT') || fallback.subject,
                intent: grab('INTENT') || fallback.intent,
                target: grab('TARGET'),
                success: grab('SUCCESS'),
            };
            // Deterministic guard for the observed misread: a "self-evaluation"
            // request whose captured subject/target is some other tool or the
            // bare cwd is about Cod3x itself — correct it before planning.
            if (/self[-\s]?evalu/i.test(objective) && !/cod3x|itself|this app/i.test(`${brief.subject} ${brief.target}`)) {
                brief.subject = 'Cod3x Code itself (self-evaluation)';
                brief.intent = 'evaluate';
                brief.target = 'this app (Cod3x Code)';
                if (!brief.success)
                    brief.success = 'evidence-backed self-evaluation report on Cod3x Code itself';
            }
            this.logger.info('Intent captured', { ...brief, objective: objective.slice(0, 80) });
            return brief;
        }
        catch (error) {
            this.logger.warn('Intent capture failed, proceeding with raw objective', { error: error.message });
            return fallback;
        }
    }
    async decompose(objective, context) {
        this.logger.info('Decomposing objective', { objective: objective.slice(0, 100) });
        // Stage 1: understand the message. Stage 2: plan against the intent.
        const intent = await this.understand(objective, context);
        const intentBlock = `INTENT BRIEF (from understanding the request first):\n- Subject: ${intent.subject}\n- Intent: ${intent.intent}\n- Target: ${intent.target || '(infer from objective)'}\n- Success looks like: ${intent.success || '(complete, evidence-backed answer)'}\nPlan ONLY subtasks that serve this intent and this exact subject/target. If the target is a local path, subtasks must inspect that path. If the subject is Cod3x itself, subtasks must locate and inspect the Cod3x codebase — never a different project.`;
        // Use LLM to decompose the task
        const prompt = `Decompose the following coding task into specific subtasks that can be executed in parallel where possible.

Objective: ${objective}
${intentBlock}
${context ? `Context: ${context}` : ''}

Analyze the task and break it down into 2-8 specific subtasks. For each subtask:
1. Provide a clear description
2. Assign a priority (critical, high, medium, low)
3. List any dependencies on other subtasks (by number)
4. Suggest the best agent role for the task

Available agent roles:
- code-generator: Write new code
- code-reviewer: Review existing code
- debugger: Debug and fix errors
- architect: Design system structure
- tester: Write and run tests
- documenter: Create documentation
- security-auditor: Security analysis
- optimizer: Performance optimization

Format your response as:
TASK 1: [description]
PRIORITY: [level]
DEPENDS: [task numbers or none]
AGENT: [role]

TASK 2: ...

Be specific and actionable. Each subtask should be independently executable. For research/summarize objectives, include subtasks that gather primary sources (README/repo page/API, file tree, key files) — not just metadata.

Output ONLY the TASK blocks, nothing else. If the objective names a remote repository or URL, the first subtask must fetch/clone that exact remote (e.g. "git clone <url> and read its README"). If the objective names a LOCAL path (like ~/palscity or ./project), subtasks must target that exact path — do NOT clone anything and do NOT explore the working directory instead; the first subtask should list/read that named path (its README first).`;
        try {
            const response = await this.llm.chat([
                { role: 'system', content: 'You are a task decomposition expert. Break down complex coding tasks into clear, executable subtasks.' },
                { role: 'user', content: prompt },
            ]);
            const graph = this.parseDecomposition(response, objective);
            graph.intent = intent;
            return graph;
        }
        catch (error) {
            this.logger.warn('LLM decomposition failed, using heuristic', { error: error.message });
            const graph = this.heuristicDecompose(objective);
            graph.intent = intent;
            return graph;
        }
    }
    /**
     * Parse LLM decomposition response
     */
    parseDecomposition(response, originalObjective) {
        const nodes = [];
        const edges = [];
        const taskMap = new Map();
        const taskRegex = /TASK\s+(\d+):\s*(.+?)(?=TASK\s+\d+|$)/gs;
        const priorityRegex = /PRIORITY:\s*(\w+)/i;
        const dependsRegex = /DEPENDS:\s*([\d,\s]+|none)/i;
        const agentRegex = /AGENT:\s*(\w[\w-]*)/i;
        let match;
        while ((match = taskRegex.exec(response)) !== null) {
            const taskNum = parseInt(match[1]);
            const block = match[0];
            const description = match[2].trim().split('\n')
                .filter((l) => !/^(PRIORITY|DEPENDS|AGENT):/i.test(l.trim()))
                .join(' ').replace(/\s+/g, ' ').trim() || match[2].trim();
            const priority = (block.match(priorityRegex)?.[1] || 'medium').toLowerCase();
            const dependsStr = block.match(dependsRegex)?.[1] || 'none';
            const agent = block.match(agentRegex)?.[1] || 'code-generator';
            const id = `subtask-${taskNum}`;
            taskMap.set(taskNum, id);
            const dependencies = dependsStr.toLowerCase() === 'none'
                ? []
                : dependsStr.split(',').map(s => `subtask-${parseInt(s.trim())}`).filter(Boolean);
            const task = {
                id,
                description,
                priority: ['critical', 'high', 'medium', 'low'].includes(priority) ? priority : 'medium',
                dependencies,
            };
            // Preserve the decomposer's chosen role for the engine's agent
            // selection (previously parsed then discarded).
            task.agentRole = agent;
            nodes.push({
                id,
                task,
                status: 'pending',
            });
        }
        // If no tasks were parsed, fall back to heuristic
        if (nodes.length === 0) {
            return this.heuristicDecompose(originalObjective);
        }
        // Build dependency edges
        for (const node of nodes) {
            for (const depId of node.task.dependencies || []) {
                if (nodes.some(n => n.id === depId)) {
                    edges.push({
                        from: depId,
                        to: node.id,
                        type: 'depends_on',
                    });
                }
            }
        }
        // Optimize: parallelize independent tasks
        return this.optimize({ nodes, edges });
    }
    /**
     * Heuristic decomposition when LLM is unavailable
     */
    heuristicDecompose(objective) {
        const nodes = [];
        const edges = [];
        // Simple keyword-based decomposition
        const lower = objective.toLowerCase();
        if (lower.includes('create') || lower.includes('build') || lower.includes('implement')) {
            nodes.push({ id: 'subtask-1', task: { id: 'subtask-1', description: `Analyze requirements: ${objective}`, priority: 'high', dependencies: [] }, status: 'pending' }, { id: 'subtask-2', task: { id: 'subtask-2', description: `Design structure for: ${objective}`, priority: 'high', dependencies: ['subtask-1'] }, status: 'pending' }, { id: 'subtask-3', task: { id: 'subtask-3', description: `Implement core functionality: ${objective}`, priority: 'critical', dependencies: ['subtask-2'] }, status: 'pending' }, { id: 'subtask-4', task: { id: 'subtask-4', description: `Add error handling and validation`, priority: 'medium', dependencies: ['subtask-3'] }, status: 'pending' }, { id: 'subtask-5', task: { id: 'subtask-5', description: `Write tests for: ${objective}`, priority: 'medium', dependencies: ['subtask-3'] }, status: 'pending' });
            edges.push({ from: 'subtask-1', to: 'subtask-2', type: 'depends_on' }, { from: 'subtask-2', to: 'subtask-3', type: 'depends_on' }, { from: 'subtask-3', to: 'subtask-4', type: 'depends_on' }, { from: 'subtask-3', to: 'subtask-5', type: 'depends_on' });
        }
        else if (lower.includes('fix') || lower.includes('debug') || lower.includes('error')) {
            nodes.push({ id: 'subtask-1', task: { id: 'subtask-1', description: `Investigate the issue: ${objective}`, priority: 'critical', dependencies: [] }, status: 'pending' }, { id: 'subtask-2', task: { id: 'subtask-2', description: `Identify root cause`, priority: 'critical', dependencies: ['subtask-1'] }, status: 'pending' }, { id: 'subtask-3', task: { id: 'subtask-3', description: `Implement fix`, priority: 'high', dependencies: ['subtask-2'] }, status: 'pending' }, { id: 'subtask-4', task: { id: 'subtask-4', description: `Verify fix and add regression test`, priority: 'high', dependencies: ['subtask-3'] }, status: 'pending' });
            edges.push({ from: 'subtask-1', to: 'subtask-2', type: 'depends_on' }, { from: 'subtask-2', to: 'subtask-3', type: 'depends_on' }, { from: 'subtask-3', to: 'subtask-4', type: 'depends_on' });
        }
        else if (lower.includes('refactor') || lower.includes('optimize')) {
            nodes.push({ id: 'subtask-1', task: { id: 'subtask-1', description: `Analyze current code: ${objective}`, priority: 'high', dependencies: [] }, status: 'pending' }, { id: 'subtask-2', task: { id: 'subtask-2', description: `Identify improvement areas`, priority: 'high', dependencies: ['subtask-1'] }, status: 'pending' }, { id: 'subtask-3', task: { id: 'subtask-3', description: `Apply refactoring changes`, priority: 'critical', dependencies: ['subtask-2'] }, status: 'pending' }, { id: 'subtask-4', task: { id: 'subtask-4', description: `Run tests to verify`, priority: 'high', dependencies: ['subtask-3'] }, status: 'pending' });
            edges.push({ from: 'subtask-1', to: 'subtask-2', type: 'depends_on' }, { from: 'subtask-2', to: 'subtask-3', type: 'depends_on' }, { from: 'subtask-3', to: 'subtask-4', type: 'depends_on' });
        }
        else if (lower.includes('summar') || lower.includes('explain') || lower.includes('research') || lower.includes('overview') || lower.includes('describe') || lower.includes('what is')) {
            nodes.push({ id: 'subtask-1', task: { id: 'subtask-1', description: `Gather primary sources for: ${objective} (repo metadata/README via web_search or fetch_url, or local files if a local path is named)`, priority: 'high', dependencies: [] }, status: 'pending' }, { id: 'subtask-2', task: { id: 'subtask-2', description: `Map structure and key components for: ${objective} (file tree, entry points, config, main modules)`, priority: 'high', dependencies: [] }, status: 'pending' }, { id: 'subtask-3', task: { id: 'subtask-3', description: `Extract purpose, stack, key features, and how to run/use: ${objective}`, priority: 'medium', dependencies: ['subtask-1', 'subtask-2'] }, status: 'pending' });
            edges.push({ from: 'subtask-1', to: 'subtask-3', type: 'depends_on' }, { from: 'subtask-2', to: 'subtask-3', type: 'depends_on' });
        }
        else if (lower.includes('evaluat')) {
            nodes.push({ id: 'subtask-1', task: { id: 'subtask-1', description: `Locate and verify the exact subject codebase for: ${objective} (check working directory and home; if the subject is this app itself, find the cod3x-code directory)`, priority: 'high', dependencies: [] }, status: 'pending' }, { id: 'subtask-2', task: { id: 'subtask-2', description: `Inventory structure, entry points, tests and recent git activity for: ${objective}`, priority: 'high', dependencies: ['subtask-1'] }, status: 'pending' }, { id: 'subtask-3', task: { id: 'subtask-3', description: `Assess quality: run available tests/build checks and note failures or gaps for: ${objective}`, priority: 'medium', dependencies: ['subtask-1'] }, status: 'pending' }, { id: 'subtask-4', task: { id: 'subtask-4', description: `Write the evaluation report with evidence (paths, counts, test results) for: ${objective}`, priority: 'medium', dependencies: ['subtask-2', 'subtask-3'] }, status: 'pending' });
            edges.push({ from: 'subtask-1', to: 'subtask-2', type: 'depends_on' }, { from: 'subtask-1', to: 'subtask-3', type: 'depends_on' }, { from: 'subtask-2', to: 'subtask-4', type: 'depends_on' }, { from: 'subtask-3', to: 'subtask-4', type: 'depends_on' });
        }
        else {
            // Generic single-task fallback
            nodes.push({ id: 'subtask-1', task: { id: 'subtask-1', description: objective, priority: 'high', dependencies: [] }, status: 'pending' });
        }
        return { nodes, edges };
    }
    /**
     * Optimize task graph for parallel execution
     */
    optimize(graph) {
        // Find tasks that can be parallelized
        const dependencyMap = new Map();
        for (const node of graph.nodes) {
            const deps = new Set(node.task.dependencies || []);
            for (const edge of graph.edges) {
                if (edge.to === node.id && edge.type === 'depends_on') {
                    deps.add(edge.from);
                }
            }
            dependencyMap.set(node.id, deps);
        }
        // Mark parallel relationships
        for (let i = 0; i < graph.nodes.length; i++) {
            for (let j = i + 1; j < graph.nodes.length; j++) {
                const a = graph.nodes[i];
                const b = graph.nodes[j];
                const depsA = dependencyMap.get(a.id) || new Set();
                const depsB = dependencyMap.get(b.id) || new Set();
                // If neither depends on the other, they can be parallel
                if (!depsA.has(b.id) && !depsB.has(a.id)) {
                    // Check for indirect dependencies
                    const aAncestors = this.getAncestors(a.id, graph);
                    const bAncestors = this.getAncestors(b.id, graph);
                    if (!aAncestors.has(b.id) && !bAncestors.has(a.id)) {
                        graph.edges.push({
                            from: a.id,
                            to: b.id,
                            type: 'parallel_with',
                        });
                    }
                }
            }
        }
        return graph;
    }
    /**
     * Get all ancestor nodes
     */
    getAncestors(nodeId, graph) {
        const ancestors = new Set();
        const visit = (id) => {
            for (const edge of graph.edges) {
                if (edge.to === id && edge.type === 'depends_on' && !ancestors.has(edge.from)) {
                    ancestors.add(edge.from);
                    visit(edge.from);
                }
            }
        };
        visit(nodeId);
        return ancestors;
    }
    /**
     * Estimate execution time for a task graph
     */
    estimateTime(graph) {
        const taskTime = 30000; // 30s per task average
        const parallelGroups = this.findParallelGroups(graph);
        return parallelGroups.length * taskTime;
    }
    /**
     * Estimate token usage for a task graph
     */
    estimateTokens(graph) {
        return graph.nodes.length * 2000; // ~2k tokens per task
    }
    /**
     * Find groups of tasks that can run in parallel
     */
    findParallelGroups(graph) {
        const groups = [];
        const visited = new Set();
        for (const node of graph.nodes) {
            if (visited.has(node.id))
                continue;
            const group = [node.id];
            visited.add(node.id);
            for (const other of graph.nodes) {
                if (visited.has(other.id))
                    continue;
                const canParallel = graph.edges.some(e => (e.from === node.id && e.to === other.id && e.type === 'parallel_with') ||
                    (e.from === other.id && e.to === node.id && e.type === 'parallel_with'));
                if (canParallel) {
                    group.push(other.id);
                    visited.add(other.id);
                }
            }
            groups.push(group);
        }
        return groups;
    }
}
export default TaskDecomposer;
//# sourceMappingURL=decomposer.js.map