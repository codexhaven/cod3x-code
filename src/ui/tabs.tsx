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

/** Default label for a fresh session tab (replaced by its first prompt). */
export const defaultSessionLabel = (id: number) => `S${id}`;

/**
 * Name a session after its first user prompt (so tabs are recognisable
 * at a glance instead of S1/S2/S3). Collapses whitespace/newlines,
 * strips legacy !swarm/!agent prefixes, caps at 28 chars.
 */
export function sessionLabelFromPrompt(text: string): string {
  let t = (text || '')
    .trim()
    .replace(/^(?:!swarm|!agent)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return '';
  if (t.length > 28) t = t.slice(0, 27).trimEnd() + '…';
  return t;
}

/** Label width cap by terminal width (keeps the tab bar on one row). */
export function tabLabelMax(width: number): number {
  return width >= 84 ? 28 : width >= 56 ? 18 : 12;
}

/**
 * 1-based screen-column rects of each rendered tab (same layout math as
 * the Tabs component: 1-col left padding, 2-col separators, labels
 * fitText-capped, model suffix only on wide terminals). Used for tap
 * hit-testing on touch terminals (Termux forwards touches as mouse).
 */
export function computeTabRects(tabs: SessionTabInfo[], width: number): { start: number; end: number }[] {
  const labelMax = tabLabelMax(width);
  const showModels = width >= 84;
  let x = 2; // paddingX=1 → first content column is 2 (1-based)
  return tabs.map((t, i) => {
    if (i > 0) x += 2; // separator
    const inner = ` ${fitText(t.label, labelMax)}${showModels && t.model ? ` ${displayModel(t.model, 14)}` : ''} `;
    const rect = { start: x, end: x + inner.length - 1 };
    x += inner.length;
    return rect;
  });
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
  const labelMax = tabLabelMax(width);
  return (
    <Box justifyContent="space-between" paddingX={1}>
      <Box>
        {tabs.map((t, i) => {
          const label = fitText(t.label, labelMax);
          return (
            <Text key={t.id}>
              {i > 0 ? <Text dimColor>  </Text> : null}
              {i === activeIndex
                ? <Text inverse bold color="cyan"> {label}{showModels && t.model ? ` ${displayModel(t.model, 14)}` : ''} </Text>
                : <Text dimColor> {label}{showModels && t.model ? ` ${displayModel(t.model, 14)}` : ''} </Text>}
            </Text>
          );
        })}
      </Box>
      {right ? <Text color="gray">{right}</Text> : null}
    </Box>
  );
};

export default Tabs;
