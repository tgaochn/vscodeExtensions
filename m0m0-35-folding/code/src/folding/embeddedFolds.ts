import {
  CSS_BRACKET_OPTIONS,
  JSON_BRACKET_OPTIONS,
  JS_BRACKET_OPTIONS,
  SCSS_BRACKET_OPTIONS,
  foldBrackets,
} from "./bracketFold";
import { cLikeExtraFolds } from "./cLikeFold";
import { collectFencedCodeBlocks } from "./fencedBlocks";
import { htmlFolds } from "./htmlFold";
import { jsxElementFolds } from "./jsxFold";
import { LineFold, dedupeFolds } from "./lineFold";
import { markdownHeadingFolds } from "./markdownHeadingFold";
import { markerFolds } from "./markerFold";
import { pythonFolds } from "./pythonFold";
import { shellFolds } from "./shellFold";
import { sqlFolds } from "./sqlFold";
import { yamlFolds } from "./yamlFold";

export const DEFAULT_MARKDOWN_CODE_LANGUAGES = [
  "json",
  "jsonc",
  "javascript",
  "javascriptreact",
  "js",
  "jsx",
  "typescript",
  "typescriptreact",
  "ts",
  "tsx",
  "mjs",
  "cjs",
  "css",
  "scss",
  "less",
  "yaml",
  "yml",
  "html",
  "xml",
  "xhtml",
  "svg",
  "vue",
  "svelte",
  "python",
  "py",
  "python3",
  "py3",
  "md",
  "markdown",
  "sql",
  "bash",
  "sh",
  "shell",
  "shellscript",
  "zsh",
  "ksh",
  "c",
  "cpp",
  "csharp",
  "java",
  "kotlin",
  "dart",
  "swift",
  "go",
  "php",
  "rust",
  "ruby",
  "perl",
  "lua",
  "nim",
  "sass",
  "stylus",
  "odin",
  "zig",
  "d",
  "v",
  "scala",
  "groovy",
  "fsharp",
] as const;

const C_LIKE_SOURCE = new Set([
  "javascript",
  "javascriptreact",
  "typescript",
  "typescriptreact",
  "c",
  "cpp",
  "csharp",
  "java",
  "go",
  "rust",
  "php",
  "swift",
  "kotlin",
  "scala",
  "objective-c",
  "objective-cpp",
]);

const JSX_LANGUAGES = new Set(["jsx", "tsx", "javascriptreact", "typescriptreact"]);

const SHELL_LANGUAGES = new Set(["bash", "sh", "shell", "shellscript", "zsh", "ksh"]);

export function collectMarkdownFolds(lines: readonly string[], enabledLanguages: ReadonlySet<string>): LineFold[] {
  const folds: LineFold[] = [];
  for (const block of collectFencedCodeBlocks(lines)) {
    if (!block.languageId || !enabledLanguages.has(block.languageId)) continue;
    folds.push(...foldsForLanguage(block.languageId, block.lines, block.contentStartLine));
  }
  return dedupeFolds(folds);
}

export function collectDocumentMarkdownFolds(lines: readonly string[], enabledLanguages: ReadonlySet<string>): LineFold[] {
  return dedupeFolds([...markdownHeadingFolds(lines, 0), ...collectMarkdownFolds(lines, enabledLanguages)]);
}

export function collectSourceFolds(languageId: string, lines: readonly string[]): LineFold[] {
  const language = languageId.toLowerCase();
  return withMarkers(language, lines, 0, sourceSyntaxFolds(language, lines));
}

function sourceSyntaxFolds(language: string, lines: readonly string[]): LineFold[] {
  if (language === "python") return pythonFolds(lines, 0);
  if (language === "yaml" || language === "yml") return yamlFolds(lines, 0);
  if (language === "sql") return sqlFolds(lines, 0);
  if (SHELL_LANGUAGES.has(language)) return shellFolds(lines, 0);
  if (C_LIKE_SOURCE.has(language)) return cLikeExtraFolds(lines, 0);
  return [];
}

export function foldsForLanguage(languageId: string, lines: readonly string[], baseLine: number): LineFold[] {
  return withMarkers(languageId, lines, baseLine, syntaxFoldsForLanguage(languageId, lines, baseLine));
}

function withMarkers(languageId: string, lines: readonly string[], baseLine: number, folds: readonly LineFold[]): LineFold[] {
  return dedupeFolds([...folds, ...markerFolds(lines, languageId, baseLine)]);
}

function syntaxFoldsForLanguage(languageId: string, lines: readonly string[], baseLine: number): LineFold[] {
  switch (languageId) {
    case "json":
    case "jsonc":
      return foldBrackets(lines, baseLine, JSON_BRACKET_OPTIONS);
    case "javascript":
    case "javascriptreact":
    case "js":
    case "jsx":
    case "typescript":
    case "typescriptreact":
    case "ts":
    case "tsx":
    case "mjs":
    case "cjs":
      return dedupeFolds([
        ...foldBrackets(lines, baseLine, JS_BRACKET_OPTIONS),
        ...cLikeExtraFolds(lines, baseLine),
        ...(JSX_LANGUAGES.has(languageId) ? jsxElementFolds(lines, baseLine) : []),
      ]);
    case "css":
      return foldBrackets(lines, baseLine, CSS_BRACKET_OPTIONS);
    case "scss":
    case "less":
      return foldBrackets(lines, baseLine, SCSS_BRACKET_OPTIONS);
    case "yaml":
    case "yml":
      return yamlFolds(lines, baseLine);
    case "html":
    case "xml":
    case "xhtml":
    case "svg":
    case "vue":
    case "svelte":
      return htmlFolds(lines, baseLine, languageId);
    case "python":
    case "py":
    case "python3":
    case "py3":
      return pythonFolds(lines, baseLine);
    case "md":
    case "markdown":
      return markdownHeadingFolds(lines, baseLine);
    case "sql":
      return sqlFolds(lines, baseLine);
    case "bash":
    case "sh":
    case "shell":
    case "shellscript":
    case "zsh":
    case "ksh":
      return shellFolds(lines, baseLine);
    default:
      return [];
  }
}
