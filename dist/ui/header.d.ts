import React from 'react';
interface HeaderProps {
    projectName: string;
    model: string;
    provider: string;
    platform: string;
    version: string;
    mode: string;
}
/** Rows this header occupies at a given terminal width (see render below).
 *  Compact (no vertical padding) so chat messages get the rows on phones. */
export declare const headerRowCount: (width: number) => number;
export declare const Header: React.FC<HeaderProps>;
export default Header;
//# sourceMappingURL=header.d.ts.map