# m0m0-35-folding

> **This is a modified version.** `m0m0-35-folding` is a folding extension built by **m0m0** on **2026-12-26**.
> The bracket engine comes from [Better Folding](https://github.com/mtbaqer/vscode-better-folding) by Mohammad Baqer, through the TypeScript sources of [Better Folding Plus](https://github.com/AtroxEGO/vscode-better-folding) 0.6.1.
> Fenced-code folding comes from [Markdown Code Block Fold Support](https://github.com/NWYLZW/vscode-md-codeblock-fold-support) 0.0.4 by YiJie.
> Comment-marker folding comes from [Code Block Folder](https://github.com/se-dev-pion/code-block-folder) 0.4.3 by se-dev-pion.
> The changes are listed under [Key Modifications](#key-modifications).
> This extension is **MIT**, with the third-party notices in [License](#license).

Fold source files, and fold the code inside Markdown fences, with a line count on every collapsed region.

## Key Modifications

### 1. One extension instead of several overlapping ones

**What changed.** The pieces below are one extension, `m0m0.m0m0-35-folding`. Setting and command ids use the prefix `m0m0-35`, not `betterFolding` or `betterFoldingPlus`.

**Why.** The sources are separate extensions that all register folding providers. Installing them together stacks providers and fights over the same lines. One provider list, one setting prefix, and a version that starts at `0.1.0`.

This is **not** a drop-in replacement for Better Folding. Existing `betterFolding.*` settings are not read. Do not install Better Folding, Better Folding Plus, or m0m0-31-folding next to this extension: each one adds its own folding ranges.

### 2. The Better Folding engine is kept, because VS Code still does not do those things

**What changed.** The bracket engine from m0m0-31-folding is the base. The TypeScript that was compiled into that extension is the same engine as Better Folding Plus 0.6.1, so that tree is what this repository builds. The copied behaviour is:

- the closing `}` / `]` is part of the collapsed text
- the collapsed text shows how many lines are hidden
- a multi-line parameter list is shown as `function example(firstParam, secondParam) {…}`
- an object literal shows its first property, `{ id:'123',… }`
- JSX and TSX closing tags are included
- chained ranges that start where another range ends are folded together
- `#region` can show only its description
- Zen Folds: fold everything except the selection, and clear those folds
- a language exclusion list

**Why it was kept.** These are the features Better Folding Plus advertises. As of 2026 they are still not in the VS Code release:

- custom collapsed text is [microsoft/vscode#170447](https://github.com/microsoft/vscode/pull/170447), still open
- a folded line count is [microsoft/vscode#130250](https://github.com/microsoft/vscode/issues/130250), still open
- folding the closing bracket onto the same line is [microsoft/vscode#3352](https://github.com/microsoft/vscode/issues/3352), still open; the `includeClosures` proposal [microsoft/vscode#298676](https://github.com/microsoft/vscode/pull/298676) was also still open

So Better Folding Plus was not skipped. It was not imported as a second copy either. m0m0-31-folding already is that engine.

Two defects in that engine were fixed, because they showed up as soon as the extension was used on Markdown:

- The refresh event is `onDidChangeFoldingRanges`. The original fired `onDidChange`, which current VS Code ignores, so the first query could return no ranges and never run again.
- An empty result is `undefined`, not `[]`. An empty array tells VS Code that a syntax provider handled the file, which turns off indentation folding. Returning `undefined` leaves indentation folding in place for languages this extension does not cover.
- Loading the TextMate grammars can fail without taking the rest of the extension down. Markdown fence folding does not need those grammars.

The bracket scanner is the vendored Bracket Pair Colorizer 2 code that Better Folding already ships. It was not rewritten.

### 3. Markdown fences fold on the inside

**What changed.** A fenced block in a Markdown file is one fold in VS Code. The lines inside it are not. This extension adds those inner ranges, using the scanners from Markdown Code Block Fold Support, for:

`json`, `jsonc`, `javascript`, `typescript`, `jsx`, `tsx`, `css`, `scss`, `less`, `yaml`, `yml`, `html`, `xml`, `svg`, `vue`, `svelte`

and the same aliases that extension accepts (`js`, `ts`, `mjs`, `cjs`, `javascriptreact`, `typescriptreact`, `xhtml`).

**Why.** The Markdown language service folds the fence as a whole and then stops. A JSON object or a Vue `<template>` inside the fence has no fold chevron. That is the gap Markdown Code Block Fold Support fills. The logic was ported; the Marketplace metadata, release workflows, and its test host were not.

**Added on top of that extension:**

- **Python** (`python`, `py`, `python3`, `py3`): indentation blocks, multi-line signatures, docstrings, import groups, and brackets. A class folds over its methods, a method over its body.
- **Markdown** (`md`, `markdown`): ATX headings inside the fence. `# 123` folds up to the next heading of the same or higher level. Headings in the surrounding Markdown file are not treated as code.
- **SQL**: indentation, `CASE` / `END`, `BEGIN` / `END`, `IF` / `END IF`, `LOOP` / `END LOOP`, and parentheses.
- **Shell** (`bash`, `sh`, `shell`, `shellscript`, `zsh`, `ksh`): `if` / `fi`, `case` / `esac`, `do` / `done`, `{` / `}`, subshells, and indentation. A heredoc is not scanned for keywords.

`<script>` and `<style>` inside HTML, Vue, and Svelte fences are folded with the JavaScript and CSS scanners. `{#if}` / `{:else}` / `{/if}` blocks are folded in Svelte.

### 4. Comment-marker regions, for every language Code Block Folder supports

**What changed.** A pair of comments folds the lines between them:

| Comment | Languages |
| --- | --- |
| `// [title]` … `// [\/]` | C, C++, C#, Java, Kotlin, Dart, Swift, JavaScript, TypeScript, JSX, TSX, Vue, Svelte, Go, PHP, Rust, Odin, Zig, D, V, Scala, Groovy, F#, CSS, SCSS, Sass, Less, Stylus |
| `# [title]` … `# [\/]` | Python, Ruby, shell, Perl, Nim |
| `-- [title]` … `-- [\/]` | SQL, Lua |

The space after `//`, `#`, or `--` is required. That is how Code Block Folder matches the line. `// [title]+3` folds the next 3 lines without an end marker. `// [title]:12` folds through line 12.

**Why, and what was left behind.** The folding rule is the useful part of that project. The rest is a separate product and was not copied: the insert command, reader mode, decorations, snippets, the updater, and the keybinding. Those would replace commands and UI this extension does not have.

The same markers are recognised inside a Markdown fence when the fence language is one of the languages above.

### 5. More fold levels in ordinary source files

**What changed.** On top of the bracket engine:

- **Python** files get the same block folds as Python fences, including decorators staying on their own line and a multi-line signature staying attached to the `def`.
- **YAML** files fold by indentation.
- **switch**: each `case` and `default` is its own level.
- An `if` / `else` / `catch` / `finally` whose `{` is on the next line folds from the keyword, not from the brace.
- Consecutive `import` lines fold as one group. Three or more consecutive line comments fold as one group.

**Why.** Bracket folding only sees `{` `}` `[` `]` `()`. A Python `def`, a `case` line, and a run of imports never start a bracket, so they never became a level. VS Code's own ranges are kept when they start on the same line. These ranges start on lines that did not have one.

### 6. A line count on folds this extension does not own

**What changed.** Collapsed text from this extension already says `⋯ 6 lines ⋯`. Folds that belong to VS Code, such as a Markdown heading outside a fence, only draw `…`. Those headings are now emitted as well, and any other collapsed region that is visible on screen gets the same line count from the gap between visible lines.

**Why.** Inside a ` ```md ` block the heading is our range, so it showed a count. The heading under the fence is VS Code's range, so it did not. The count is the number of hidden lines, not the gutter line number.

### 7. What was checked and not used

**markdown-folding** by king-sj was not ported. Its README says the project was abandoned because VS Code already folds Markdown headings, and the implementation only scans `#` headings. That was checked against the Markdown language service shipped with Cursor: it already folds headings, fenced blocks as a whole, lists, tables, block quotes, HTML blocks, and `<!-- #region -->`. Copying that provider would only duplicate those ranges.

Heading folds *inside* a ` ```md ` fence are not that feature. VS Code does not fold those, so they were added here. Headings in the Markdown file itself are still VS Code's, with a line count added by this extension.

## Features

- Closing-bracket preview, line count, function parameters, object preview, JSX closing tags, chained folds, optional region descriptions, Zen Folds
- Inner folds for the fence languages listed above
- Python, SQL, shell, and Markdown headings inside fences
- `case` / `default`, Allman-style headers, import groups, comment groups
- Comment-marker regions for the Code Block Folder language list
- A line count on built-in folds as well as on this extension's folds

## Commands

| Command | Description |
| --- | --- |
| `m0m0-35: Create Zen Folds Around Selection` | Fold every line outside the selection |
| `m0m0-35: Clear Zen Folds` | Remove the folds created by the command above |

## Settings

All settings are under `m0m0-35`.

| Setting | Default | Description |
| --- | --- | --- |
| `m0m0-35.foldClosingBrackets` | `true` | Include `}` and `]` in the collapsed text |
| `m0m0-35.foldClosingTags` | `true` | Include a JSX closing tag in the collapsed text |
| `m0m0-35.showFoldedBodyLinesCount` | `true` | Show how many lines are hidden |
| `m0m0-35.showFoldedBrackets` | `true` | Show the brackets around the collapsed text |
| `m0m0-35.showFunctionParameters` | `true` | Show parameter names when they span lines |
| `m0m0-35.chainFoldingRanges` | `true` | Fold a range that starts where the current one ends |
| `m0m0-35.showOnlyRegionsDescriptions` | `false` | Hide the `#region` marker and keep the description |
| `m0m0-35.showObjectPreviews` | `true` | Show the first property of a folded object |
| `m0m0-35.excludedLanguages` | `[]` | Language ids that should keep VS Code's own folding |
| `m0m0-35.markdownCodeBlockLanguages` | see the list below | Fence languages that receive inner folds |

`m0m0-35.showFoldedBrackets` only applies when `foldClosingBrackets` is on. Parameter preview, chained folds, and object preview only apply when the brackets are shown.

## Fence languages

`json`, `jsonc`, `javascript`, `js`, `jsx`, `typescript`, `ts`, `tsx`, `mjs`, `cjs`, `javascriptreact`, `typescriptreact`, `css`, `scss`, `sass`, `less`, `stylus`, `yaml`, `yml`, `html`, `xml`, `xhtml`, `svg`, `vue`, `svelte`, `python`, `py`, `python3`, `py3`, `md`, `markdown`, `sql`, `bash`, `sh`, `shell`, `shellscript`, `zsh`, `ksh`, `c`, `cpp`, `csharp`, `java`, `kotlin`, `dart`, `swift`, `go`, `php`, `rust`, `ruby`, `perl`, `lua`, `nim`, `odin`, `zig`, `d`, `v`, `scala`, `groovy`, `fsharp`.

A language with no scanner of its own still folds `// [title]` / `# [title]` / `-- [title]` markers when that language uses that comment.

## Building

```bash
npm install
npm test                          # tsc, then the node:test suite
npm run package                   # -> ../m0m0-35-folding-0.1.0.vsix
```

`npm run compile` writes `out/`. Press F5 in this `code` folder, or run the **Run m0m0-35-folding** configuration from the repository root. The extension host is a second window. The original window does not load this extension.

Install the package from a terminal:

```bash
code --install-extension m0m0-35-folding-0.1.0.vsix
```

Use `cursor --install-extension` in Cursor. In the editor: Extensions, `…`, **Install from VSIX**.

## Attribution

- [Better Folding](https://github.com/mtbaqer/vscode-better-folding), Copyright (c) 2023 Mohammad Baqer, MIT. The bracket engine, including the vendored Bracket Pair Colorizer 2 scanner.
- [m0m0-31-folding](https://github.com/tgaochn/vscodeExtensions/tree/master/m0m0-31-folding/code), the m0m0 packaging of that engine used as the base.
- [Better Folding Plus](https://github.com/AtroxEGO/vscode-better-folding) 0.6.1, the TypeScript sources of the same engine.
- [Markdown Code Block Fold Support](https://github.com/NWYLZW/vscode-md-codeblock-fold-support) 0.0.4, Copyright (c) 2026 YiJie, MIT.
- [Code Block Folder](https://github.com/se-dev-pion/code-block-folder) 0.4.3, Apache License 2.0. The marker rule only.

This extension is **not** affiliated with, endorsed by, or supported by those authors. Report problems with this extension at <https://github.com/tgaochn/vscodeExtensions/issues>, not upstream.

## License

**MIT** for the code written for this extension. See [`LICENSE.md`](https://github.com/tgaochn/vscodeExtensions/blob/master/m0m0-35-folding/code/LICENSE.md).

The bracket engine remains under the MIT license of Mohammad Baqer, 2023. The fenced-block scanners derived from YiJie's extension remain under MIT, Copyright (c) 2026 YiJie. The comment-marker rule is derived from Code Block Folder and remains available under the Apache License 2.0; that license text is in [`NOTICE.md`](https://github.com/tgaochn/vscodeExtensions/blob/master/m0m0-35-folding/code/NOTICE.md).
