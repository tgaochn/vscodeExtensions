import { LineFold, dedupeFolds, offsetFolds } from "./lineFold";

const SLASH_COMMENT_LANGUAGES = [
  "c",
  "cpp",
  "csharp",
  "java",
  "kotlin",
  "dart",
  "swift",
  "javascript",
  "typescript",
  "js",
  "jsx",
  "ts",
  "tsx",
  "mjs",
  "cjs",
  "javascriptreact",
  "typescriptreact",
  "vue",
  "svelte",
  "go",
  "php",
  "rust",
  "odin",
  "zig",
  "d",
  "v",
  "scala",
  "groovy",
  "fsharp",
  "scss",
  "sass",
  "less",
  "stylus",
  "css",
];

const HASH_COMMENT_LANGUAGES = [
  "python",
  "py",
  "python3",
  "py3",
  "ruby",
  "shellscript",
  "bash",
  "sh",
  "shell",
  "zsh",
  "ksh",
  "perl",
  "nim",
];

const SQL_COMMENT_LANGUAGES = ["lua", "sql"];

const INLINE_MARKER = /\[.*\]([:|+])([0-9]+)/;

const commentPrefixByLanguage = new Map<string, string>();
for (const language of SLASH_COMMENT_LANGUAGES) commentPrefixByLanguage.set(language, "// ");
for (const language of HASH_COMMENT_LANGUAGES) commentPrefixByLanguage.set(language, "# ");
for (const language of SQL_COMMENT_LANGUAGES) commentPrefixByLanguage.set(language, "-- ");

export function markerFolds(lines: readonly string[], languageId: string, baseLine = 0): LineFold[] {
  const prefix = commentPrefixByLanguage.get(languageId.trim().toLowerCase());
  if (!prefix) return [];

  const startToken = `${prefix}[`;
  const endToken = `${prefix}[/]`;
  const folds: LineFold[] = [];
  const stack: number[] = [];

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const trimmed = lines[lineIndex].trim();
    if (trimmed.startsWith(startToken) && !trimmed.startsWith(endToken)) {
      stack.push(lineIndex);
      const inlineEnd = inlineMarkerEnd(trimmed, lineIndex);
      if (inlineEnd !== undefined && inlineEnd > lineIndex) {
        stack.pop();
        folds.push({ start: lineIndex, end: inlineEnd, kind: "region" });
      }
      continue;
    }

    if (stack.length === 0 || !trimmed.endsWith(endToken)) continue;
    const start = stack.pop();
    if (start !== undefined && lineIndex > start) {
      folds.push({ start, end: lineIndex, kind: "region" });
    }
  }

  return offsetFolds(dedupeFolds(folds), baseLine);
}

function inlineMarkerEnd(line: string, start: number): number | undefined {
  const matched = INLINE_MARKER.exec(line);
  if (!matched) return undefined;
  if (matched[1] === ":") return Number(matched[2]) - 1;
  if (matched[1] === "+") return start + Number(matched[2]);
  return undefined;
}
