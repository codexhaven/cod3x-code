import React from 'react';
/** Maximum number of session tabs (Chat and Swarm are unified — swarm
 *  runs per-message inside a session; each tab is a fully independent
 *  session with its own conversation and provider/model). */
export declare const MAX_SESSION_TABS = 3;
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
export declare const Tabs: React.FC<TabsProps>;
export default Tabs;
//# sourceMappingURL=tabs.d.ts.map