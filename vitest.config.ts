import { defineConfig } from 'vitest/config';
import path from 'node:path';

const dirs = [
  'core', 'tools', 'commands', 'agents', 'mcp', 'ui', 'hooks',
  'memory', 'utils', 'config', 'context', 'llm', 'platform', 'swarm',
];

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@codex-types\/(.*)$/, replacement: path.resolve('src/types/$1') },
      ...dirs.map((d) => ({
        find: new RegExp(`^@${d}\\/(.*)$`),
        replacement: path.resolve(`src/${d}/$1`),
      })),
      { find: /^@\/(.*)$/, replacement: path.resolve('src/$1') },
    ],
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
