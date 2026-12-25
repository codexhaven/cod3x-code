import { jsxs as _jsxs, jsx as _jsx, Fragment as _Fragment } from "react/jsx-runtime";
import { Box, Text, useStdout } from 'ink';
import { displayModel, fitText } from './header-utils.js';
export const StatusBar = ({ status, model, tools, agents, files, tokens, platform, mode }) => {
    const { stdout } = useStdout();
    const width = stdout?.columns ?? 80;
    const narrow = width < 96;
    return (_jsxs(Box, { borderStyle: "single", borderColor: "gray", paddingX: 1, justifyContent: "space-between", children: [_jsxs(Text, { color: status === 'Ready' ? 'green' : 'yellow', children: ["Status: ", fitText(status, narrow ? 12 : 22)] }), _jsx(Text, { color: "gray", children: "|" }), _jsx(Text, { color: "green", children: displayModel(model) }), _jsx(Text, { color: "gray", children: "|" }), _jsxs(Text, { color: "yellow", children: ["Tools:", tools] }), !narrow && (_jsxs(_Fragment, { children: [_jsx(Text, { color: "gray", children: "|" }), _jsxs(Text, { color: "magenta", children: ["Agents:", agents] }), _jsx(Text, { color: "gray", children: "|" }), _jsxs(Text, { color: "blue", children: ["Files:", files] }), _jsx(Text, { color: "gray", children: "|" }), _jsxs(Text, { color: "cyan", children: ["Tokens:", tokens.toLocaleString()] })] })), _jsx(Text, { color: "gray", children: "|" }), _jsx(Text, { color: "red", children: platform })] }));
};
export default StatusBar;
//# sourceMappingURL=status-bar.js.map