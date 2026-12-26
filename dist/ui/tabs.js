import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Box, Text } from 'ink';
import { displayModel, fitText } from './header-utils.js';
/** Maximum number of session tabs (Chat and Swarm are unified — swarm
 *  runs per-message inside a session; each tab is a fully independent
 *  session with its own conversation and provider/model). */
export const MAX_SESSION_TABS = 3;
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
/**
 * One-row session tab bar. Left: session tabs (Alt+1..3 switches; each
 * session carries its own messages + provider/model). Right (wide
 * terminals only): active session's model · provider.
 */
export const Tabs = ({ tabs, activeIndex, model, provider, width }) => {
    const showRight = width >= 56;
    const right = showRight
        ? fitText(`${displayModel(model, width < 90 ? 16 : 28)} · ${provider}`, Math.max(8, width - 36))
        : '';
    const showModels = width >= 84;
    const labelMax = width >= 84 ? 28 : width >= 56 ? 18 : 12;
    return (_jsxs(Box, { justifyContent: "space-between", paddingX: 1, children: [_jsx(Box, { children: tabs.map((t, i) => {
                    const label = fitText(t.label, labelMax);
                    return (_jsxs(Text, { children: [i > 0 ? _jsx(Text, { dimColor: true, children: "  " }) : null, i === activeIndex
                                ? _jsxs(Text, { inverse: true, bold: true, color: "cyan", children: [" ", label, showModels && t.model ? ` ${displayModel(t.model, 14)}` : '', " "] })
                                : _jsxs(Text, { dimColor: true, children: [" ", label, showModels && t.model ? ` ${displayModel(t.model, 14)}` : '', " "] })] }, t.id));
                }) }), right ? _jsx(Text, { color: "gray", children: right }) : null] }));
};
export default Tabs;
//# sourceMappingURL=tabs.js.map