import { indentFolds } from "./indentFold";
import { LineFold, dedupeFolds, offsetFolds } from "./lineFold";

interface Frame {
  readonly kind: "if" | "case" | "do" | "brace" | "paren";
  readonly line: number;
}

const HEREDOC_PATTERN = /<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/;

export function shellFolds(lines: readonly string[], baseLine = 0): LineFold[] {
  return offsetFolds(
    dedupeFolds([
      ...indentFolds(lines, (line) => {
        const trimmed = line.trim();
        return trimmed.length === 0 || trimmed.startsWith("#");
      }),
      ...shellBlocks(lines),
    ]),
    baseLine
  );
}

function shellBlocks(lines: readonly string[]): LineFold[] {
  const folds: LineFold[] = [];
  const stack: Frame[] = [];
  let quote: "'" | '"' | undefined;
  let heredoc: string | undefined;
  let dollarBrace = 0;

  const closeKind = (kind: Frame["kind"], line: number): void => {
    for (let index = stack.length - 1; index >= 0; index -= 1) {
      if (stack[index].kind !== kind) continue;
      const frame = stack[index];
      stack.length = index;
      if (line > frame.line) folds.push({ start: frame.line, end: line });
      return;
    }
  };

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    if (heredoc) {
      if (line.trim() === heredoc) heredoc = undefined;
      continue;
    }

    for (let column = 0; column < line.length; column += 1) {
      const character = line[column];
      if (quote === "'") {
        if (character === "'") quote = undefined;
        continue;
      }
      if (quote === '"') {
        if (character === "\\" && line[column + 1] !== undefined) {
          column += 1;
          continue;
        }
        if (character === '"') quote = undefined;
        continue;
      }
      if (character === "\\") {
        column += 1;
        continue;
      }
      if (character === "#") break;
      if (character === "'" || character === '"') {
        quote = character;
        continue;
      }
      if (line.startsWith("<<", column)) {
        const heredocMatch = HEREDOC_PATTERN.exec(line.slice(column));
        if (heredocMatch) {
          heredoc = heredocMatch[2];
          break;
        }
      }

      if (character === "{" && line[column - 1] === "$") {
        dollarBrace += 1;
        continue;
      }
      if (character === "}" && dollarBrace > 0) {
        dollarBrace -= 1;
        continue;
      }
      if (character === "{") {
        stack.push({ kind: "brace", line: lineIndex });
        continue;
      }
      if (character === "}") {
        closeKind("brace", lineIndex);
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
      column += word.length - 1;
      if (word === "if") stack.push({ kind: "if", line: lineIndex });
      else if (word === "fi") closeKind("if", lineIndex);
      else if (word === "case") stack.push({ kind: "case", line: lineIndex });
      else if (word === "esac") closeKind("case", lineIndex);
      else if (word === "do") stack.push({ kind: "do", line: lineIndex });
      else if (word === "done") closeKind("do", lineIndex);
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
