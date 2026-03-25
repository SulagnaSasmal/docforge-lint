# docforge-lint

`@docforge/lint` is a TypeScript-based Node.js CLI for linting Markdown documentation projects. It validates frontmatter, runs DocForge-specific custom rules, integrates with Vale when available, and scores projects against a configurable quality threshold.

## Features

- `docforge lint` to lint an entire docs tree or a single file
- `docforge init` to scaffold `.docforge.yml` and starter rules
- `docforge stats` to report project size, topic type coverage, and score
- Built-in scoring: `100 - deductions` where `error=-5`, `warning=-2`, `info=-0.5`
- Automatic fallback to custom rules when Vale is unavailable

## Install

```bash
npm install
npm run build
```

## Commands

### `docforge lint`

Lint all Markdown files under the configured `content_dir`:

```bash
docforge lint
```

Lint a single file:

```bash
docforge lint docs/get-started.md
```

Options:

- `--fix` runs Vale with `--fix` when Vale is installed
- `--format pretty|json|github` controls output rendering
- `--threshold <number>` overrides `score_threshold` for the run

Exit codes:

- `0`: score meets or exceeds threshold
- `1`: lint run completed but project score is below threshold
- `2`: build/runtime error such as missing docs directory or missing file
- `4`: configuration error

### `docforge init`

Creates a starter `.docforge.yml` and copies the bundled `rules/` directory into the current working directory.

```bash
docforge init
```

### `docforge stats`

Prints pages, words, topic types, findings by severity, and aggregate score.

```bash
docforge stats
```

## Configuration

Example `.docforge.yml`:

```yaml
content_dir: ./docs
style_guide: Microsoft
rules:
  documentation: true
  ux: true
  api: true
  extraction: true
score_threshold: 80
fail_on: error
frontmatter:
  required: [title, description, topic_type]
  topic_types: [concept, task, reference, tutorial, troubleshoot]
terminology:
  terms_file: ./rules/terminology.yml
```

If no `.docforge.yml` exists, the CLI uses these defaults automatically.

## Frontmatter Validation

Required fields:

- `title` as string
- `description` as string
- `topic_type` as one of `concept`, `task`, `reference`, `tutorial`, `troubleshoot`

Optional fields aren't enforced, but this tool is designed to coexist with fields such as `audience`, `version`, `sidebar_position`, `tags`, and `last_updated`.

## Custom Rules

- `TaskFirst`: errors when a task topic doesn't open with an imperative action or `To <verb>` phrasing
- `Terminology`: errors when variants from `rules/terminology.yml` appear instead of canonical terms
- `ProgressiveDisclosure`: warns when `reference` topics exceed 2500 words or `task` topics exceed 1500 words
- `StandaloneContext`: warns on phrases like `as described above`, `see below`, and `the previous section`

## Vale Integration

If Vale is installed and on `PATH`, `docforge lint` runs Vale with JSON output and merges those results with DocForge findings. If Vale is missing, the CLI emits a warning and continues with custom rules only.

## Development

```bash
npm run check
npm run build
node dist/cli.js lint --format pretty
```
