import React from 'react';
export interface SessionTabInfo {
    id: number;
    label: string;
    provider?: string;
    model?: string;
}
/** Default label for a fresh session tab (replaced by its first prompt). */
export declare const defaultSessionLabel: (id: number) => string;
/**
 * Name a session after its first user prompt (so tabs are recognisable
 * at a glance instead of S1/S2/S3). Collapses whitespace/newlines,
 * strips legacy !swarm/!agent prefixes, caps at 28 chars.
 */
export declare function sessionLabelFromPrompt(text: string): string;
/** Label width cap by terminal width (keeps the tab bar on one row). */
export declare function tabLabelMax(width: number): number;
/**
 * Tabs are unlimited, so the one-row bar shows a window that always
 * includes the active tab. Returns the [start, end) range to render.
 * Guarantees start <= active < end (when tabs exist); the window is
 * sized so the range fits `width` columns including separators.
 */
export declare function tabWindow(tabs: SessionTabInfo[], activeIndex: number, width: number): {
    start: number;
    end: number;
};
/**
 * 1-based screen-column rects of each VISIBLE tab (same layout math as
 * the Tabs component: 1-col left padding, 2-col separators, labels
 * fitText-capped, model suffix only on wide terminals, windowed to the
 * active tab when tabs overflow). Used for tap hit-testing — indices
 * are absolute session indices, so taps map through the window.
 */
export declare function computeTabRects(tabs: SessionTabInfo[], width: number, activeIndex?: number): {
    start: number;
    end: number;
    index: number;
    closeStart: number;
}[];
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
 * One-row session bar. Left: session tabs (Alt+1..9 or tap switches, tap
 * ✕ closes; each session carries its own messages + provider/model). Right (wide
 * terminals only): active session's model · provider.
 */
export declare const Tabs: React.FC<TabsProps>;
export default Tabs;
//# sourceMappingURL=tabs.d.ts.map