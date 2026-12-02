import type { Env } from "./env";

type TextMessage = { role: "system" | "user" | "assistant"; content: string };
type VisionMessage = {
  role: "user";
  content: (
    | { type: "text"; text: string }
    | { type: "image_url"; image_url: { url: string; detail?: "low" | "high" | "auto" } }
  )[];
};

interface ChatOptions {
  messages: (TextMessage | VisionMessage)[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
  json?: boolean;
}

export interface ChatResult {
  content: string;
  usage: unknown;
}

export class AIError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

export async function chatCompletion(env: Env, opts: ChatOptions): Promise<ChatResult> {
  const apiKey = env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error("[openai] OPENAI_API_KEY is not set");
    throw new AIError("AI is not configured on the server.", 503);
  }

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: opts.model ?? "gpt-4o",
      messages: opts.messages,
      temperature: opts.temperature ?? 0.7,
      max_tokens: opts.maxTokens ?? 1000,
      ...(opts.json ? { response_format: { type: "json_object" } } : {}),
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`[openai] ${res.status} ${detail.slice(0, 500)}`);
    if (res.status === 429) throw new AIError("The AI is busy right now. Please try again in a minute.", 429);
    throw new AIError("The AI request failed. Please try again.");
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string | null } }[];
    usage?: unknown;
  };
  return { content: data.choices?.[0]?.message?.content ?? "", usage: data.usage ?? null };
}

export async function analyzeImage(env: Env, imageUrl: string, prompt: string): Promise<Record<string, unknown>> {
  const result = await chatCompletion(env, {
    json: true,
    temperature: 0.4,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: imageUrl, detail: "auto" } },
        ],
      },
    ],
  });
  return parseJsonObject(result.content);
}

export function parseJsonObject(text: string): Record<string, unknown> {
  const cleaned = text.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
  } catch {
    // fall through
  }
  console.error("[openai] Could not parse JSON:", cleaned.slice(0, 300));
  throw new AIError("The AI returned an unexpected answer. Please try again.");
}

/** Accepts raw base64 or a data URL and returns a data URL OpenAI can read. */
export function toDataUrl(photo: string): string {
  if (photo.startsWith("data:image/")) return photo;
  return `data:image/jpeg;base64,${photo}`;
}
