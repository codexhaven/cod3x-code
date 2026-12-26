import React from 'react';
export type AppTabId = 'chat' | 'swarm' | 'trail' | 'mcp';
export declare const APP_TABS: {
    id: AppTabId;
    label: string;
}[];
interface TabsProps {
    active: string;
    model: string;
    provider: string;
    width: number;
}
/**
 * One-row tab bar replacing the old multi-row header box.
 * Left: mode tabs (Alt+1..4 switches). Right (wide terminals only):
 * current model · provider. The status bar remains at the bottom.
 */
export declare const Tabs: React.FC<TabsProps>;
export default Tabs;
//# sourceMappingURL=tabs.d.ts.map