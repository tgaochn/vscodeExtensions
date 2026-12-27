import { LineFold, dedupeFolds, offsetFolds } from "./lineFold";

const HEADING_PATTERN = /^( {0,3})(#{1,6})(?:[ \t]+|$)/;
const OPEN_FENCE_PATTERN = /^( {0,3})(`{3,}|~{3,})/;

interface Heading {
  readonly line: number;
  readonly level: number;
}

export function markdownHeadingFolds(lines: readonly string[], baseLine = 0): LineFold[] {
  const headings = collectHeadings(lines);
  const folds: LineFold[] = [];

  for (let index = 0; index < headings.length; index += 1) {
    const heading = headings[index];
    let end = lines.length - 1;
    for (let next = index + 1; next < headings.length; next += 1) {
      if (headings[next].level <= heading.level) {
        end = headings[next].line - 1;
        break;
      }
    }
    while (end > heading.line && lines[end].trim().length === 0) end -= 1;
    if (end > heading.line) folds.push({ start: heading.line, end });
  }

  return offsetFolds(dedupeFolds(folds), baseLine);
}

function collectHeadings(lines: readonly string[]): Heading[] {
  const headings: Heading[] = [];
  let fence: { readonly marker: "`" | "~"; readonly length: number } | undefined;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    if (fence) {
      if (isClosingFence(line, fence.marker, fence.length)) fence = undefined;
      continue;
    }

    const opened = OPEN_FENCE_PATTERN.exec(line);
    if (opened) {
      fence = { marker: opened[2][0] as "`" | "~", length: opened[2].length };
      continue;
    }

    const heading = HEADING_PATTERN.exec(line);
    if (heading) headings.push({ line: lineIndex, level: heading[2].length });
  }

  return headings;
}

function isClosingFence(line: string, marker: "`" | "~", length: number): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith(marker.repeat(length))) return false;
  let count = 0;
  while (trimmed[count] === marker) count += 1;
  return count >= length && trimmed.slice(count).trim().length === 0;
}
