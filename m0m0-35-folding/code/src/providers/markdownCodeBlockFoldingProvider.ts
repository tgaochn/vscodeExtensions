import { TextDocument, workspace } from "vscode";
import { CONFIG_ID } from "../constants";
import { DEFAULT_MARKDOWN_CODE_LANGUAGES, collectDocumentMarkdownFolds } from "../folding/embeddedFolds";
import { readDocumentLines, toBetterRanges } from "../folding/rangeMapping";
import { BetterFoldingRange } from "../types";
import BetterFoldingRangeProvider from "./betterFoldingRangeProvider";

export const MARKDOWN_CODE_LANGUAGES_KEY = "markdownCodeBlockLanguages";

export default class MarkdownCodeBlockFoldingProvider extends BetterFoldingRangeProvider {
  protected async calculateFoldingRanges(document: TextDocument): Promise<BetterFoldingRange[]> {
    const lines = readDocumentLines(document.lineCount, (line) => document.lineAt(line).text);
    return toBetterRanges(collectDocumentMarkdownFolds(lines, enabledMarkdownLanguages()));
  }
}

export function enabledMarkdownLanguages(): ReadonlySet<string> {
  const configured = workspace.getConfiguration(CONFIG_ID).get<string[]>(MARKDOWN_CODE_LANGUAGES_KEY, [
    ...DEFAULT_MARKDOWN_CODE_LANGUAGES,
  ]);
  return new Set(configured.map((languageId) => languageId.trim().toLowerCase()).filter(Boolean));
}
