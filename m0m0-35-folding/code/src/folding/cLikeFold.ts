import { JS_BRACKET_OPTIONS, collectBrackets } from "./bracketFold";
import { LineFold, dedupeFolds, indentationOf, offsetFolds } from "./lineFold";

const HEADER_PATTERN =
  /^\s*(?:\}\s*)?(else\s+if|elseif|catch|finally|else|if|for|while|switch|try|foreach|do|lock|using|synchronized)\b/;

const IDENTIFIER = /[A-Za-z0-9_$]/;

export function cLikeExtraFolds(lines: readonly string[], baseLine = 0): LineFold[] {
  const brackets = collectBrackets(lines, JS_BRACKET_OPTIONS);
  const curly = brackets.filter((fold) => fold.opener === "{");
  const comments = brackets.filter((fold) => fold.kind === "comment");
  return offsetFolds(
    dedupeFolds([
      ...comments,
      ...foldCases(lines),
      ...foldControlHeaders(lines, curly),
      ...foldImports(lines),
      ...foldLineComments(lines, "//"),
      ...foldRegions(lines),
    ]),
    baseLine
  );
}

export function foldRegions(lines: readonly string[]): LineFold[] {
  const folds: LineFold[] = [];
  const stack: number[] = [];

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    if (isRegionStart(line)) {
      stack.push(lineIndex);
      continue;
    }
    if (isRegionEnd(line) && stack.length > 0) {
      const start = stack.pop();
      if (start !== undefined && lineIndex > start) {
        folds.push({ start, end: lineIndex, kind: "region" });
      }
    }
  }

  return folds;
}

export function foldLineComments(lines: readonly string[], marker: string): LineFold[] {
  const folds: LineFold[] = [];
  let start = -1;

  const closeGroup = (end: number): void => {
    if (start >= 0 && end - start + 1 >= 3) {
      folds.push({ start, end, kind: "comment" });
    }
    start = -1;
  };

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const trimmed = lines[lineIndex].trim();
    if (trimmed.startsWith(marker)) {
      if (start < 0) start = lineIndex;
      continue;
    }
    closeGroup(lineIndex - 1);
  }

  closeGroup(lines.length - 1);
  return folds;
}

function foldImports(lines: readonly string[]): LineFold[] {
  const folds: LineFold[] = [];
  let lineIndex = 0;

  while (lineIndex < lines.length) {
    if (!/^\s*import\b/.test(lines[lineIndex])) {
      lineIndex += 1;
      continue;
    }

    const headerIndent = indentationOf(lines[lineIndex], 4);
    const start = lineIndex;
    let end = lineIndex;
    lineIndex += 1;

    while (lineIndex < lines.length) {
      const trimmed = lines[lineIndex].trim();
      if (trimmed.length === 0) break;

      const indent = indentationOf(lines[lineIndex], 4);
      const sameLevelImport = indent === headerIndent && /^\s*import\b/.test(lines[lineIndex]);
      const continuation = indent > headerIndent;
      const closingLine = indent === headerIndent && /^[}\])]/.test(trimmed);
      if (!sameLevelImport && !continuation && !closingLine) break;

      end = lineIndex;
      lineIndex += 1;
    }

    if (end > start) folds.push({ start, end, kind: "imports" });
  }

  return folds;
}

function foldControlHeaders(lines: readonly string[], curly: readonly LineFold[]): LineFold[] {
  const folds: LineFold[] = [];

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    if (!HEADER_PATTERN.test(lines[lineIndex])) continue;
    if (curly.some((fold) => fold.start === lineIndex)) continue;

    const bodyLine = nextCodeLine(lines, lineIndex + 1);
    if (bodyLine < 0) continue;

    const curlyFold = curly.find((fold) => fold.start === bodyLine);
    if (curlyFold && /^\s*\{/.test(lines[bodyLine])) {
      folds.push({ start: lineIndex, end: curlyFold.end });
      continue;
    }

    if (!HEADER_PATTERN.test(lines[bodyLine]) && !/^\s*\{/.test(lines[bodyLine])) {
      folds.push({ start: lineIndex, end: bodyLine });
    }
  }

  return folds;
}

function nextCodeLine(lines: readonly string[], from: number): number {
  for (let lineIndex = from; lineIndex < lines.length; lineIndex += 1) {
    const trimmed = lines[lineIndex].trim();
    if (trimmed.length === 0 || trimmed.startsWith("//")) continue;
    return lineIndex;
  }
  return -1;
}

function foldCases(lines: readonly string[]): LineFold[] {
  const folds: LineFold[] = [];
  const openCases: { start: number; depth: number }[] = [];
  let braceDepth = 0;
  let parenDepth = 0;
  let stringQuote: '"' | "'" | "`" | undefined;
  let escaping = false;
  let blockComment = false;
  let pending: { line: number; brace: number; paren: number } | undefined;

  const closeDepth = (depth: number, endLine: number): void => {
    for (let index = openCases.length - 1; index >= 0; index -= 1) {
      if (openCases[index].depth !== depth) continue;
      const openCase = openCases.splice(index, 1)[0];
      if (endLine > openCase.start) {
        folds.push({ start: openCase.start, end: endLine });
      }
    }
  };

  const openCase = (line: number, depth: number): void => {
    closeDepth(depth, line - 1);
    openCases.push({ start: line, depth });
    pending = undefined;
  };

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];

    for (let column = 0; column < line.length; column += 1) {
      if (blockComment) {
        if (line.startsWith("*/", column)) {
          blockComment = false;
          column += 1;
        }
        continue;
      }

      if (stringQuote) {
        const character = line[column];
        if (escaping) {
          escaping = false;
          continue;
        }
        if (character === "\\") {
          escaping = true;
          continue;
        }
        if (character === stringQuote) stringQuote = undefined;
        continue;
      }

      if (line.startsWith("//", column)) break;
      if (line.startsWith("/*", column)) {
        blockComment = true;
        column += 1;
        continue;
      }

      const character = line[column];
      if (character === '"' || character === "'" || character === "`") {
        stringQuote = character;
        continue;
      }

      if (matchWord(line, column, "case") || matchWord(line, column, "default")) {
        pending = { line: lineIndex, brace: braceDepth, paren: parenDepth };
        column += character === "c" ? 3 : 6;
        continue;
      }

      if (
        pending &&
        parenDepth === pending.paren &&
        braceDepth === pending.brace &&
        (character === ":" || (character === "-" && line[column + 1] === ">"))
      ) {
        openCase(lineIndex, braceDepth);
        if (character === "-") column += 1;
        continue;
      }

      if (pending && (character === ";" || character === "{")) pending = undefined;

      if (character === "(") parenDepth += 1;
      else if (character === ")") parenDepth = Math.max(0, parenDepth - 1);
      else if (character === "{") braceDepth += 1;
      else if (character === "}") {
        closeDepth(braceDepth, lineIndex - 1);
        braceDepth = Math.max(0, braceDepth - 1);
      }
    }

    escaping = false;
  }

  const lastLine = lines.length - 1;
  for (const openCase of openCases) {
    if (lastLine > openCase.start) folds.push({ start: openCase.start, end: lastLine });
  }

  return folds;
}

function matchWord(line: string, column: number, word: string): boolean {
  if (!line.startsWith(word, column)) return false;
  const before = column > 0 ? line[column - 1] : "";
  const after = line[column + word.length] ?? "";
  return !IDENTIFIER.test(before) && !IDENTIFIER.test(after);
}

function isRegionStart(line: string): boolean {
  return /^\s*\/\/\s*#region\b/.test(line) || /^\s*#region\b/.test(line) || /^\s*#\s+region\b/.test(line);
}

function isRegionEnd(line: string): boolean {
  return /^\s*\/\/\s*#endregion\b/.test(line) || /^\s*#endregion\b/.test(line) || /^\s*#\s+endregion\b/.test(line);
}
