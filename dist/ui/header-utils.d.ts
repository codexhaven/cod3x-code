/**
 * Pure layout helpers for the header banner (unit-testable without Ink).
 */
export declare function fitText(text: string, max: number): string;
/**
 * Display form of a model id: drop a leading provider prefix segment
 * (e.g. "opencode/", "nvidia/") and cap at `max` chars with an ellipsis,
 * so long ids never collide with neighbouring header fields.
 */
export declare function displayModel(model: string, max?: number): string;
//# sourceMappingURL=header-utils.d.ts.map