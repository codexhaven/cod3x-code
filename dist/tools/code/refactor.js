import { requireAllowedPath } from '../filesystem/path-guard.js';
export const definition = {
    name: 'refactor_code',
    description: 'AI-powered code refactoring with specific instructions',
    category: 'code',
    requiresApproval: true,
    parameters: [
        { name: 'path', type: 'string', description: 'File to refactor', required: true },
        { name: 'instructions', type: 'string', description: 'Refactoring instructions', required: true },
        { name: 'preview', type: 'boolean', description: 'Preview changes only', required: false },
    ],
    handler: async (params, context) => {
        const filePath = params.path;
        const instructions = params.instructions;
        try {
            const fs = await import('fs/promises');
            const path = await import('path');
            const resolved = requireAllowedPath(context, filePath);
            const content = await fs.readFile(resolved, 'utf-8');
            const prompt = `Refactor this code according to: ${instructions}\n\n${content}\n\nReturn ONLY the refactored code, no explanations.`;
            const response = await context.llm.chat([
                { role: 'system', content: 'You are a refactoring expert. Return only code.' },
                { role: 'user', content: prompt },
            ]);
            if (!params.preview) {
                await fs.writeFile(resolved + '.refactored', response, 'utf-8');
            }
            return { success: true, output: params.preview ? response : `Refactored code saved to ${filePath}.refactored\n\nPreview:\n${response.slice(0, 1000)}...` };
        }
        catch (error) {
            return { success: false, output: '', error: error.message };
        }
    },
};
//# sourceMappingURL=refactor.js.map