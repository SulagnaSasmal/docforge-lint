/**
 * Replaces text with spaces so that rules can ignore it. Line breaks and length are kept,
 * so every line, column, and offset still matches the original text.
 */
function blank(text: string): string {
  return text.replace(/[^\r\n]/g, " ");
}

/** Hides fenced code blocks (``` or ~~~), including fences inside lists and block quotes. */
export function maskCodeBlocks(content: string): string {
  let fence: { char: string; length: number } | undefined;

  return content
    .split(/(?<=\n)/)
    .map((line) => {
      const marker = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)?(`{3,}|~{3,})(.*)/.exec(line);

      if (fence) {
        const closes =
          marker !== null &&
          marker[1]![0] === fence.char &&
          marker[1]!.length >= fence.length &&
          marker[2]!.trim() === "";
        if (closes) fence = undefined;
        return blank(line);
      }

      // A backtick fence can't have another backtick on its opening line: that is inline code
      if (marker && !(marker[1]![0] === "`" && marker[2]!.includes("`"))) {
        fence = { char: marker[1]![0]!, length: marker[1]!.length };
        return blank(line);
      }

      return line;
    })
    .join("");
}

/** Hides code blocks and inline code. */
export function maskCode(content: string): string {
  return maskCodeBlocks(content).replace(
    /(?<!`)(`+)(?!`)((?:(?!\r?\n\r?\n)[\s\S])*?)(?<!`)\1(?!`)/g,
    (match) => blank(match)
  );
}

/** Hides code, link targets, and web addresses, where changing a word would break something. */
export function maskCodeAndLinks(content: string): string {
  return maskCode(content)
    .replace(/(\]\()([^)\r\n]*)(\))/g, (_match, open: string, target: string, close: string) => open + blank(target) + close)
    .replace(/https?:\/\/[^\s)>\]]+/g, (match) => blank(match));
}
