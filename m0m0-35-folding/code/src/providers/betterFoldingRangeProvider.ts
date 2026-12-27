import { Disposable, EventEmitter, FoldingRangeProvider, TextDocument, Uri } from "vscode";
import * as config from "../configuration";
import { BetterFoldingRange } from "../types";
import ExtendedMap from "../utils/classes/extendedMap";

export default abstract class BetterFoldingRangeProvider implements FoldingRangeProvider, Disposable {
  // Promisified because provideFoldingRanges can be called while calculateFoldingRanges is still running.
  private readonly documentToFoldingRanges = new ExtendedMap<Uri, Promise<BetterFoldingRange[]>>(async () => []);
  private readonly onDidChangeEmitter = new EventEmitter<void>();
  // Current VS Code only refreshes when this event is present. `onDidChange` is ignored.
  readonly onDidChangeFoldingRanges = this.onDidChangeEmitter.event;

  async provideFoldingRanges(document: TextDocument): Promise<BetterFoldingRange[] | undefined> {
    if (config.excludedLanguages().includes(document.languageId)) return undefined;
    if (!this.documentToFoldingRanges.has(document.uri)) {
      this.documentToFoldingRanges.set(document.uri, this.calculateFoldingRanges(document));
    }
    const ranges = await this.documentToFoldingRanges.get(document.uri);
    return ranges.length > 0 ? ranges : undefined;
  }

  updateRanges(document: TextDocument): void {
    this.documentToFoldingRanges.set(document.uri, this.calculateFoldingRanges(document));
    this.onDidChangeEmitter.fire();
  }

  protected abstract calculateFoldingRanges(document: TextDocument): Promise<BetterFoldingRange[]>;

  restart(): void {
    this.documentToFoldingRanges.clear();
    this.onDidChangeEmitter.fire();
  }

  dispose(): void {
    this.onDidChangeEmitter.dispose();
  }
}
