# Changelog

This file lists **this extension** only. Upstream release history stays with Better Folding, Markdown Code Block Fold Support, and Code Block Folder.

## [0.1.0] - 2026-12-26

First release. The bracket engine is [Better Folding](https://github.com/mtbaqer/vscode-better-folding) by Mohammad Baqer, taken from the m0m0-31-folding fork and the TypeScript of [Better Folding Plus](https://github.com/AtroxEGO/vscode-better-folding) 0.6.1. Those features are not in VS Code (collapsed text, line counts, and closing brackets are still open upstream), so the engine was kept and not replaced by a second copy of Better Folding Plus.

### Added

- Inner folding for Markdown fences. The language list from [Markdown Code Block Fold Support](https://github.com/NWYLZW/vscode-md-codeblock-fold-support) 0.0.4 is included: JSON, JavaScript, TypeScript, JSX, TSX, CSS, SCSS, Less, YAML, HTML, XML, SVG, Vue, and Svelte.
- Python fences (`python`, `py`, `python3`, `py3`): class, function, and nested blocks, multi-line signatures, docstrings, and import groups. The same folds apply to `.py` files.
- Markdown fences (`md`, `markdown`): ATX headings inside the fence. Headings in the surrounding file stay with VS Code.
- SQL fences and `.sql` files: indentation, `CASE` / `END`, `BEGIN` / `END`, `IF` / `END IF`, `LOOP` / `END LOOP`, and parentheses.
- Shell fences (`bash`, `sh`, `shell`, `shellscript`, `zsh`, `ksh`) and shell scripts: `if` / `fi`, `case` / `esac`, `do` / `done`, braces, subshells, and indentation. Heredocs are not scanned.
- Comment-marker regions from [Code Block Folder](https://github.com/se-dev-pion/code-block-folder) 0.4.3, for every language that extension supports: `// [title]` … `// [/]`, `# [title]` … `# [/]`, and `-- [title]` … `-- [/]`, including the `+N` and `:line` forms. The insert command, reader mode, decorations, snippets, and updater from that project were not copied.
- Extra source levels: `case` / `default`, Allman-style `if` / `else` / `catch` / `finally`, import groups, and runs of line comments.
- A line count on folds this extension does not own. A Markdown heading outside a fence used to stay as VS Code's `…` because that range is not ours. Those headings are now emitted too, and any other collapsed region visible on screen gets `⋯ N lines ⋯`.
- Zen Fold commands: create folds around the selection, and clear them.

### Fixed

- Folding providers now fire `onDidChangeFoldingRanges`. The Better Folding engine fired `onDidChange`, which current VS Code does not listen to, so a file could open with no inner chevrons and never refresh.
- A provider with nothing to add returns `undefined` instead of `[]`, so indentation folding stays on for languages this extension does not handle.
- TextMate grammar loading no longer prevents the rest of the extension from activating.

### Changed (metadata)

- Identity is `m0m0.m0m0-35-folding` (`name` / `displayName` = `m0m0-35-folding`, `publisher` = `m0m0`), version `0.1.0`.
- Settings and commands use `m0m0-35.*`, not `betterFolding.*` or `betterFoldingPlus.*`. This is not a drop-in for Better Folding. Do not install that extension, Better Folding Plus, or m0m0-31-folding at the same time.
- `homepage`, `repository`, and `bugs` point at <https://github.com/tgaochn/vscodeExtensions>.

### Not included

- [markdown-folding](https://github.com/king-sj/markdown-folding) was not ported. Its only behaviour is ATX heading folds, which the built-in Markdown language service already provides. Heading folds inside a fenced `md` block are a different gap and are included above.
