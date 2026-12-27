import { foldLineComments, foldRegions } from "./cLikeFold";
import { LineFold, dedupeFolds, indentationOf, offsetFolds } from "./lineFold";

interface PyString {
  quote: "'" | '"';
  triple: boolean;
  raw: boolean;
  startLine: number;
}

interface PyParen {
  char: "(" | "[" | "{";
  line: number;
}

interface LineMeta {
  indent: number;
  blank: boolean;
  commentOnly: boolean;
  inStringAtStart: boolean;
  parenAtStart: number;
}

const CLOSER_FOR: Record<string, "(" | "[" | "{"> = {
  ")": "(",
  "]": "[",
  "}": "{",
};

export function pythonFolds(lines: readonly string[], baseLine = 0): LineFold[] {
  return offsetFolds(dedupeFolds(collectPython(lines)), baseLine);
}

function collectPython(lines: readonly string[]): LineFold[] {
  const folds: LineFold[] = [];
  const metas: LineMeta[] = [];
  const headers: { start: number; headerLine: number; indent: number }[] = [];
  const importSpans: { start: number; end: number }[] = [];
  let activeString: PyString | undefined;
  const parens: PyParen[] = [];
  let statementStart: number | undefined;
  let statementCode = "";

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    const inStringAtStart = activeString !== undefined;
    const parenAtStart = parens.length;
    const trimmed = line.trim();
    metas.push({
      indent: indentationOf(line, 8),
      blank: !inStringAtStart && trimmed.length === 0,
      commentOnly: !inStringAtStart && parenAtStart === 0 && trimmed.startsWith("#"),
      inStringAtStart,
      parenAtStart,
    });

    let lineCode = "";
    let column = 0;
    while (column < line.length) {
      if (activeString) {
        const step = consumeString(line, column, lineIndex, activeString, folds);
        if (step.closed) activeString = undefined;
        column = step.next;
        continue;
      }

      if (line[column] === "#") break;

      const quote = line[column];
      if ((quote === "'" || quote === '"') && stringPrefix(line, column).ok) {
        const prefix = stringPrefix(line, column);
        const triple = line.startsWith(quote.repeat(3), column);
        activeString = { quote, triple, raw: prefix.raw, startLine: lineIndex };
        column += triple ? 3 : 1;
        continue;
      }

      const character = line[column];
      if (statementStart === undefined && parens.length === 0) {
        statementStart = lineIndex;
        statementCode = "";
      }
      if (parens.length === 0 || statementStart !== undefined) {
        lineCode += character;
        statementCode += character;
      }

      if (character === "(" || character === "[" || character === "{") {
        parens.push({ char: character, line: lineIndex });
        column += 1;
        continue;
      }

      const expected = CLOSER_FOR[character];
      if (expected) {
        const top = parens[parens.length - 1];
        if (top && top.char === expected) {
          parens.pop();
          if (lineIndex > top.line) {
            folds.push({ start: top.line, end: lineIndex, opener: top.char });
          }
        }
        column += 1;
        continue;
      }

      column += 1;
    }

    const continued = lineCode.trimEnd().endsWith("\\");
    const logical = (continued ? lineCode.trimEnd().slice(0, -1) : lineCode).trim();
    if (!activeString && parens.length === 0 && !continued && statementStart !== undefined) {
      if (logical.endsWith(":")) {
        headers.push({
          start: statementStart,
          headerLine: lineIndex,
          indent: indentationOf(lines[statementStart], 8),
        });
      }
      if (/^(import|from)\b/.test(statementCode.trim())) {
        importSpans.push({ start: statementStart, end: lineIndex });
      }
      statementStart = undefined;
      statementCode = "";
    } else if (statementStart !== undefined && lineCode.length > 0) {
      statementCode += "\n";
    }
  }

  for (const header of headers) {
    const end = blockEnd(header, metas, lines.length);
    if (end > header.start) folds.push({ start: header.start, end });
  }

  folds.push(...mergeImportSpans(importSpans));
  folds.push(...foldLineComments(lines, "#"));
  folds.push(...foldRegions(lines));
  return folds;
}

function blockEnd(
  header: { headerLine: number; indent: number },
  metas: readonly LineMeta[],
  lineCount: number
): number {
  let end = header.headerLine;
  for (let lineIndex = header.headerLine + 1; lineIndex < lineCount; lineIndex += 1) {
    const meta = metas[lineIndex];
    if (meta.inStringAtStart || meta.parenAtStart > 0) {
      end = lineIndex;
      continue;
    }
    if (meta.blank || meta.commentOnly) continue;
    if (meta.indent > header.indent) {
      end = lineIndex;
      continue;
    }
    break;
  }
  return end;
}

function mergeImportSpans(spans: readonly { start: number; end: number }[]): LineFold[] {
  const merged: LineFold[] = [];
  for (const span of spans) {
    const previous = merged[merged.length - 1];
    if (previous && span.start <= previous.end + 1) {
      previous.end = Math.max(previous.end, span.end);
      continue;
    }
    merged.push({ start: span.start, end: span.end, kind: "imports" });
  }
  return merged.filter((fold) => fold.end > fold.start);
}

function consumeString(
  line: string,
  column: number,
  lineIndex: number,
  active: PyString,
  folds: LineFold[]
): { next: number; closed: boolean } {
  const character = line[column];
  if (character === "\\") {
    const next = line[column + 1];
    if (next === undefined) return { next: column + 1, closed: false };
    if (!active.raw || next === active.quote) return { next: column + 2, closed: false };
    return { next: column + 1, closed: false };
  }

  if (character !== active.quote) return { next: column + 1, closed: false };

  if (active.triple) {
    if (!line.startsWith(active.quote.repeat(3), column)) return { next: column + 1, closed: false };
    if (lineIndex > active.startLine) {
      folds.push({ start: active.startLine, end: lineIndex });
    }
    return { next: column + 3, closed: true };
  }

  return { next: column + 1, closed: true };
}

function stringPrefix(line: string, quoteIndex: number): { ok: boolean; raw: boolean } {
  let index = quoteIndex - 1;
  let raw = false;
  let count = 0;
  while (index >= 0 && count < 4 && /[rRuUbBfF]/.test(line[index])) {
    if (line[index].toLowerCase() === "r") raw = true;
    count += 1;
    index -= 1;
  }
  if (count > 2) return { ok: false, raw: false };
  const before = index >= 0 ? line[index] : "";
  if (before && /[A-Za-z0-9_]/.test(before)) return { ok: false, raw: false };
  return { ok: true, raw };
}
