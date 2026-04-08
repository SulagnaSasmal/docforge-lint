import type { DocHealthConfig, Finding, ParsedDocument } from "../types.js";

function createFinding(document: ParsedDocument, message: string): Finding {
  return {
    ruleId: "frontmatter/schema",
    message,
    severity: "error",
    filePath: document.filePath,
    relativePath: document.relativePath,
    line: 1,
    column: 1,
    source: "frontmatter"
  };
}

export function validateFrontmatter(document: ParsedDocument, config: DocHealthConfig): Finding[] {
  const findings: Finding[] = [];
  const { frontmatter } = document;

  for (const field of config.frontmatter.required) {
    const value = frontmatter[field];
    if (value === undefined || value === null || value === "") {
      findings.push(createFinding(document, `Missing required frontmatter field: ${field}`));
    }
  }

  const title = frontmatter["title"];
  if (title !== undefined && typeof title !== "string") {
    findings.push(createFinding(document, "Frontmatter field 'title' must be a string."));
  }

  const description = frontmatter["description"];
  if (description !== undefined && typeof description !== "string") {
    findings.push(createFinding(document, "Frontmatter field 'description' must be a string."));
  }

  const topicType = frontmatter["topic_type"];
  if (topicType !== undefined) {
    if (typeof topicType !== "string") {
      findings.push(createFinding(document, "Frontmatter field 'topic_type' must be a string."));
    } else if (!config.frontmatter.topic_types.includes(topicType)) {
      findings.push(
        createFinding(
          document,
          `Frontmatter field 'topic_type' must be one of: ${config.frontmatter.topic_types.join(", ")}`
        )
      );
    }
  }

  return findings;
}
