import { TextDocument } from "vscode";
import { collectSourceFolds } from "../folding/embeddedFolds";
import { readDocumentLines, toBetterRanges } from "../folding/rangeMapping";
import { BetterFoldingRange } from "../types";
import BetterFoldingRangeProvider from "./betterFoldingRangeProvider";

export default class StructuralFoldingProvider extends BetterFoldingRangeProvider {
  protected async calculateFoldingRanges(document: TextDocument): Promise<BetterFoldingRange[]> {
    const lines = readDocumentLines(document.lineCount, (line) => document.lineAt(line).text);
    return toBetterRanges(collectSourceFolds(document.languageId, lines));
  }
}
