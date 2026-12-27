import { Range, TextDocument, TextEditor, Uri, window } from "vscode";
import { BetterFoldingRange, DecorationsRecord, ProvidersList } from "../types";
import ExtendedMap from "../utils/classes/extendedMap";
import { foldingRangeToRange, groupArrayToMap, rangeToInlineRange } from "../utils/functions/utils";
import * as config from "../configuration";
import FoldedLinesManager from "../utils/classes/foldedLinesManager";
import { DEFAULT_COLLAPSED_TEXT } from "../constants";
import { foldedLineCountText } from "../folding/rangeMapping";
import BetterFoldingDecorator from "./betterFoldingDecorator";
import BetterFoldingRangeProvider from "../providers/betterFoldingRangeProvider";

export default class FoldingDecorator extends BetterFoldingDecorator {
  providers: Record<string, BetterFoldingRangeProvider[]> = {};
  decorations: ExtendedMap<Uri, DecorationsRecord> = new ExtendedMap(() => ({}));

  constructor(providers: ProvidersList) {
    super();
    for (const [selector, provider] of providers) {
      this.registerFoldingRangeProvider(selector, provider);
    }
  }

  public registerFoldingRangeProvider(selector: string, provider: BetterFoldingRangeProvider) {
    if (!this.providers[selector]) {
      this.providers[selector] = [];
    }

    this.providers[selector].push(provider);
  }

  protected async updateEditorDecorations(editor: TextEditor) {
    const providerRanges = await this.getRanges(editor.document);
    const foldingRanges = [...providerRanges, ...this.lineCountsForOtherFolds(editor, providerRanges)];

    const newDecorations = this.addToDecorations(foldingRanges, this.getDecorations(editor));
    this.applyDecorations(editor, foldingRanges, newDecorations);
  }

  private clearDecorations() {
    for (const decorations of this.decorations.values()) {
      for (const decoration of Object.values(decorations)) {
        decoration.dispose();
      }
    }
  }

  private async getRanges(document: TextDocument): Promise<BetterFoldingRange[]> {
    const excludedLanguages = config.excludedLanguages();
    if (excludedLanguages.includes(document.languageId)) return [];

    const ranges: BetterFoldingRange[] = [];
    const seenStarts = new Set<number>();

    const languageProviders = this.providers[document.languageId] ?? [];
    const universalProviders = this.providers["*"] ?? [];
    const allProviders = [...languageProviders, ...universalProviders];

    for (const provider of allProviders) {
      const providerRanges = (await provider.provideFoldingRanges(document)) ?? [];
      for (const range of providerRanges) {
        if (seenStarts.has(range.start)) continue;
        seenStarts.add(range.start);
        ranges.push(range);
      }
    }

    return ranges;
  }

  // Folds VS Code already owns, such as a heading outside a fence, are not in our
  // providers. A gap between two visible ranges is one of those collapsed regions.
  private lineCountsForOtherFolds(
    editor: TextEditor,
    providerRanges: readonly BetterFoldingRange[]
  ): BetterFoldingRange[] {
    if (!config.showFoldedBodyLinesCount()) return [];

    const coveredStarts = new Set(providerRanges.map((range) => range.start));
    const ranges = editor.visibleRanges;
    const extras: BetterFoldingRange[] = [];

    for (let index = 0; index < ranges.length - 1; index += 1) {
      const start = ranges[index].end.line;
      const hidden = ranges[index + 1].start.line - start - 1;
      if (hidden <= 0 || coveredStarts.has(start)) continue;
      extras.push({
        start,
        end: start + hidden,
        collapsedText: foldedLineCountText(hidden),
      });
    }

    return extras;
  }

  private addToDecorations(foldingRanges: BetterFoldingRange[], decorations: DecorationsRecord): DecorationsRecord {
    for (const foldingRange of foldingRanges) {
      const collapsedText = foldingRange.collapsedText ?? DEFAULT_COLLAPSED_TEXT;
      if (!(collapsedText in decorations)) {
        const newDecorationOptions = this.newDecorationOptions(collapsedText);
        decorations[collapsedText] = window.createTextEditorDecorationType(newDecorationOptions);
      }
    }

    return decorations;
  }

  private applyDecorations(editor: TextEditor, foldingRanges: BetterFoldingRange[], decorations: DecorationsRecord) {
    const collapsedTextToFoldingRanges = groupArrayToMap(
      foldingRanges,
      (foldingRange) => foldingRange.collapsedText,
      DEFAULT_COLLAPSED_TEXT
    );

    for (const [collapsedText, decoration] of Object.entries(decorations)) {
      const matched = collapsedTextToFoldingRanges.get(collapsedText) ?? [];
      const ranges: Range[] = matched.map(foldingRangeToRange(editor.document));

      const foldedRanges: Range[] = [];
      for (const range of ranges) {
        if (FoldedLinesManager.isFolded(range, editor)) foldedRanges.push(range);
      }

      const inlineFoldedRanges = foldedRanges.map(rangeToInlineRange(editor.document));

      editor.setDecorations(decoration, inlineFoldedRanges);
    }
  }

  private getDecorations(editor: TextEditor): DecorationsRecord {
    return this.decorations.get(editor.document.uri);
  }

  public dispose() {
    this.clearDecorations();
  }
}
