import { commands, ExtensionContext, languages, window, workspace } from "vscode";
import { BracketRangesProvider } from "./providers/bracketRangesProvider";
import { CLEAR_ZEN_FOLDS_COMMAND, CONFIG_ID, CREATE_ZEN_FOLDS_COMMAND } from "./constants";
import FoldingDecorator from "./decorators/foldingDecorator";
import * as config from "./configuration";
import RegionRangesProvider from "./providers/regionRangesProvider";
import JsxRangesProvider from "./providers/jsxRangesProvider";
import FoldedLinesManager from "./utils/classes/foldedLinesManager";
import ZenFoldingDecorator from "./decorators/zenFoldingDecorator";
import { ProvidersList } from "./types";
import StructuralFoldingProvider from "./providers/structuralFoldingProvider";
import MarkdownCodeBlockFoldingProvider from "./providers/markdownCodeBlockFoldingProvider";

const bracketRangesProvider = new BracketRangesProvider();
const structuralProvider = new StructuralFoldingProvider();
const markdownProvider = new MarkdownCodeBlockFoldingProvider();
const regionProvider = new RegionRangesProvider();
const jsxProvider = new JsxRangesProvider();

// Structural ranges are registered first so a full block wins over a bracket
// that starts on the same line. Decorations prefer the richer bracket text.
const foldingProviders: ProvidersList = [
  ["*", structuralProvider],
  ["markdown", markdownProvider],
  ["*", bracketRangesProvider],
  ["*", regionProvider],
  ["javascriptreact", jsxProvider],
  ["typescriptreact", jsxProvider],
];

const decorationProviders: ProvidersList = [
  ["javascriptreact", jsxProvider],
  ["typescriptreact", jsxProvider],
  ["*", bracketRangesProvider],
  ["*", regionProvider],
  ["*", structuralProvider],
  ["markdown", markdownProvider],
];

let foldingDecorator = new FoldingDecorator(decorationProviders);
let zenFoldingDecorator = new ZenFoldingDecorator();

const registeredLanguages = new Set<string>();

const STARTUP_LANGUAGES = [
  "markdown",
  "python",
  "javascript",
  "javascriptreact",
  "typescript",
  "typescriptreact",
  "json",
  "jsonc",
  "yaml",
  "css",
  "scss",
  "less",
  "html",
  "xml",
  "vue",
  "svelte",
  "java",
  "c",
  "cpp",
  "csharp",
  "go",
  "rust",
  "php",
  "sql",
  "shellscript",
  "ruby",
  "perl",
  "lua",
  "nim",
];

export function activate(context: ExtensionContext) {
  context.subscriptions.push(
    structuralProvider,
    markdownProvider,
    regionProvider,
    jsxProvider,
    bracketRangesProvider,

    workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(CONFIG_ID)) {
        restart();
        updateAllDocuments();
      }
    }),

    window.onDidChangeVisibleTextEditors(() => {
      for (const editor of window.visibleTextEditors) registerLanguage(context, editor.document.languageId);
      updateAllDocuments();
    }),

    workspace.onDidChangeTextDocument((event) => {
      zenFoldingDecorator.onChange(event);
      foldingProviders.forEach(([, provider]) => provider.updateRanges(event.document));
    }),

    window.onDidChangeTextEditorVisibleRanges((event) => {
      FoldedLinesManager.updateFoldedLines(event.textEditor);
      zenFoldingDecorator.triggerUpdateDecorations(event.textEditor);
      foldingDecorator.triggerUpdateDecorations(event.textEditor);
    }),

    commands.registerCommand(CREATE_ZEN_FOLDS_COMMAND, () => zenFoldingDecorator.createZenFoldsAroundSelection()),
    commands.registerCommand(CLEAR_ZEN_FOLDS_COMMAND, () => zenFoldingDecorator.clearZenFolds())
  );

  for (const languageId of STARTUP_LANGUAGES) registerLanguage(context, languageId);
  for (const editor of window.visibleTextEditors) registerLanguage(context, editor.document.languageId);
  updateAllDocuments();
}

function registerLanguage(context: ExtensionContext, languageId: string) {
  if (registeredLanguages.has(languageId) || config.excludedLanguages().includes(languageId)) return;
  registeredLanguages.add(languageId);

  for (const [selector, provider] of foldingProviders) {
    if (selector === languageId || selector === "*") {
      context.subscriptions.push(languages.registerFoldingRangeProvider({ language: languageId }, provider));
    }
  }
}

function updateAllDocuments() {
  bracketRangesProvider.updateAllDocuments();
  for (const editor of window.visibleTextEditors) {
    foldingProviders.forEach(([, provider]) => provider.updateRanges(editor.document));
  }
  // VS Code does not publish the right visible ranges immediately after a document opens.
  setTimeout(() => {
    for (const editor of window.visibleTextEditors) {
      foldingProviders.forEach(([, provider]) => provider.updateRanges(editor.document));
    }
    FoldedLinesManager.updateAllFoldedLines();
    zenFoldingDecorator.triggerUpdateDecorations();
    foldingDecorator.triggerUpdateDecorations();
  }, 500);
}

function restart() {
  foldingProviders.forEach(([, provider]) => provider.restart());
  foldingDecorator.dispose();
  foldingDecorator = new FoldingDecorator(decorationProviders);
}

export function deactivate() {
  foldingDecorator.dispose();
  zenFoldingDecorator.dispose();
}
