import { LineFold, dedupeFolds, offsetFolds } from "./lineFold";

export interface DelimiterPair {
  readonly open: string;
  readonly close: string;
}

export interface BlockCommentToken {
  readonly start: string;
  readonly end: string;
}

export interface BracketFoldOptions {
  readonly delimiterPairs: readonly DelimiterPair[];
  readonly stringDelimiters: readonly string[];
  readonly lineCommentTokens?: readonly string[];
  readonly blockCommentTokens?: readonly BlockCommentToken[];
}

interface StackEntry {
  readonly close: string;
  readonly opener: string;
  readonly line: number;
}

export const JSON_BRACKET_OPTIONS: BracketFoldOptions = {
  delimiterPairs: [
    { open: "{", close: "}" },
    { open: "[", close: "]" },
  ],
  stringDelimiters: ['"'],
  lineCommentTokens: ["//"],
  blockCommentTokens: [{ start: "/*", end: "*/" }],
};

export const JS_BRACKET_OPTIONS: BracketFoldOptions = {
  delimiterPairs: [
    { open: "{", close: "}" },
    { open: "[", close: "]" },
    { open: "(", close: ")" },
  ],
  stringDelimiters: ['"', "'", "`"],
  lineCommentTokens: ["//"],
  blockCommentTokens: [{ start: "/*", end: "*/" }],
};

export const CSS_BRACKET_OPTIONS: BracketFoldOptions = {
  delimiterPairs: [{ open: "{", close: "}" }],
  stringDelimiters: ['"', "'"],
  blockCommentTokens: [{ start: "/*", end: "*/" }],
};

export const SCSS_BRACKET_OPTIONS: BracketFoldOptions = {
  ...CSS_BRACKET_OPTIONS,
  lineCommentTokens: ["//"],
};

export function foldBrackets(
  lines: readonly string[],
  baseLine = 0,
  options: BracketFoldOptions
): LineFold[] {
  return offsetFolds(dedupeFolds(collectBrackets(lines, options)), baseLine);
}

export function collectBrackets(lines: readonly string[], options: BracketFoldOptions): LineFold[] {
  const ranges: LineFold[] = [];
  const stack: StackEntry[] = [];
  const lineComments = [...(options.lineCommentTokens ?? [])].sort((a, b) => b.length - a.length);
  const blockComments = [...(options.blockCommentTokens ?? [])].sort((a, b) => b.start.length - a.start.length);
  const delimiters = [...options.delimiterPairs].sort((a, b) => b.open.length - a.open.length);
  let activeString: string | undefined;
  let escaping = false;
  let activeBlockComment: BlockCommentToken | undefined;
  let blockCommentStart = -1;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];

    for (let column = 0; column < line.length; column += 1) {
      if (activeBlockComment) {
        if (line.startsWith(activeBlockComment.end, column)) {
          if (blockCommentStart >= 0 && lineIndex > blockCommentStart) {
            ranges.push({ start: blockCommentStart, end: lineIndex, kind: "comment" });
          }
          column += activeBlockComment.end.length - 1;
          activeBlockComment = undefined;
          blockCommentStart = -1;
        }
        continue;
      }

      if (activeString) {
        const character = line[column];
        if (escaping) {
          escaping = false;
          continue;
        }
        if (character === "\\") {
          escaping = true;
          continue;
        }
        if (character === activeString) activeString = undefined;
        continue;
      }

      const lineComment = lineComments.find((token) => line.startsWith(token, column));
      if (lineComment) break;

      const blockComment = blockComments.find((token) => line.startsWith(token.start, column));
      if (blockComment) {
        activeBlockComment = blockComment;
        blockCommentStart = lineIndex;
        column += blockComment.start.length - 1;
        continue;
      }

      const stringDelimiter = options.stringDelimiters.find((token) => line.startsWith(token, column));
      if (stringDelimiter) {
        activeString = stringDelimiter;
        escaping = false;
        continue;
      }

      const opening = delimiters.find((pair) => line.startsWith(pair.open, column));
      if (opening) {
        stack.push({ close: opening.close, opener: opening.open, line: lineIndex });
        column += opening.open.length - 1;
        continue;
      }

      const closing = delimiters.find((pair) => line.startsWith(pair.close, column));
      if (!closing) continue;

      const openEntry = stack[stack.length - 1];
      if (!openEntry || openEntry.close !== closing.close) {
        column += closing.close.length - 1;
        continue;
      }

      stack.pop();
      column += closing.close.length - 1;
      if (lineIndex > openEntry.line) {
        ranges.push({ start: openEntry.line, end: lineIndex, opener: openEntry.opener });
      }
    }

    escaping = false;
  }

  return ranges;
}
