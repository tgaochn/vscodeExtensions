import { FoldingRangeKind } from "vscode";
import * as config from "../configuration";
import { BetterFoldingRange } from "../types";
import { LineFold } from "./lineFold";

export function readDocumentLines(lineCount: number, lineAt: (line: number) => string): string[] {
  const lines: string[] = [];
  for (let lineIndex = 0; lineIndex < lineCount; lineIndex += 1) {
    lines.push(lineAt(lineIndex));
  }
  return lines;
}

export function foldedLineCountText(hiddenLineCount: number): string {
  const hidden = Math.max(hiddenLineCount, 0);
  return ` ⋯ ${hidden} ${hidden === 1 ? "line" : "lines"} ⋯ `;
}

export function toBetterRanges(folds: readonly LineFold[]): BetterFoldingRange[] {
  const showCount = config.showFoldedBodyLinesCount();
  return folds.map((fold) => {
    const hidden = Math.max(fold.end - fold.start, 0);
    return {
      start: fold.start,
      end: fold.end,
      kind: mapKind(fold.kind),
      collapsedText: showCount ? foldedLineCountText(hidden) : "…",
    };
  });
}

function mapKind(kind: LineFold["kind"]): FoldingRangeKind | undefined {
  if (kind === "comment") return FoldingRangeKind.Comment;
  if (kind === "imports") return FoldingRangeKind.Imports;
  if (kind === "region") return FoldingRangeKind.Region;
  return undefined;
}
