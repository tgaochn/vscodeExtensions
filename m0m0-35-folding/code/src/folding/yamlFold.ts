import { LineFold, dedupeFolds, indentationOf, offsetFolds } from "./lineFold";

interface IndentedLine {
  readonly indent: number;
  readonly line: number;
}

export function yamlFolds(lines: readonly string[], baseLine = 0): LineFold[] {
  const ranges: LineFold[] = [];
  const active: IndentedLine[] = [];
  let previous: IndentedLine | undefined;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) continue;

    const current: IndentedLine = { indent: indentationOf(line, 2), line: lineIndex };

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

  return offsetFolds(dedupeFolds(ranges), baseLine);
}

function pushRange(ranges: LineFold[], start: number, end: number): void {
  if (end > start) ranges.push({ start, end });
}
