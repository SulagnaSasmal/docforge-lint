export function countWords(text: string): number {
  const matches = text.trim().match(/\b[\p{L}\p{N}_'-]+\b/gu);
  return matches?.length ?? 0;
}

/** Counts the lines before the body, so findings can point at the line in the whole file. */
export function countLinesBeforeBody(raw: string, content: string): number {
  return raw.slice(0, raw.length - content.length).split("\n").length - 1;
}
