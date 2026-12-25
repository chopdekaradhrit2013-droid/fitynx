export const PRIMARY_GEMINI_MODEL = "gemini-3-flash-preview";

const GEMINI_FALLBACK_MODELS = [
  "gemini-3-flash-preview",
  "gemini-3.8-flash",
  "gemini-flash-latest",
  "gemini-3.1-flash-lite-preview",
  "gemini-3-flash-preview",
] as const;

export interface GeminiCallOptions {
  contents: unknown[];
  generationConfig?: Record<string, unknown>;
  customKey?: string;
  timeoutMs?: number;
  maxAttempts?: number;
}

export interface GeminiCallSuccess {
  ok: true;
  text: string;
  model: string;
  status?: number;
  error?: string;
}

export interface GeminiCallFailure {
  ok: false;
  status: number;
  error: string;
  text?: string;
}

export type GeminiCallResult = GeminiCallSuccess | GeminiCallFailure;

/** Returns deduplicated Gemini API keys ordered from custom override to env backups. */
export function getGeminiKeys(customKey?: string): string[] {
  const rawList: string[] = [];
  if (customKey && typeof customKey === "string" && customKey.trim()) {
    rawList.push(customKey.trim());
  }
  const multi = process.env.GEMINI_API_KEYS;
  if (multi) {
    for (const part of multi.split(/[\s,]+/)) {
      if (part.trim()) rawList.push(part.trim());
    }
  }
  if (process.env.GEMINI_API_KEY?.trim()) {
    rawList.push(process.env.GEMINI_API_KEY.trim());
  }
  if (process.env.VITE_GEMINI_API_KEY?.trim()) {
    rawList.push(process.env.VITE_GEMINI_API_KEY.trim());
  }
  return Array.from(new Set(rawList));
}

export function hasConfiguredGeminiKey(customKey?: string): boolean {
  return getGeminiKeys(customKey).length > 0;
}

/** Parses JSON returned by Gemini, stripping optional Markdown code fences. */
export function parseGeminiJson<T = any>(raw: string): T {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return JSON.parse(fenced ? fenced[1].trim() : trimmed) as T;
}

/** Calls Gemini generateContent with automatic model fallback and API key rotation. */
export async function callGemini({
  contents,
  generationConfig,
  customKey,
  timeoutMs = 15000,
  maxAttempts = 6,
}: GeminiCallOptions): Promise<GeminiCallResult> {
  const keys = getGeminiKeys(customKey);
  if (keys.length === 0) {
    return {
      ok: false,
      status: 503,
      error: "AI styling service is not configured on the server (missing GEMINI_API_KEY).",
    };
  }

  let lastStatus = 502;
  let lastError = "Gemini request failed";
  let attempts = 0;

  for (const model of GEMINI_FALLBACK_MODELS) {
    for (const apiKey of keys) {
      if (attempts >= maxAttempts) break;
      attempts++;

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({ contents, generationConfig }),
        });
        clearTimeout(timer);

        if (response.ok) {
          const data = (await response.json()) as any;
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (!text) {
            lastStatus = 502;
            lastError = "Gemini returned an empty response";
            continue;
          }
          return { ok: true, text, model };
        }

        lastStatus = response.status;
        lastError = await response.text();

        // Model retired / high demand: skip straight to next model instead of retrying same model on every key
        if (response.status === 404 || response.status === 503) {
          break;
        }
        // Invalid key or quota exceeded: try next key
        if (response.status === 400 || response.status === 401 || response.status === 403 || response.status === 429) {
          continue;
        }
      } catch (err) {
        clearTimeout(timer);
        lastStatus = 504;
        lastError = err instanceof Error ? err.message : "Gemini network/timeout error";
      }
    }
  }

  return { ok: false, status: lastStatus, error: lastError };
}

