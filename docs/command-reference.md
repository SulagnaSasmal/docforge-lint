---
title: DocForge command reference
description: Review the available DocForge commands and the output each command produces.
topic_type: reference
audience: maintainers
tags:
  - commands
  - reference
last_updated: 2026-03-25
---

# DocForge command reference

Use this page to review the supported commands in the example project.

## Lint command

`docforge lint` scans all Markdown files in `content_dir`, validates front matter, runs custom rules, and merges Vale findings when Vale is available.

You can target a single file with `docforge lint docs/install-docforge.md` or override the configured threshold with `--threshold 90`.

## Init command

`docforge init` creates a starter `.docforge.yml` file and copies the bundled rules directory into the current working directory.

## Stats command

`docforge stats` reports page counts, word counts, topic type distribution, findings by severity, and the aggregate project score.
