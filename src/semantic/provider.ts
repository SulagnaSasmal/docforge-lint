import type { SemanticConfig } from "../types.js";
import { loadApiKey } from "./credentials.js";

export interface LLMResponse {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

const SYSTEM_PROMPT =
  "You are a documentation quality assessor. Respond only with valid JSON. No markdown formatting. No explanation outside the JSON.";

const DEFAULT_TIMEOUT_MS = 30_000;

async function callWithTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`LLM call timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer!);
  }
}

async function callAnthropic(
  apiKey: string,
  model: string,
  userPrompt: string
): Promise<LLMResponse> {
  const body = JSON.stringify({
    model,
    max_tokens: 1000,
    temperature: 0,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: userPrompt }]
  });

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json"
    },
    body
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Anthropic API error ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    content: Array<{ type: string; text: string }>;
    usage: { input_tokens: number; output_tokens: number };
  };

  const text = data.content.find((c) => c.type === "text")?.text ?? "";
  return {
    text,
    inputTokens: data.usage.input_tokens,
    outputTokens: data.usage.output_tokens
  };
}

async function callOpenAI(
  apiKey: string,
  model: string,
  userPrompt: string
): Promise<LLMResponse> {
  const body = JSON.stringify({
    model,
    max_tokens: 1000,
    temperature: 0,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userPrompt }
    ]
  });

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "content-type": "application/json"
    },
    body
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`OpenAI API error ${res.status}: ${errText.slice(0, 200)}`);
  }

  const data = (await res.json()) as {
    choices: Array<{ message: { content: string } }>;
    usage: { prompt_tokens: number; completion_tokens: number };
  };

  return {
    text: data.choices[0]?.message.content ?? "",
    inputTokens: data.usage.prompt_tokens,
    outputTokens: data.usage.completion_tokens
  };
}

export async function callLLM(
  config: SemanticConfig,
  userPrompt: string,
  apiKeyOverride?: string
): Promise<LLMResponse> {
  let apiKey = apiKeyOverride;
  if (!apiKey) {
    // Config file key → env/credentials
    const stored = config.api_key ?? loadApiKey()?.apiKey;
    if (!stored) {
      throw new Error(
        "No API key found. Set DOCHEALTH_API_KEY, run `dochealth auth set <key>`, or add semantic.api_key to .dochealth.yml."
      );
    }
    apiKey = stored;
  }

  const provider = config.provider ?? "anthropic";
  const model = config.model;

  const call =
    provider === "openai"
      ? callOpenAI(apiKey, model, userPrompt)
      : callAnthropic(apiKey, model, userPrompt);

  return callWithTimeout(call, DEFAULT_TIMEOUT_MS);
}

export function parseJsonResponse<T>(text: string): T {
  // Strip any accidental markdown fences the model might produce
  const clean = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(clean) as T;
}

export async function testApiKey(config: SemanticConfig, apiKey: string): Promise<boolean> {
  try {
    const response = await callLLM(config, '{"test":true}', apiKey);
    return response.text.length > 0;
  } catch {
    return false;
  }
}
