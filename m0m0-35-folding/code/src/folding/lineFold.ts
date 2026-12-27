export type LineFoldKind = "comment" | "imports" | "region";

export interface LineFold {
  start: number;
  end: number;
  kind?: LineFoldKind;
  /** Opening delimiter when this fold comes from a bracket pair. */
  opener?: string;
}

export function dedupeFolds(folds: readonly LineFold[]): LineFold[] {
  const sorted = [...folds]
    .filter((fold) => fold.end > fold.start)
    .sort((left, right) => left.start - right.start || right.end - left.end);

  const kept: LineFold[] = [];
  for (const fold of sorted) {
    const previous = kept[kept.length - 1];
    if (previous && previous.start === fold.start) continue;
    kept.push(fold);
  }
  return kept;
}

export function offsetFolds(folds: readonly LineFold[], baseLine: number): LineFold[] {
  if (baseLine === 0) return [...folds];
  return folds.map((fold) => ({
    ...fold,
    start: fold.start + baseLine,
    end: fold.end + baseLine,
  }));
}

export function indentationOf(line: string, tabSize: number): number {
  let indent = 0;
  for (const character of line) {
    if (character === " ") {
      indent += 1;
      continue;
    }
    if (character === "\t") {
      indent += tabSize;
      continue;
    }
    break;
  }
  return indent;
}
