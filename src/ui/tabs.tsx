import React from 'react';
import { Box, Text } from 'ink';
import { displayModel, fitText } from './header-utils';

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

function renderedTabText(t: SessionTabInfo, width: number): string {
  const labelMax = tabLabelMax(width);
  return ` ${fitText(t.label, labelMax)}${width >= 84 && t.model ? ` ${displayModel(t.model, 14)}` : ''} `;
}

/**
 * Tabs are unlimited, so the one-row bar shows a window that always
 * includes the active tab. Returns the [start, end) range to render.
 * Guarantees start <= active < end (when tabs exist); the window is
 * sized so the range fits `width` columns including separators.
 */
export function tabWindow(tabs: SessionTabInfo[], activeIndex: number, width: number): { start: number; end: number } {
  if (tabs.length === 0) return { start: 0, end: 0 };
  const active = Math.max(0, Math.min(activeIndex, tabs.length - 1));
  const budget = Math.max(12, width - 4);
  const widths = tabs.map((t) => renderedTabText(t, width).length);
  let start = active;
  let end = active + 1;
  let used = widths[active];
  // Grow right first, then left, until the budget is full.
  while (end < tabs.length && used + 2 + widths[end] <= budget) { used += 2 + widths[end]; end++; }
  while (start > 0 && used + 2 + widths[start - 1] <= budget) { used += 2 + widths[start - 1]; start--; }
  // If still room, keep filling right (window hugs the active tab).
  while (end < tabs.length && used + 2 + widths[end] <= budget) { used += 2 + widths[end]; end++; }
  return { start, end };
}

/**
 * 1-based screen-column rects of each VISIBLE tab (same layout math as
 * the Tabs component: 1-col left padding, 2-col separators, labels
 * fitText-capped, model suffix only on wide terminals, windowed to the
 * active tab when tabs overflow). Used for tap hit-testing — indices
 * are absolute session indices, so taps map through the window.
 */
export function computeTabRects(tabs: SessionTabInfo[], width: number, activeIndex = 0): { start: number; end: number; index: number }[] {
  const { start, end } = tabWindow(tabs, activeIndex, width);
  let x = 2; // paddingX=1 → first content column is 2 (1-based)
  const rects: { start: number; end: number; index: number }[] = [];
  for (let i = start; i < end; i++) {
    if (i > start) x += 2; // separator
    const inner = renderedTabText(tabs[i], width);
    rects.push({ start: x, end: x + inner.length - 1, index: i });
    x += inner.length;
  }
  return rects;
}

interface TabsProps {
  /** Session tabs to render (unlimited; windowed around the active tab). */
  tabs: SessionTabInfo[];
  /** Index of the active session tab. */
  activeIndex: number;
  /** Live model/provider of the active session (right side of the bar). */
  model: string;
  provider: string;
  width: number;
}

/**
 * One-row session bar. Left: session tabs (Alt+1..9 or tap switches; each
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
  const win = tabWindow(tabs, activeIndex, width);
  const overflow = win.start > 0 || win.end < tabs.length;
  const fromLabel = win.start > 0 ? `< ${win.start} · ` : '';
  const toLabel = win.end < tabs.length ? ` · +${tabs.length - win.end}` : '';
  return (
    <Box justifyContent="space-between" paddingX={1}>
      <Box>
        {fromLabel ? <Text dimColor>{fromLabel}</Text> : null}
        {tabs.slice(win.start, win.end).map((t, vi) => {
          const i = win.start + vi;
          const label = fitText(t.label, labelMax);
          return (
            <Text key={t.id}>
              {vi > 0 ? <Text dimColor>  </Text> : null}
              {i === activeIndex
                ? <Text inverse bold color="cyan"> {label}{showModels && t.model ? ` ${displayModel(t.model, 14)}` : ''} </Text>
                : <Text dimColor> {label}{showModels && t.model ? ` ${displayModel(t.model, 14)}` : ''} </Text>}
            </Text>
          );
        })}
        {toLabel ? <Text dimColor>{toLabel}</Text> : null}
        {overflow ? <Text dimColor> ({tabs.length} tabs)</Text> : null}
      </Box>
      {right ? <Text color="gray">{right}</Text> : null}
    </Box>
  );
};

export default Tabs;
