/**
 * Pure layout helpers for the header banner (unit-testable without Ink).
 */
export function fitText(text, max) {
    if (max < 2)
        return '';
    return text.length > max ? text.slice(0, max - 1) + '…' : text;
}
/** Display form of a model id: drop the opencode/ prefix, cap at 26 chars. */
export function displayModel(model) {
    const m = model.startsWith('opencode/') ? model.slice('opencode/'.length) : model;
    return fitText(m, 26);
}
//# sourceMappingURL=header-utils.js.map