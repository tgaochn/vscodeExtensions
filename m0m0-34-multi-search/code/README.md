# m0m0-34-multi-search

> **This is a modified version.** `m0m0-34-multi-search` is a new extension by **m0m0**, written on **2026-12-26**, that combines the behaviour of two existing extensions:
>
> - [search multiple texts](https://gitlab.com/mayonnaize_group/vscode_extensions/vscode-multi-search) (`mayonnaize.multiple-search`) **v0.4.0** by mayonnaize
> - [Search](https://github.com/usernamehw/vscode-search) (`usernamehw.search`) **v0.0.1** by Alexander (usernamehw)
>
> It is not a drop-in replacement for either of them. The changes are listed under [Key Modifications from the Originals](#key-modifications-from-the-originals). Both originals are MIT, and this extension is distributed under **MIT** (see [License](#license)).

Two activity-bar views, for the workspace or the current file:

- **Multiple Highlighted Words** keeps several search terms highlighted at once, each in its own colour.
- **Multiple Keyword Line Match** lists every line that matches a set of keywords, and highlights only those keywords.

## Key Modifications from the Originals

### From mayonnaize.multiple-search

The first side bar is the multiple-highlight search. Upstream calls it **Multiple Search** and highlights the active editor only. Typing shows a temporary highlight; Enter, or the search button, saves that term as its own coloured row. Each saved row has its own case, whole-word and regex switches, a match count, and previous / next.

**What this extension keeps.** The same side-bar shape: an input, case / whole-word / regex, a search button, a clear button, and a list of saved highlights. The seven saved colours are the same cycle (red, orange, yellow, green, cyan, blue, purple). Previous / next still walks the matches of one saved term and selects the match in the editor. `Ctrl+Alt+F` still focuses this side bar.

**What changed.**

1. **The view is named Multiple Highlighted Words.** Upstream's activity-bar title and view name were "Multiple Search". The editor does not let an extension register a view inside the built-in Search container (`search` and `workbench.view.search` are both rejected, and the views are dumped into Explorer). This view has its own activity-bar icon. The container title and the view name are the same string, so the header is shown once.

2. **It can search the whole workspace.** A **WS / FILE** button picks the scope. **WS** is the default. Upstream only ever searched the active editor. Workspace search skips `node_modules`, `.git`, and binary files, and it stops after a safety limit (2,500 files, 512 KB per file, 32 MB of text, 5,000 matches). A note appears when the search was cut short. **FILE** is the upstream behaviour: the active editor only.

3. **EACH splits the input on spaces.** **EACH** is the default. `工作杂事 prompt` becomes two highlights, 「工作杂事」 and `prompt`, each with its own colour. **ONE** keeps the upstream behaviour: the whole input, spaces included, is a single keyword. The button text is the state. There is no extra fill behind it.

4. **The unsaved input has no match count and no previous / next.** Those controls belong to each saved keyword. The input row only composes the next highlight. Upstream put a `0 / 0` counter and arrow buttons on the input itself.

5. **Only real on/off switches use a filled background.** Case, whole word, and regex are on or off, so a fill means on. **EACH / ONE** and **WS / FILE** are a choice between two modes. The label already says which one is selected, so they are not filled. The same rule is used on the second side bar.

6. **The unsaved highlight is easier to see on a dark editor.** Upstream painted it with a solid dark brown (`rgb(98, 51, 21)`), which disappears on a dark theme. The unsaved highlight is now a translucent orange. The current match, while stepping through results, is a translucent blue instead of upstream's solid dark blue. Saved rows still use the original seven colours.

7. **Highlights follow every visible editor of that file.** Upstream applied decorations to the active editor only, so a split view of the same file could keep a stale highlight. This extension paints every visible editor of the document being searched.

### From usernamehw.search

Upstream adds two commands and no side bar. Each command asks for words separated by spaces, builds one regular expression, and runs **Find in Files**:

- `search.fileHasAllWords` — a file that contains every word
- `search.lineHasAllWords` — a line that contains every word

The line command's pattern is a chain of lookaheads from `^` to `$`, so Find in Files highlights the **entire line**. Order does not matter. There is no "any word" mode.

**What this extension keeps.** The line command's idea: type several words separated by spaces, and match a line only when those words occur on that line. The default is the same as upstream: every word must occur, in any order.

**What changed.**

1. **It is its own activity-bar view, not a Find in Files command.** The view header is **Multiple Keyword Line Match**. Results are listed there. Clicking a row, or the previous / next buttons, opens the file and selects the first keyword on that line. In workspace scope the row shows the relative path.

2. **Only the keywords are highlighted.** Not the whole line. The same words are marked in the result list.

3. **ALL / ANY.** **ALL** (the default, and the only mode upstream had) requires every keyword on the line. **ANY** accepts a line that contains at least one of them. The label is the state.

4. **ORD / OFF.** **OFF** is the default: order does not matter, as in upstream's lookaheads. **ORD** requires the keywords to appear from left to right in the order typed. **ORD** does nothing in **ANY** mode, and the button is disabled there; the label still shows **ORD** or **OFF**.

5. **Case and whole word.** Upstream had neither. Both default to off, so a keyword matches inside a longer token and inside a Chinese sentence. Whole word uses a letter/number boundary, not the ASCII `\b` used by the first side bar, so it treats accented letters as letters.

6. **WS / FILE, default WS.** Upstream always opened Find in Files, which searches the workspace. **FILE** limits the same line match to the active editor. The match count and the previous / next buttons sit on the same row as the option buttons.

7. **`search.fileHasAllWords` was not brought over.** This extension does not have a "find a file that contains all of these words" command.

### Identity

- `name` / `displayName`: `m0m0-34-multi-search`
- `publisher`: `m0m0`
- `version`: `0.1.2`. This extension's versions are not the upstream `0.4.0` or `0.0.1`.
- `homepage`, `repository`, and `bugs` point at this repository.
- View ids, command ids, and the activity-bar containers are new (`m0m0-34.highlight`, `m0m0-34.lineMatch`). They do not collide with `MultipleSearch.search` or `search.lineHasAllWords`. The built-in Search side bar is not an extension view container, so these views are not registered there.
- `Ctrl+Alt+F` is the same key upstream multiple-search uses. If that extension is still installed, the two bindings conflict. `Ctrl+Alt+Shift+F` focuses Multiple Keyword Line Match.

The implementation is new TypeScript. It follows the behaviour of the two originals; it does not ship their compiled `extension.js`.

## Features

- **Multiple Highlighted Words**: several terms highlighted at once, each in its own colour, with per-term case, whole word, and regex
- **EACH / ONE**: split the input on spaces, or keep it as one keyword
- **Multiple Keyword Line Match**: list lines that contain a set of keywords, and highlight only those keywords
- **ALL / ANY** and **ORD / OFF** for the line match
- **WS / FILE** on both side bars. **WS** is the default
- **Case** and **whole word** on both side bars. Filled background means the switch is on

## Commands

| Command | Default key | Description |
| --- | --- | --- |
| `Multiple Highlighted Words: Focus Search` | `Ctrl+Alt+F` (`Cmd+Alt+F` on macOS) | Open the highlight side bar and focus its input |
| `Multiple Keyword Line Match: Focus Search` | `Ctrl+Alt+Shift+F` (`Cmd+Alt+Shift+F` on macOS) | Open the line-match side bar and focus its input |

## Building

```bash
npm install
npm test                       # typecheck, then the unit tests
npm run package                # production compile, then the vsix
```

`npm run package` writes `m0m0-34-multi-search-0.1.2.vsix` in the parent directory. Install it from the Extensions view with **Install from VSIX...**, or publish that file to the Marketplace.

`npm run compile` writes `out/`. The tests cover keyword splitting, ordered and unordered line matches, literal versus regex highlights, and offset-to-position mapping. They do not launch VS Code.

## Attribution

Based on:

- [search multiple texts](https://gitlab.com/mayonnaize_group/vscode_extensions/vscode-multi-search) v0.4.0, published as `mayonnaize.multiple-search`, MIT
- [Search](https://github.com/usernamehw/vscode-search) v0.0.1, published as `usernamehw.search`, MIT, by Alexander (usernamehw)

This extension is **not** affiliated with, endorsed by, or supported by either original author. Report problems here, not upstream.

## License

**MIT** — see [`LICENSE.md`](https://github.com/tgaochn/vscodeExtensions/blob/master/m0m0-34-multi-search/code/LICENSE.md).

Both originals are MIT. This extension is a separate work that reimplements their behaviour, and it is distributed under MIT as well.
