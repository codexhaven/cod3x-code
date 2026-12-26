import React from 'react';
import { Box, Text } from 'ink';
import { displayModel, fitText } from './header-utils';

export type AppTabId = 'chat' | 'swarm' | 'trail' | 'mcp';

export const APP_TABS: { id: AppTabId; label: string }[] = [
  { id: 'chat', label: 'Chat' },
  { id: 'swarm', label: 'Swarm' },
  { id: 'trail', label: 'Trail' },
  { id: 'mcp', label: 'MCP' },
];

interface TabsProps {
  active: string;
  model: string;
  provider: string;
  width: number;
}

/**
 * One-row tab bar replacing the old multi-row header box.
 * Left: mode tabs (Alt+1..4 switches). Right (wide terminals only):
 * current model · provider. The status bar remains at the bottom.
 */
export const Tabs: React.FC<TabsProps> = ({ active, model, provider, width }) => {
  const showRight = width >= 56;
  const right = showRight
    ? fitText(`${displayModel(model, width < 90 ? 16 : 28)} · ${provider}`, Math.max(8, width - 36))
    : '';
  return (
    <Box justifyContent="space-between" paddingX={1}>
      <Box>
        {APP_TABS.map((t, i) => (
          <Text key={t.id}>
            {i > 0 ? <Text dimColor>  </Text> : null}
            {t.id === active
              ? <Text inverse bold color="cyan"> {t.label} </Text>
              : <Text dimColor> {t.label} </Text>}
          </Text>
        ))}
      </Box>
      {right ? <Text color="gray">{right}</Text> : null}
    </Box>
  );
};

export default Tabs;
