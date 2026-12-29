export const commentLimit = 1000;

export function normalizeComment(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  return value.trim().slice(0, commentLimit) || undefined;
}
