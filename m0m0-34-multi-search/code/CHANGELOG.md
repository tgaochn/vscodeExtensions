# Changelog

This file lists the versions of **this extension** only. The upstream extensions it is based on keep their own history:

- [search multiple texts](https://gitlab.com/mayonnaize_group/vscode_extensions/vscode-multi-search) (`mayonnaize.multiple-search`) v0.4.0
- [Search](https://github.com/usernamehw/vscode-search) (`usernamehw.search`) v0.0.1

## [0.1.2] - 2026-12-26

### Changed

- Added a marketplace icon: **m0m0** over **34**, on the same coral rounded square as the other m0m0 extensions. The activity-bar icons are unchanged.

## [0.1.1] - 2026-12-26

The version is `0.1.1`, so an already installed copy can be updated. View names stay Multiple Highlighted Words and Multiple Keyword Line Match.

## [0.1.0] - 2026-12-26

First release. A new extension that combines the multiple in-editor highlights of `mayonnaize.multiple-search` v0.4.0 with the "a line that contains all of these words" search of `usernamehw.search` v0.0.1. The behaviour was reimplemented; their compiled extensions are not included.

### Added

- Activity bar view **Multiple Highlighted Words**. Type a term to highlight it, then save it. Each saved term has its own colour, case, whole-word and regex switches, match count, and previous / next. Clear removes every saved highlight. The seven saved colours are the same cycle as upstream multiple-search. The built-in Search container cannot be targeted from an extension, so this view has its own activity-bar icon. The container title and the view name are the same, so the header is not repeated.
- **EACH / ONE** on that side bar. **EACH** is the default: spaces split the input into separate highlights, so `工作杂事 prompt` is 「工作杂事」 in one colour and `prompt` in another. **ONE** keeps the whole input, spaces included, as a single keyword, which is what upstream did for every search.
- Activity bar view **Multiple Keyword Line Match**. Words separated by spaces. A line matches, the line is listed, and only the keywords are highlighted. Click a row, or use previous / next, to open that line. The container title and the view name are the same, so the header is not repeated.
- **ALL / ANY** and **ORD / OFF** on the line match. **ALL** + **OFF** is the upstream line search: every word, any order. **ANY** matches a line that contains at least one keyword. **ORD** requires the keywords from left to right in the typed order, and does nothing while **ANY** is selected.
- **WS / FILE** on both side bars. **WS** is the default and searches the workspace, skipping `node_modules`, `.git`, and binary files, with a limit of 2,500 files, 512 KB per file, 32 MB of text, and 5,000 matches. **FILE** searches the active editor only. Upstream multiple-search was file-only. Upstream `search.lineHasAllWords` was workspace-only, through Find in Files.
- Case and whole word on the line match. Both default to off. Upstream had neither.
- `Multiple Highlighted Words: Focus Search` on `Ctrl+Alt+F` (`Cmd+Alt+F` on macOS).
- `Multiple Keyword Line Match: Focus Search` on `Ctrl+Alt+Shift+F` (`Cmd+Alt+Shift+F` on macOS).

### Changed (relative to mayonnaize.multiple-search 0.4.0)

- The side bar title is **Multiple Highlighted Words**, not "Multiple Search".
- The unsaved input has no match count and no previous / next. Those controls stay on each saved keyword. Upstream put them on the input row.
- Case, whole word, and regex use a filled background when they are on. **EACH / ONE**, **WS / FILE**, **ALL / ANY**, and **ORD / OFF** do not: the label is the state, and none of them is an on/off switch.
- The unsaved highlight is a translucent orange, and the match being stepped to is a translucent blue, so both stay visible on a dark editor. Upstream used a solid dark brown and a solid dark blue. Saved colours are unchanged.
- Highlights are applied to every visible editor of the file, not only the active one.
- Command ids, view ids, and the activity-bar container are new, so this extension can be installed beside the original. `Ctrl+Alt+F` is the same binding the original uses.

### Changed (relative to usernamehw.search 0.0.1)

- The line search is a side bar that lists matching lines and highlights only the keywords. Upstream ran Find in Files with a `^`…`$` lookahead regular expression, which highlights the whole line.
- **ANY** and **ORD** are new. Upstream only matched every word, in any order.
- `search.fileHasAllWords` was not brought over. There is no "find a file that contains all of these words" command.

### Changed (metadata)

- The extension id is `m0m0.m0m0-34-multi-search` (`name` / `displayName` = `m0m0-34-multi-search`, `publisher` = `m0m0`). The version is `0.1.1`.
- `homepage`, `repository`, and `bugs` point at this repository.
- License is MIT, the same license as both originals.
