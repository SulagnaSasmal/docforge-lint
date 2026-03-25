---
title: DocForge overview
description: Learn what DocForge checks and how it scores documentation quality.
topic_type: concept
audience: writers
version: 0.1
tags:
  - docforge
  - linting
last_updated: 2026-03-25
---

# DocForge overview

DocForge helps teams evaluate Markdown documentation with a consistent quality bar. It combines front matter validation, custom editorial rules, and optional Vale output into one report.

The CLI assigns each page a score that starts at 100 and subtracts weighted deductions for errors, warnings, and informational findings. Project score is the mean across all discovered pages in the configured content directory.

Use DocForge when you want documentation checks that align structure, terminology, and reading flow without building a custom pipeline from scratch.
