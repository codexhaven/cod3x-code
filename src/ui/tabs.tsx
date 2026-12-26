import React from 'react';
import { Box, Text } from 'ink';
import { displayModel, fitText } from './header-utils';

/** Maximum number of session tabs (Chat and Swarm are unified — swarm
 *  runs per-message inside a session; each tab is a fully independent
 *  session with its own conversation and provider/model). */
export const MAX_SESSION_TABS = 3;

export interface SessionTabInfo {
  id: number;
  label: string;
  provider?: string;
  model?: string;
}

interface TabsProps {
  /** Session tabs to render (max MAX_SESSION_TABS). */
  tabs: SessionTabInfo[];
  /** Index of the active session tab. */
  activeIndex: number;
  /** Live model/provider of the active session (right side of the bar). */
  model: string;
  provider: string;
  width: number;
}

/**
 * One-row session tab bar. Left: session tabs (Alt+1..3 switches; each
 * session carries its own messages + provider/model). Right (wide
 * terminals only): active session's model · provider.
 */
export const Tabs: React.FC<TabsProps> = ({ tabs, activeIndex, model, provider, width }) => {
  const showRight = width >= 56;
  const right = showRight
    ? fitText(`${displayModel(model, width < 90 ? 16 : 28)} · ${provider}`, Math.max(8, width - 36))
    : '';
  const showModels = width >= 84;
  return (
    <Box justifyContent="space-between" paddingX={1}>
      <Box>
        {tabs.map((t, i) => (
          <Text key={t.id}>
            {i > 0 ? <Text dimColor>  </Text> : null}
            {i === activeIndex
              ? <Text inverse bold color="cyan"> {t.label}{showModels && t.model ? ` ${displayModel(t.model, 14)}` : ''} </Text>
              : <Text dimColor> {t.label}{showModels && t.model ? ` ${displayModel(t.model, 14)}` : ''} </Text>}
          </Text>
        ))}
      </Box>
      {right ? <Text color="gray">{right}</Text> : null}
    </Box>
  );
};

export default Tabs;
