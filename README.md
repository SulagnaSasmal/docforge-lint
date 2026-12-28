# dochealth

**Lint and score Markdown documentation projects against style, structure, and terminology rules.**

`dochealth` analyses your docs directory, flags structural issues, wrong terminology, and heading problems, then gives every file a score out of 100. Use it locally or in CI/CD to enforce a minimum quality threshold.

---

## Install

You need Git and Node.js 20 or later. Build the CLI from source, then link it so that you can run `dochealth` in any folder:

```bash
git clone https://github.com/SulagnaSasmal/docforge-lint.git
cd docforge-lint
npm ci
npm run build
npm link
```

Check that it works:

```bash
dochealth --version
```

---

## Quick start

```bash
# 1. Scaffold config files in your repo
dochealth init

# 2. Lint all docs and see a scored report
dochealth lint

# 3. Print score only (great for CI)
dochealth score
```

---

## Commands

### `dochealth lint [path]`

Lint all Markdown files under `content_dir` (or a specific path/file).

```bash
dochealth lint
dochealth lint docs/get-started.md
dochealth lint --format json
dochealth lint --fix
```

| Flag | Description | Default |
|------|-------------|---------|
| `--format <pretty\|json\|github\|html>` | Output format | `pretty` |
| `--threshold <n>` | Minimum passing score | config value |
| `--fix` | Auto-fix safe issues (terminology swaps only) | — |
| `--rule <name>` | Run only the specified rule | — |
| `--ignore <glob>` | Extra glob patterns to ignore (repeatable) | — |
| `--no-vale` | Skip Vale integration for this run | — |
| `--config <path>` | Path to a custom config file | — |

**Exit codes**

| Code | Meaning |
|------|---------|
| `0` | Score meets or exceeds threshold |
| `1` | Score is below threshold |
| `2` | Runtime error (missing directory, missing file) |
| `4` | Configuration error |

---

### `dochealth init`

Interactive setup. Creates `.dochealth.yml`, `terminology.yml`, and a starter `rules/` directory.

```bash
dochealth init
```

Prompts:
- Which style guide? (Microsoft / Google / Custom)
- Content directory path?
- Enable Vale integration?

---

### `dochealth score [path]`

Print only the numeric score summary — no individual findings. Designed for CI pipelines.

```bash
dochealth score
dochealth score --threshold 90
dochealth score --format json
```

Exit code `0` = pass, `1` = fail.

---

### `dochealth stats [path]`

Print project-level statistics.

```bash
dochealth stats
dochealth stats --format json
```

Output includes:
- Total files and total word count
- Files grouped by `topic_type`
- Average project score
- Top 5 most-violated rules
- 5 lowest-scoring files

---

## Configuration

Place a `.dochealth.yml` file at the root of your project (or run `dochealth init`).

```yaml
content_dir: ./docs
style_guide: microsoft

rules:
  structural: true
  terminology: true
  vale: auto          # auto = use Vale if installed; skip silently if not

score:
  threshold: 80
  weights:
    error: -5
    warning: -2
    suggestion: -0.5

frontmatter:
  required: [title, description, topic_type]
  topic_types: [concept, task, reference, tutorial, troubleshoot]

terminology:
  file: ./terminology.yml

ignore:
  - "**/node_modules/**"
  - "**/CHANGELOG.md"
```

### Config reference

| Key | Type | Description |
|-----|------|-------------|
| `content_dir` | `string` | Root directory for Markdown files |
| `style_guide` | `string` | `microsoft`, `google`, or `custom` |
| `rules.structural` | `boolean` | Enable built-in structural rules |
| `rules.terminology` | `boolean` | Enable terminology checking |
| `rules.vale` | `boolean \| "auto"` | Enable Vale integration |
| `score.threshold` | `number` | Minimum score to pass (0–100) |
| `score.weights.error` | `number` | Score deduction per error (negative) |
| `score.weights.warning` | `number` | Score deduction per warning (negative) |
| `score.weights.suggestion` | `number` | Score deduction per suggestion (negative) |
| `frontmatter.required` | `string[]` | Required frontmatter fields |
| `frontmatter.topic_types` | `string[]` | Valid values for `topic_type` |
| `terminology.file` | `string` | Path to the terminology YAML file |
| `ignore` | `string[]` | Glob patterns to exclude |

---

## Rules

### `structural/task-first` — severity: **error**

For files with `topic_type: task`, the first paragraph after the H1 heading must start with an imperative verb (e.g. `Install`, `Configure`, `Run`) or a `To <verb>` phrase.

**Bad:**
```markdown
---
topic_type: task
---
# Install the CLI
This guide explains how to install the CLI on your machine.
```

**Good:**
```markdown
---
topic_type: task
---
# Install the CLI
Install the CLI globally using npm.
```

---

### `structural/heading-hierarchy` — severity: **warning**

- No skipped heading levels (e.g. H1 → H3 without H2)
- Only one H1 per file
- H1 must match or closely relate to the frontmatter `title`
- Lines inside code blocks, such as `# comment`, are ignored

**Bad:**
```markdown
# My Title

### Skipped H2
```

**Good:**
```markdown
# My Title

## Section

### Subsection
```

---

### `structural/standalone-context` — severity: **warning**

Flags phrases that assume a fixed reading order and break standalone usability:

| Flagged phrase |
|----------------|
| as described above |
| as mentioned earlier |
| see below |
| the previous section |
| the following section |
| as we discussed |
| refer to the above |
| noted previously |

**Bad:**
```markdown
As described above, configure the auth settings first.
```

**Good:**
```markdown
See [Configure authentication](./auth.md) for instructions.
```

---

### `structural/progressive-disclosure` — severity: **warning** / **error**

Word count limits by `topic_type`:

| Type | Warn at | Error at (1.5×) |
|------|---------|-----------------|
| `task` | 1 500 | 2 250 |
| `concept` | 2 000 | 3 000 |
| `reference` | 2 500 | 3 750 |
| `tutorial` | 3 000 | 4 500 |
| `troubleshoot` | 1 000 | 1 500 |

---

### `terminology/canonical` — severity: **error**

Reads canonical terms from `terminology.yml` and flags any variant usage.

```yaml
# terminology.yml
terms:
  - canonical: "dbt Cloud"
    variants: ["dbt cloud", "DBT Cloud", "dbt-cloud"]
  - canonical: "data warehouse"
    variants: ["data-warehouse", "datawarehouse", "DWH"]
```

Text inside code, link targets, and web addresses is ignored.

Use `--fix` to automatically replace variants with canonical forms.

---

## Scoring

Each file starts at **100**. Each finding deducts points:

| Severity | Default deduction |
|----------|-------------------|
| error | −5 |
| warning | −2 |
| suggestion | −0.5 |

Score floors at **0** (never negative).

**Project score** = mean of all file scores, rounded to 1 decimal.

Deduction values are configurable via `score.weights` in `.dochealth.yml`.

---

## Vale integration

If [Vale](https://vale.sh) is installed, `dochealth` automatically runs it with `rules: vale: auto`. Vale findings are merged into the same report and contribute to the file score.

To use the bundled DocHealth rule set with Vale, copy the `rules/DocHealth` directory to your Vale styles path and reference it in `.vale.ini`:

```ini
StylesPath = rules
MinAlertLevel = suggestion

[*.md]
BasedOnStyles = DocHealth
```

---

## CI/CD integration

### GitHub Actions

```yaml
name: Docs health check

on: [push, pull_request]

jobs:
  dochealth:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: "20"

      - name: Install dochealth
        run: |
          git clone --depth 1 https://github.com/SulagnaSasmal/docforge-lint.git "$RUNNER_TEMP/docforge-lint"
          cd "$RUNNER_TEMP/docforge-lint"
          npm ci
          npm run build
          npm link

      - name: Lint docs (GitHub annotations)
        run: dochealth lint --format github --threshold 80

      - name: Score gate (fails build if below threshold)
        run: dochealth score --threshold 80
```

---

## Use it in a web page

You can check one document in the browser, with the same rules and scoring as the CLI. The text stays on the page: nothing is uploaded. Vale and the semantic rules are CLI only.

```bash
npm run build:browser   # creates dist-browser/dochealth.js
```

```html
<script src="dochealth.js"></script>
<script>
  const terms = [{ canonical: "select", variants: ["click", "tap"] }]; // optional
  const { score, findings } = dochealth.checkMarkdown(markdownText, terms);
</script>
```

`checkMarkdown` throws an error if the frontmatter isn't valid YAML.

See it working in the [DocForge demo](https://sulagnasasmal.github.io/Documentation-Center-Platform/demo.html).

---

## Contributing

1. Fork the repository
2. Install dependencies: `npm install`
3. Run the test suite: `npm test`
4. Build: `npm run build`
5. Link locally: `npm link`
6. Test the CLI: `dochealth --help`

### Project structure

```
src/
├── cli.ts                    Entry point (Commander.js)
├── browser.ts                Entry point for web pages
├── commands/                 One file per CLI command
├── config/                   Config loading and defaults
├── parser/                   File discovery and frontmatter parsing
├── rules/
│   ├── engine.ts             Orchestrates all rules
│   ├── structural/           Built-in structural rules (task-first, heading-hierarchy, standalone-context, progressive-disclosure)
│   ├── terminology/          Terminology checker and loader
│   └── vale-bridge/          Vale CLI integration
├── scorer/                   Scoring logic
└── reporter/                 Output formatters (pretty, JSON, GitHub, HTML)
```

Pull requests are welcome. For major changes, please open an issue first to discuss the approach.

---

## License

MIT
