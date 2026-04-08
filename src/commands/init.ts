import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { spawnSync } from "node:child_process";

const currentFile = fileURLToPath(import.meta.url);
// dist/commands/init.js -> project root
const PACKAGE_ROOT = path.resolve(path.dirname(currentFile), "..", "..");

async function prompt(rl: ReturnType<typeof createInterface>, question: string): Promise<string> {
  const answer = await rl.question(question);
  return answer.trim();
}

async function promptChoice(
  rl: ReturnType<typeof createInterface>,
  question: string,
  choices: string[],
  defaultChoice: string
): Promise<string> {
  const list = choices.map((c, i) => `  ${i + 1}. ${c}`).join("\n");
  process.stdout.write(`${question}\n${list}\n`);
  const answer = await prompt(rl, `Choice [default: ${defaultChoice}]: `);
  const index = parseInt(answer, 10) - 1;
  if (index >= 0 && index < choices.length) return choices[index]!;
  return defaultChoice;
}

function isValeInstalled(): boolean {
  try {
    const result = spawnSync("vale", ["--version"], {
      encoding: "utf8",
      shell: process.platform === "win32"
    });
    return !result.error;
  } catch {
    return false;
  }
}

const MINIMAL_CONFIG = (contentDir: string, styleGuide: string, vale: string) =>
  `content_dir: ${contentDir}\nstyle_guide: ${styleGuide}\nrules:\n  structural: true\n  terminology: true\n  vale: ${vale}\nscore:\n  threshold: 80\n  weights:\n    error: -5\n    warning: -2\n    suggestion: -0.5\nfrontmatter:\n  required: [title, description, topic_type]\n  topic_types: [concept, task, reference, tutorial, troubleshoot]\nterminology:\n  file: ./terminology.yml\nignore:\n  - "**/node_modules/**"\n  - "**/CHANGELOG.md"\n`;

const MINIMAL_TERMS =
  'terms:\n  - canonical: "dbt Cloud"\n    variants: ["dbt cloud", "DBT Cloud", "dbt-cloud"]\n';

export async function runInitCommand(cwd = process.cwd()): Promise<void> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });

  try {
    process.stdout.write("dochealth init\n");
    process.stdout.write("─".repeat(40) + "\n");

    // 1. Style guide
    const styleGuide = await promptChoice(
      rl,
      "Which style guide?",
      ["Microsoft", "Google", "Custom"],
      "Microsoft"
    );

    // 2. Content directory
    const contentDirInput = await prompt(rl, "Content directory path [default: ./docs]: ");
    const contentDir = contentDirInput || "./docs";

    // 3. Vale integration
    const valeInstalled = isValeInstalled();
    let valeChoice: string;
    if (valeInstalled) {
      const useVale = await prompt(rl, "Enable Vale integration? Vale is installed. [Y/n]: ");
      valeChoice = useVale.toLowerCase() === "n" ? "false" : "auto";
    } else {
      process.stdout.write("Note: Vale is not installed or not in PATH.\n");
      const useVale = await prompt(rl, "Enable Vale integration (requires Vale install)? [y/N]: ");
      valeChoice = useVale.toLowerCase() === "y" ? "auto" : "false";
    }

    // Write .dochealth.yml
    const targetConfig = path.resolve(cwd, ".dochealth.yml");
    const sourceConfig = path.resolve(PACKAGE_ROOT, "templates", ".dochealth.yml");

    if (!existsSync(targetConfig)) {
      if (existsSync(sourceConfig)) {
        copyFileSync(sourceConfig, targetConfig);
        let configText = readFileSync(targetConfig, "utf8");
        configText = configText
          .replace(/^content_dir: .*/m, `content_dir: ${contentDir}`)
          .replace(/^style_guide: .*/m, `style_guide: ${styleGuide.toLowerCase()}`)
          .replace(/^  vale: .*/m, `  vale: ${valeChoice}`);
        writeFileSync(targetConfig, configText, "utf8");
      } else {
        writeFileSync(targetConfig, MINIMAL_CONFIG(contentDir, styleGuide.toLowerCase(), valeChoice), "utf8");
      }
      process.stdout.write(`✓ Created .dochealth.yml\n`);
    } else {
      process.stdout.write(`  .dochealth.yml already exists, skipping\n`);
    }

    // Write terminology.yml
    const targetTerms = path.resolve(cwd, "terminology.yml");
    const sourceTerms = path.resolve(PACKAGE_ROOT, "templates", "terminology.yml");
    if (!existsSync(targetTerms)) {
      if (existsSync(sourceTerms)) {
        copyFileSync(sourceTerms, targetTerms);
      } else {
        writeFileSync(targetTerms, MINIMAL_TERMS, "utf8");
      }
      process.stdout.write(`✓ Created terminology.yml\n`);
    } else {
      process.stdout.write(`  terminology.yml already exists, skipping\n`);
    }

    // Copy rules/ directory
    const targetRules = path.resolve(cwd, "rules");
    const sourceRules = path.resolve(PACKAGE_ROOT, "rules");
    if (!existsSync(targetRules) && existsSync(sourceRules)) {
      mkdirSync(targetRules, { recursive: true });
      cpSync(sourceRules, targetRules, { recursive: true, errorOnExist: false });
      process.stdout.write(`✓ Created rules/ directory\n`);
    } else {
      process.stdout.write(`  rules/ already exists, skipping\n`);
    }

    process.stdout.write("\ndochealth is ready. Run 'dochealth lint' to analyse your docs.\n");
  } finally {
    rl.close();
  }
}
