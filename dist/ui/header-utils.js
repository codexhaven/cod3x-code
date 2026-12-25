/**
 * Pure layout helpers for the header banner (unit-testable without Ink).
 */
export function fitText(text, max) {
    if (max < 2)
        return '';
    return text.length > max ? text.slice(0, max - 1) + '…' : text;
}
/**
 * Display form of a model id: drop a leading provider prefix segment
 * (e.g. "opencode/", "nvidia/") and cap at `max` chars with an ellipsis,
 * so long ids never collide with neighbouring header fields.
 */
export function displayModel(model, max = 26) {
    const slash = model.indexOf('/');
    const bare = slash > 0 && slash <= 12 ? model.slice(slash + 1) : model;
    return fitText(bare, max);
}
//# sourceMappingURL=header-utils.js.map