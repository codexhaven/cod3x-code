/**
 * Pure layout helpers for the header banner (unit-testable without Ink).
 */

export function fitText(text: string, max: number): string {
  if (max < 2) return '';
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

/** Display form of a model id: drop the opencode/ prefix, cap at 26 chars. */
export function displayModel(model: string): string {
  const m = model.startsWith('opencode/') ? model.slice('opencode/'.length) : model;
  return fitText(m, 26);
}
