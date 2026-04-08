import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import path from "node:path";
import os from "node:os";

const CREDENTIALS_DIR = path.join(os.homedir(), ".dochealth");
const CREDENTIALS_FILE = path.join(CREDENTIALS_DIR, "credentials");

interface CredentialsFile {
  api_key: string;
  provider: string;
}

export function saveApiKey(apiKey: string, provider = "anthropic"): void {
  mkdirSync(CREDENTIALS_DIR, { recursive: true });
  const data: CredentialsFile = { api_key: apiKey, provider };
  writeFileSync(CREDENTIALS_FILE, JSON.stringify(data, null, 2), { encoding: "utf8", mode: 0o600 });
  // Ensure permissions are restrictive (no-op on Windows but safe to call)
  try {
    chmodSync(CREDENTIALS_FILE, 0o600);
  } catch {
    // Windows does not support Unix permissions — silently skip
  }
}

export function loadApiKey(): { apiKey: string; provider: string } | null {
  // 1. Environment variable takes precedence
  const envKey = process.env["DOCHEALTH_API_KEY"];
  if (envKey) {
    const provider = process.env["DOCHEALTH_PROVIDER"] ?? "anthropic";
    return { apiKey: envKey, provider };
  }

  // 2. Credentials file
  if (existsSync(CREDENTIALS_FILE)) {
    try {
      const raw = readFileSync(CREDENTIALS_FILE, "utf8");
      const data = JSON.parse(raw) as CredentialsFile;
      if (data.api_key) {
        return { apiKey: data.api_key, provider: data.provider ?? "anthropic" };
      }
    } catch {
      // Corrupt file — fall through
    }
  }

  return null;
}

export function deleteApiKey(): boolean {
  if (existsSync(CREDENTIALS_FILE)) {
    writeFileSync(CREDENTIALS_FILE, "{}", { encoding: "utf8", mode: 0o600 });
    return true;
  }
  return false;
}

export function credentialsFilePath(): string {
  return CREDENTIALS_FILE;
}
