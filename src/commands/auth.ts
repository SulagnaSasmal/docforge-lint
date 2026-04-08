import { saveApiKey, loadApiKey, deleteApiKey, credentialsFilePath } from "../semantic/credentials.js";
import { testApiKey } from "../semantic/provider.js";
import { SEMANTIC_DEFAULTS } from "../config/defaults.js";

export async function runAuthSetCommand(apiKey: string, provider = "anthropic"): Promise<void> {
  saveApiKey(apiKey, provider);
  process.stdout.write(`✓ API key saved to ${credentialsFilePath()} (mode 600)\n`);
}

export async function runAuthTestCommand(): Promise<void> {
  const stored = loadApiKey();
  if (!stored) {
    process.stdout.write(
      "No API key found. Run `dochealth auth set <key>` or set DOCHEALTH_API_KEY.\n"
    );
    process.exit(1);
  }

  process.stdout.write(`Testing API key for provider "${stored.provider}"...\n`);

  const config = { ...SEMANTIC_DEFAULTS, provider: stored.provider as "anthropic" | "openai" };
  const ok = await testApiKey(config, stored.apiKey);

  if (ok) {
    process.stdout.write("✓ API key is valid.\n");
  } else {
    process.stdout.write("✗ API key test failed. Check that the key is correct and has sufficient permissions.\n");
    process.exit(1);
  }
}

export function runAuthStatusCommand(): void {
  const stored = loadApiKey();
  if (!stored) {
    process.stdout.write("No API key configured.\n");
  } else {
    const masked = stored.apiKey.slice(0, 8) + "..." + stored.apiKey.slice(-4);
    process.stdout.write(`Provider: ${stored.provider}\nKey:      ${masked}\nFile:     ${credentialsFilePath()}\n`);
  }
}

export function runAuthRemoveCommand(): void {
  const removed = deleteApiKey();
  if (removed) {
    process.stdout.write("✓ API key removed.\n");
  } else {
    process.stdout.write("No credentials file found.\n");
  }
}
