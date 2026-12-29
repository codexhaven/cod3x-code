import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Box, Text } from 'ink';
import { displayModel, fitText } from './header-utils.js';
/** Default label for a fresh session tab (replaced by its first prompt). */
export const defaultSessionLabel = (id) => `S${id}`;
/**
 * Name a session after its first user prompt (so tabs are recognisable
 * at a glance instead of S1/S2/S3). Collapses whitespace/newlines,
 * strips legacy !swarm/!agent prefixes, caps at 28 chars.
 */
export function sessionLabelFromPrompt(text) {
    let t = (text || '')
        .trim()
        .replace(/^(?:!swarm|!agent)\s+/i, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (!t)
        return '';
    if (t.length > 28)
        t = t.slice(0, 27).trimEnd() + '…';
    return t;
}
/** Label width cap by terminal width (keeps the tab bar on one row). */
export function tabLabelMax(width) {
    return width >= 84 ? 28 : width >= 56 ? 18 : 12;
}
function renderedTabText(t, width) {
    const labelMax = tabLabelMax(width);
    return ` ${fitText(t.label, labelMax)}${width >= 84 && t.model ? ` ${displayModel(t.model, 14)}` : ''} `;
}
/**
 * Tabs are unlimited, so the one-row bar shows a window that always
 * includes the active tab. Returns the [start, end) range to render.
 * Guarantees start <= active < end (when tabs exist); the window is
 * sized so the range fits `width` columns including separators.
 */
export function tabWindow(tabs, activeIndex, width) {
    if (tabs.length === 0)
        return { start: 0, end: 0 };
    const active = Math.max(0, Math.min(activeIndex, tabs.length - 1));
    const budget = Math.max(12, width - 4);
    const widths = tabs.map((t) => renderedTabText(t, width).length);
    let start = active;
    let end = active + 1;
    let used = widths[active];
    // Grow right first, then left, until the budget is full.
    while (end < tabs.length && used + 2 + widths[end] <= budget) {
        used += 2 + widths[end];
        end++;
    }
    while (start > 0 && used + 2 + widths[start - 1] <= budget) {
        used += 2 + widths[start - 1];
        start--;
    }
    // If still room, keep filling right (window hugs the active tab).
    while (end < tabs.length && used + 2 + widths[end] <= budget) {
        used += 2 + widths[end];
        end++;
    }
    return { start, end };
}
/**
 * 1-based screen-column rects of each VISIBLE tab (same layout math as
 * the Tabs component: 1-col left padding, 2-col separators, labels
 * fitText-capped, model suffix only on wide terminals, windowed to the
 * active tab when tabs overflow). Used for tap hit-testing — indices
 * are absolute session indices, so taps map through the window.
 */
export function computeTabRects(tabs, width, activeIndex = 0) {
    const { start, end } = tabWindow(tabs, activeIndex, width);
    let x = 2; // paddingX=1 → first content column is 2 (1-based)
    const rects = [];
    for (let i = start; i < end; i++) {
        if (i > start)
            x += 2; // separator
        const inner = renderedTabText(tabs[i], width);
        rects.push({ start: x, end: x + inner.length - 1, index: i });
        x += inner.length;
    }
    return rects;
}
/**
 * One-row session bar. Left: session tabs (Alt+1..9 or tap switches; each
 * session carries its own messages + provider/model). Right (wide
 * terminals only): active session's model · provider.
 */
export const Tabs = ({ tabs, activeIndex, model, provider, width }) => {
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
    return (_jsxs(Box, { justifyContent: "space-between", paddingX: 1, children: [_jsxs(Box, { children: [fromLabel ? _jsx(Text, { dimColor: true, children: fromLabel }) : null, tabs.slice(win.start, win.end).map((t, vi) => {
                        const i = win.start + vi;
                        const label = fitText(t.label, labelMax);
                        return (_jsxs(Text, { children: [vi > 0 ? _jsx(Text, { dimColor: true, children: "  " }) : null, i === activeIndex
                                    ? _jsxs(Text, { inverse: true, bold: true, color: "cyan", children: [" ", label, showModels && t.model ? ` ${displayModel(t.model, 14)}` : '', " "] })
                                    : _jsxs(Text, { dimColor: true, children: [" ", label, showModels && t.model ? ` ${displayModel(t.model, 14)}` : '', " "] })] }, t.id));
                    }), toLabel ? _jsx(Text, { dimColor: true, children: toLabel }) : null, overflow ? _jsxs(Text, { dimColor: true, children: [" (", tabs.length, " tabs)"] }) : null] }), right ? _jsx(Text, { color: "gray", children: right }) : null] }));
};
export default Tabs;
//# sourceMappingURL=tabs.js.map