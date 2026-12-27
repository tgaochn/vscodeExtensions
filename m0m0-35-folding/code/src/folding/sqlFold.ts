import { indentFolds } from "./indentFold";
import { LineFold, dedupeFolds, offsetFolds } from "./lineFold";

interface Frame {
  readonly kind: "begin" | "case" | "if" | "loop" | "paren";
  readonly line: number;
}

export function sqlFolds(lines: readonly string[], baseLine = 0): LineFold[] {
  return offsetFolds(
    dedupeFolds([
      ...indentFolds(lines, (line) => {
        const trimmed = line.trim();
        return trimmed.length === 0 || trimmed.startsWith("--");
      }),
      ...sqlBlocks(lines),
    ]),
    baseLine
  );
}

function sqlBlocks(lines: readonly string[]): LineFold[] {
  const folds: LineFold[] = [];
  const stack: Frame[] = [];
  let quote: "'" | '"' | undefined;
  let blockComment = false;

  const closeKind = (kind: Frame["kind"], line: number): void => {
    for (let index = stack.length - 1; index >= 0; index -= 1) {
      if (stack[index].kind !== kind) continue;
      const frame = stack[index];
      stack.length = index;
      if (line > frame.line) folds.push({ start: frame.line, end: line });
      return;
    }
  };

  const closeBareEnd = (line: number): void => {
    for (let index = stack.length - 1; index >= 0; index -= 1) {
      const kind = stack[index].kind;
      if (kind !== "begin" && kind !== "case") continue;
      const frame = stack[index];
      stack.length = index;
      if (line > frame.line) folds.push({ start: frame.line, end: line });
      return;
    }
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
      if (quote) {
        if (quote === "'" && line.startsWith("''", column)) {
          column += 1;
          continue;
        }
        if (line[column] === quote) quote = undefined;
        continue;
      }
      if (line.startsWith("--", column)) break;
      if (line.startsWith("/*", column)) {
        blockComment = true;
        column += 1;
        continue;
      }

      const character = line[column];
      if (character === "'" || character === '"') {
        quote = character;
        continue;
      }
      if (character === "(") {
        stack.push({ kind: "paren", line: lineIndex });
        continue;
      }
      if (character === ")") {
        closeKind("paren", lineIndex);
        continue;
      }

      const word = readWord(line, column);
      if (!word) continue;
      const upper = word.toUpperCase();
      column += word.length - 1;

      if (upper === "BEGIN") stack.push({ kind: "begin", line: lineIndex });
      else if (upper === "CASE") stack.push({ kind: "case", line: lineIndex });
      else if (upper === "LOOP") stack.push({ kind: "loop", line: lineIndex });
      else if (upper === "IF") stack.push({ kind: "if", line: lineIndex });
      else if (upper === "END") {
        const next = nextWord(line, column + 1);
        if (next?.word === "IF") {
          closeKind("if", lineIndex);
          column = next.end - 1;
        } else if (next?.word === "LOOP") {
          closeKind("loop", lineIndex);
          column = next.end - 1;
        } else {
          closeBareEnd(lineIndex);
        }
      }
    }
  }

  return folds;
}

function readWord(line: string, column: number): string | undefined {
  if (!/[A-Za-z_]/.test(line[column] ?? "")) return undefined;
  if (column > 0 && /[A-Za-z0-9_]/.test(line[column - 1])) return undefined;
  let end = column + 1;
  while (end < line.length && /[A-Za-z0-9_]/.test(line[end])) end += 1;
  return line.slice(column, end);
}

function nextWord(line: string, column: number): { word: string; end: number } | undefined {
  let index = column;
  while (index < line.length && /\s/.test(line[index])) index += 1;
  const word = readWord(line, index);
  if (!word) return undefined;
  return { word: word.toUpperCase(), end: index + word.length };
}
