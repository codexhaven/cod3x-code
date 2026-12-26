import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { Box, Text, useStdout } from 'ink';
import { displayModel, fitText } from './header-utils.js';
/** Rows this header occupies at a given terminal width (see render below).
 *  Compact (no vertical padding) so chat messages get the rows on phones. */
export const headerRowCount = (width) => (width < 72 ? 9 : 6);
export const Header = ({ projectName, model, provider, platform, version, mode }) => {
    const { stdout } = useStdout();
    const width = stdout?.columns ?? 80;
    const narrow = width < 72;
    const field = (label, value, color) => (_jsxs(Text, { color: "gray", children: [label, ": ", _jsx(Text, { color: color, children: value })] }));
    return (_jsxs(Box, { flexDirection: "column", borderStyle: "double", borderColor: "cyan", paddingX: 2, children: [_jsx(Box, { justifyContent: "center", children: _jsxs(Text, { bold: true, color: "green", children: ["Cod3x Code v", version, " by CodexHaven"] }) }), narrow ? (_jsxs(Box, { flexDirection: "column", marginTop: 1, children: [field('Project', fitText(projectName, Math.max(10, width - 16)), 'yellow'), field('Model', displayModel(model, Math.max(14, width - 18)), 'green'), field('Provider', fitText(provider, Math.max(10, width - 18)), 'cyan'), field('Platform', platform, 'magenta'), field('Mode', mode, 'blue')] })) : (_jsxs(_Fragment, { children: [_jsxs(Box, { justifyContent: "space-between", marginTop: 1, children: [field('Project', fitText(projectName, 26), 'yellow'), field('Platform', platform, 'magenta')] }), _jsxs(Box, { justifyContent: "space-between", children: [field('Model', displayModel(model, 34), 'green'), field('Provider', fitText(provider, 26), 'cyan'), field('Mode', mode, 'blue')] })] }))] }));
};
export default Header;
//# sourceMappingURL=header.js.map