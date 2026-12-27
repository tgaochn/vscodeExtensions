import { LineFold, indentationOf } from "./lineFold";

interface IndentedLine {
  readonly indent: number;
  readonly line: number;
}

export function indentFolds(lines: readonly string[], isIgnorable: (line: string) => boolean): LineFold[] {
  const ranges: LineFold[] = [];
  const active: IndentedLine[] = [];
  let previous: IndentedLine | undefined;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    if (isIgnorable(lines[lineIndex])) continue;
    const current: IndentedLine = { indent: indentationOf(lines[lineIndex], 4), line: lineIndex };

    while (active.length > 0 && current.indent <= active[active.length - 1].indent) {
      const region = active.pop();
      if (region && previous) pushRange(ranges, region.line, previous.line);
    }

    if (previous && current.indent > previous.indent) {
      active.push({ indent: previous.indent, line: previous.line });
    }
    previous = current;
  }

  while (active.length > 0 && previous) {
    const region = active.pop();
    if (region) pushRange(ranges, region.line, previous.line);
  }

  return ranges;
}

function pushRange(ranges: LineFold[], start: number, end: number): void {
  if (end > start) ranges.push({ start, end });
}
