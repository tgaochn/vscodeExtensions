import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { collectDocumentMarkdownFolds, collectMarkdownFolds, collectSourceFolds } from "../folding/embeddedFolds";
import { LineFold } from "../folding/lineFold";
import { pythonFolds } from "../folding/pythonFold";

const ENABLED = new Set([
  "json",
  "jsonc",
  "javascript",
  "typescript",
  "ts",
  "tsx",
  "css",
  "scss",
  "less",
  "yaml",
  "yml",
  "html",
  "xml",
  "svg",
  "vue",
  "svelte",
  "python",
  "py",
]);

function encoded(folds: readonly LineFold[]): string[] {
  return folds.map((fold) => `${fold.start}:${fold.end}`).sort();
}

function depth(folds: readonly LineFold[], fold: LineFold): number {
  return folds.filter((parent) => parent.start < fold.start && parent.end >= fold.end && parent !== fold).length;
}

describe("markdown fenced code folding", () => {
  it("folds nested JSON", () => {
    const folds = collectMarkdownFolds(
      [
        "# Sample",
        "",
        "```json",
        "{",
        '  "outer": {',
        '    "items": [',
        "      {",
        '        "value": 1',
        "      }",
        "    ]",
        "  },",
        '  "other": 2',
        "}",
        "```",
      ],
      ENABLED
    );
    assert.deepEqual(encoded(folds), ["3:12", "4:10", "5:9", "6:8"]);
  });

  it("folds TypeScript while ignoring braces in strings and comments", () => {
    const folds = collectMarkdownFolds(
      [
        "```ts",
        "function buildConfig() {",
        "  // { ignored }",
        '  const text = "{ ignored }";',
        "  const styles = [",
        "    {",
        '      name: "alpha",',
        "    },",
        "  ];",
        "  return {",
        "    styles,",
        "  };",
        "}",
        "```",
      ],
      ENABLED
    );
    assert.deepEqual(encoded(folds), ["1:12", "4:8", "5:7", "9:11"]);
  });

  it("folds SCSS rules and ignores braces in comments and strings", () => {
    const folds = collectMarkdownFolds(
      [
        "```scss",
        ".card {",
        "  /* { ignored } */",
        "  color: red;",
        "  .item {",
        '    content: "{ ignored }";',
        "  }",
        "}",
        "```",
      ],
      ENABLED
    );
    assert.deepEqual(encoded(folds), ["1:7", "4:6"]);
  });

  it("folds YAML by indentation", () => {
    const folds = collectMarkdownFolds(
      [
        "```yaml",
        "root:",
        "  items:",
        "    - name: alpha",
        "      enabled: true",
        "    - name: beta",
        "  theme:",
        "    colors:",
        "      primary: blue",
        "```",
      ],
      ENABLED
    );
    assert.deepEqual(encoded(folds), ["1:8", "2:5", "3:4", "6:8", "7:8"]);
  });

  it("folds Vue tags and the script block inside them", () => {
    const folds = collectMarkdownFolds(
      [
        "```vue",
        "<template>",
        "  <section>",
        "    <div>Hello</div>",
        "  </section>",
        "</template>",
        "<script>",
        '  const value = "</not-a-tag>";',
        "  if (value) {",
        "    console.log(value);",
        "  }",
        "</script>",
        "```",
      ],
      ENABLED
    );
    assert.deepEqual(encoded(folds), ["1:5", "2:4", "6:11", "8:10"]);
  });

  it("does not fold unsupported fences or braces in prose", () => {
    const folds = collectMarkdownFolds(
      [
        "This is { not code",
        "  still",
        "}",
        "",
        "```unknownlang",
        'if [ "$foo" = "bar" ]; then',
        '  echo "hello"',
        "fi",
        "```",
      ],
      ENABLED
    );
    assert.deepEqual(folds, []);
  });

  it("folds Python classes, methods, and nested blocks inside a fence", () => {
    const folds = collectMarkdownFolds(
      [
        "```python",
        "class Box:",
        "    def __init__(self, value):",
        "        if value:",
        "            self.value = value",
        "",
        "    def show(self):",
        "        for item in self.value:",
        "            print(item)",
        "```",
      ],
      ENABLED
    );
    assert.deepEqual(encoded(folds), ["1:8", "2:4", "3:4", "6:8", "7:8"]);

    const classFold = folds.find((fold) => fold.start === 1);
    const methodFold = folds.find((fold) => fold.start === 2);
    const ifFold = folds.find((fold) => fold.start === 3);
    assert.ok(classFold && methodFold && ifFold);
    assert.equal(depth(folds, classFold), 0);
    assert.equal(depth(folds, methodFold), 1);
    assert.equal(depth(folds, ifFold), 2);
  });

  it("accepts the py alias and keeps a multi-line signature with the function", () => {
    const folds = collectMarkdownFolds(
      ["```py", "def foo(", "    a,", "    b,", "):", "    return a + b", "```"],
      ENABLED
    );
    assert.deepEqual(encoded(folds), ["1:5"]);
  });

  it("folds CSS, Less, XML, and Svelte fences", () => {
    assert.deepEqual(
      encoded(collectMarkdownFolds(["```css", ".card {", "  color: red;", "}", "```"], ENABLED)),
      ["1:3"]
    );
    assert.deepEqual(
      encoded(collectMarkdownFolds(["```less", ".card {", "  .item {", "    color: red;", "  }", "}", "```"], ENABLED)),
      ["1:5", "2:4"]
    );
    assert.deepEqual(
      encoded(collectMarkdownFolds(["```xml", "<root>", "  <item>1</item>", "</root>", "```"], ENABLED)),
      ["1:3"]
    );
    assert.deepEqual(
      encoded(
        collectMarkdownFolds(
          ["```svelte", "{#if ready}", "  <div>", "    Hi", "  </div>", "{:else}", "  <span>No</span>", "{/if}", "```"],
          ENABLED
        )
      ),
      ["1:7", "2:4", "5:7"]
    );
  });

  it("folds JSX elements in tsx fences", () => {
    const folds = collectMarkdownFolds(
      [
        "```tsx",
        "export function App() {",
        "  return (",
        "    <section>",
        "      <div>Hi</div>",
        "    </section>",
        "  );",
        "}",
        "```",
      ],
      ENABLED
    );
    assert.ok(encoded(folds).includes("1:7"));
    assert.ok(encoded(folds).includes("3:5"));
  });

  it("folds headings inside md and markdown fences", () => {
    const source = ["# 123", "", "123", "", "# title2", "", "22"];
    for (const language of ["md", "markdown"]) {
      const folds = collectMarkdownFolds(["```" + language, ...source, "```"], new Set([language]));
      assert.deepEqual(encoded(folds), ["1:3", "5:7"]);
    }
  });

  it("folds nested Markdown headings and leaves outer headings to VS Code", () => {
    const folds = collectMarkdownFolds(
      ["# Outer", "", "```md", "# a", "## b", "text", "# c", "```"],
      new Set(["md"])
    );
    assert.deepEqual(encoded(folds), ["3:5", "4:5"]);
  });

  it("also folds outer Markdown headings so they can show a line count", () => {
    const folds = collectDocumentMarkdownFolds(
      ["# Outer", "body", "", "```md", "# inner", "x", "```", "", "# Next", "z"],
      new Set(["md"])
    );
    assert.deepEqual(encoded(folds), ["0:6", "4:5", "8:9"]);
  });

  it("folds SQL blocks and shell blocks inside fences", () => {
    const sql = collectMarkdownFolds(
      ["```sql", "SELECT", "    CASE", "        WHEN a THEN 1", "        ELSE 2", "    END", "FROM t", "```"],
      new Set(["sql"])
    );
    assert.ok(encoded(sql).includes("1:5"));
    assert.ok(encoded(sql).includes("2:5"));

    const shell = collectMarkdownFolds(
      ["```bash", "if true; then", "  echo hi", "fi", "", "foo() {", "  echo", "}", "```"],
      new Set(["bash"])
    );
    assert.ok(encoded(shell).includes("1:3"));
    assert.ok(encoded(shell).includes("5:7"));
  });

  it("folds comment markers from code-block-folder languages", () => {
    const javascript = collectMarkdownFolds(
      ["```javascript", "// [setup]", "const a = 1;", "// [/]", "```"],
      new Set(["javascript"])
    );
    assert.ok(encoded(javascript).includes("1:3"));

    const sql = collectSourceFolds("sql", ["-- [query]", "SELECT 1;", "-- [/]"]);
    assert.equal(sql.find((fold) => fold.start === 0 && fold.end === 2)?.kind, "region");

    const shell = collectSourceFolds("shellscript", ["# [block]", "echo hi", "# [/]"]);
    assert.equal(shell.find((fold) => fold.start === 0 && fold.end === 2)?.kind, "region");
  });
});

describe("source folding levels", () => {
  it("adds switch cases inside a function without replacing the whole function", () => {
    const folds = collectSourceFolds("typescript", [
      "function f(x) {",
      "  switch (x) {",
      "    case 1:",
      '      return "a";',
      "    case 2:",
      '      return "b";',
      "    default:",
      '      return "?";',
      "  }",
      "}",
    ]);
    assert.deepEqual(encoded(folds), ["2:3", "4:5", "6:7"]);
  });

  it("folds Allman headers from the keyword through the closing brace", () => {
    const folds = collectSourceFolds("javascript", [
      "if (ready)",
      "{",
      "  run();",
      "}",
      "else",
      "{",
      "  stop();",
      "}",
    ]);
    assert.deepEqual(encoded(folds), ["0:3", "4:7"]);
  });

  it("groups neighboring imports and stops before the next declaration", () => {
    const folds = collectSourceFolds("javascript", [
      'import a from "a";',
      'import b from "b";',
      "",
      "function f() {",
      "  return 1;",
      "}",
    ]);
    assert.deepEqual(encoded(folds), ["0:1"]);
    assert.equal(folds[0].kind, "imports");
  });

  it("folds a run of line comments", () => {
    const folds = collectSourceFolds("javascript", ["// one", "// two", "// three", "const x = 1;"]);
    assert.deepEqual(encoded(folds), ["0:2"]);
    assert.equal(folds[0].kind, "comment");
  });

  it("folds Python blocks, docstrings, and import groups in a .py file", () => {
    const folds = pythonFolds([
      "import os",
      "import sys",
      "",
      "def f():",
      '    """',
      "    doc",
      '    """',
      "    return 1",
    ]);
    assert.deepEqual(encoded(folds), ["0:1", "3:7", "4:6"]);
    assert.equal(folds.find((fold) => fold.start === 0)?.kind, "imports");
  });

  it("does not treat braces inside Python strings as blocks", () => {
    assert.deepEqual(
      pythonFolds(['x = "{"', 'y = "}"']),
      []
    );
  });

  it("folds a Python dictionary and a match statement by structure", () => {
    assert.deepEqual(encoded(pythonFolds(["data = {", '    "a": 1,', "}"])), ["0:2"]);
    assert.deepEqual(
      encoded(
        pythonFolds([
          "def classify(x):",
          "    match x:",
          "        case 1:",
          '            return "one"',
          "        case _:",
          '            return "other"',
        ])
      ),
      ["0:5", "1:5", "2:3", "4:5"]
    );
  });
});
