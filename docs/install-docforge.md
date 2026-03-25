---
title: Install the DocForge CLI
description: Set up the DocForge CLI in a documentation project.
topic_type: task
audience: contributors
sidebar_position: 1
tags:
  - setup
  - cli
last_updated: 2026-03-25
---

# Install the DocForge CLI

Install the package dependencies, build the CLI, and run the first lint command from the project root.

## Prerequisites

- Node.js 18 or later
- A working Node package manager installation

## Steps

1. Open a terminal in the repository root.
2. Run `npm install` to install dependencies.
3. Run `npm run build` to compile the TypeScript sources.
4. Run `node dist/cli.js lint --format pretty` to verify the example docs.

## Result

The CLI prints a score summary, any findings, and whether the project meets the configured threshold.
