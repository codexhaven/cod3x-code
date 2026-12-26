import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Box, Text } from 'ink';
import { displayModel, fitText } from './header-utils.js';
export const APP_TABS = [
    { id: 'chat', label: 'Chat' },
    { id: 'swarm', label: 'Swarm' },
    { id: 'trail', label: 'Trail' },
    { id: 'mcp', label: 'MCP' },
];
/**
 * One-row tab bar replacing the old multi-row header box.
 * Left: mode tabs (Alt+1..4 switches). Right (wide terminals only):
 * current model · provider. The status bar remains at the bottom.
 */
export const Tabs = ({ active, model, provider, width }) => {
    const showRight = width >= 56;
    const right = showRight
        ? fitText(`${displayModel(model, width < 90 ? 16 : 28)} · ${provider}`, Math.max(8, width - 36))
        : '';
    return (_jsxs(Box, { justifyContent: "space-between", paddingX: 1, children: [_jsx(Box, { children: APP_TABS.map((t, i) => (_jsxs(Text, { children: [i > 0 ? _jsx(Text, { dimColor: true, children: "  " }) : null, t.id === active
                            ? _jsxs(Text, { inverse: true, bold: true, color: "cyan", children: [" ", t.label, " "] })
                            : _jsxs(Text, { dimColor: true, children: [" ", t.label, " "] })] }, t.id))) }), right ? _jsx(Text, { color: "gray", children: right }) : null] }));
};
export default Tabs;
//# sourceMappingURL=tabs.js.map