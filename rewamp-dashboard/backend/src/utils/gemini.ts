import { AsyncLocalStorage } from 'node:async_hooks';

export interface GeminiTelemetry {
  apiCalls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  modelsUsed: string[];
  finishReasons: string[];
}

const telemetryStorage = new AsyncLocalStorage<GeminiTelemetry>();

export async function withGeminiTelemetry<T>(
  fn: () => Promise<T>
): Promise<{ result: T; telemetry: GeminiTelemetry }> {
  const telemetry: GeminiTelemetry = {
    apiCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    modelsUsed: [],
    finishReasons: [],
  };
  const result = await telemetryStorage.run(telemetry, fn);
  return { result, telemetry };
}

const DEFAULT_MODELS = [
  process.env.GEMINI_TEXT_MODEL,
  'gemini-3-flash-preview',
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.6-flash',
  'gemini-3.7-flash',
].filter((m, i, arr): m is string => Boolean(m) && arr.indexOf(m) === i);

export type GeminiPart =
  | { text: string }
  | { fileData: { fileUri: string; mimeType?: string } }
  | { inlineData: { mimeType: string; data: string } };

function parseGeminiJsonPayload(raw: string): unknown {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch (err) {
    // Recover first balanced JSON object when model appends trailing notes
    const start = cleaned.indexOf('{');
    if (start !== -1) {
      let depth = 0;
      let inStr = false;
      let escaped = false;
      for (let i = start; i < cleaned.length; i++) {
        const ch = cleaned[i];
        if (inStr) {
          if (escaped) escaped = false;
          else if (ch === '\\') escaped = true;
          else if (ch === '"') inStr = false;
        } else if (ch === '"') {
          inStr = true;
        } else if (ch === '{') {
          depth++;
        } else if (ch === '}') {
          depth--;
          if (depth === 0) {
            const candidate = cleaned.slice(start, i + 1);
            try {
              return JSON.parse(candidate);
            } catch {
              // Fall through to control-char / trailing-comma repair
            }
          }
        }
      }
      // Recover common unescaped raw newlines/trailing commas inside JSON strings
      const repaired = cleaned
        .slice(start)
        .replace(/,\s*([}\]])/g, '$1')
        .replace(/[\u0000-\u0019]/g, (c) => (c === '\n' ? '\\n' : c === '\r' ? '' : c === '\t' ? '\\t' : ' '));
      try {
        return JSON.parse(repaired);
      } catch {
        // Unable to repair incomplete JSON cleanly
      }
    }
    throw err;
  }
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface GeminiJsonOptions {
  models?: string[];
  timeoutMs?: number;
  maxOutputTokens?: number;
  responseSchema?: Record<string, unknown>;
}

export async function geminiJsonParts(
  parts: GeminiPart[],
  opts?: GeminiJsonOptions
): Promise<unknown> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in backend .env.');
  }

  const candidateModels = (opts?.models?.length ? opts.models : DEFAULT_MODELS).filter(Boolean);
  let lastError = 'Gemini request failed.';

  for (const model of candidateModels) {
    let useSchema = Boolean(opts?.responseSchema);
    let maxTokens = opts?.maxOutputTokens;

    for (let attempt = 0; attempt < 2; attempt++) {
      let r: Response;
      try {
        r = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            signal: AbortSignal.timeout(opts?.timeoutMs ?? 60000),
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig: {
                responseMimeType: 'application/json',
                ...(useSchema && opts?.responseSchema ? { responseSchema: opts.responseSchema } : {}),
                ...(maxTokens ? { maxOutputTokens: maxTokens } : {}),
              },
            }),
          }
        );
      } catch (err) {
        const msg = (err as Error).message || 'Network error';
        const isTimeout = (err as Error).name === 'TimeoutError' || /timeout|aborted/i.test(msg);
        lastError = isTimeout
          ? `Gemini request timed out on ${model} (${opts?.timeoutMs ?? 60000}ms).`
          : `Gemini ${model}: ${msg}`;
        break;
      }

      if (r.ok) {
        const data = (await r.json()) as {
          candidates?: Array<{
            finishReason?: string;
            content?: { parts?: Array<{ text?: string }> };
          }>;
          usageMetadata?: {
            promptTokenCount?: number;
            candidatesTokenCount?: number;
            totalTokenCount?: number;
          };
        };
        const candidate = data.candidates?.[0];
        const finishReason = candidate?.finishReason || 'UNKNOWN';
        const activeTelemetry = telemetryStorage.getStore();
        if (activeTelemetry) {
          activeTelemetry.apiCalls += 1;
          activeTelemetry.inputTokens += data.usageMetadata?.promptTokenCount || 0;
          activeTelemetry.outputTokens += data.usageMetadata?.candidatesTokenCount || 0;
          activeTelemetry.totalTokens += data.usageMetadata?.totalTokenCount || 0;
          if (!activeTelemetry.modelsUsed.includes(model)) {
            activeTelemetry.modelsUsed.push(model);
          }
          activeTelemetry.finishReasons.push(finishReason);
        }

        const text = candidate?.content?.parts?.at(-1)?.text;
        if (!text) {
          if (finishReason === 'SAFETY' || finishReason === 'RECITATION' || finishReason === 'BLOCKLIST') {
            throw new Error(`Gemini blocked script generation (${finishReason}). Please adjust the topic or tone.`);
          }
          lastError = `Gemini (${model}) returned an empty response (finishReason=${finishReason}).`;
          continue;
        }
        try {
          return parseGeminiJsonPayload(text);
        } catch (parseErr) {
          if (finishReason === 'MAX_TOKENS') {
            lastError = `AI output token limit reached on ${model} before completing JSON response (finishReason=MAX_TOKENS).`;
            if (attempt === 0 && maxTokens && maxTokens < 32768) {
              maxTokens = Math.min(32768, Math.round(maxTokens * 1.6));
              continue;
            }
          } else {
            lastError = `Invalid JSON format from Gemini ${model} (finishReason=${finishReason}): ${(parseErr as Error).message}`;
          }
          continue;
        }
      }

      const bodyText = await r.text().catch(() => '');
      let detail = '';
      try {
        detail = (JSON.parse(bodyText) as { error?: { message?: string } })?.error?.message || '';
      } catch {
        detail = bodyText.slice(0, 180);
      }

      // If this model rejects responseSchema with 400, retry once without responseSchema
      if (r.status === 400 && useSchema && /schema|response_schema|responseSchema/i.test(detail)) {
        useSchema = false;
        continue;
      }

      lastError =
        r.status === 429
          ? `Gemini rate limit exceeded (${model}, 429): ${detail || 'Please try again shortly.'}`
          : `Gemini ${model} (${r.status}): ${detail || 'Request failed.'}`;

      if (r.status === 429 || r.status === 503) {
        const retryHeader = Number(r.headers.get('retry-after'));
        const delayMs = !Number.isNaN(retryHeader) && retryHeader > 0
          ? Math.min(retryHeader * 1000, 5000)
          : 1000 * (attempt + 1);
        await sleep(delayMs);
        continue;
      }

      // For 404/400/403 on this model, try the next fallback model immediately
      break;
    }
  }

  throw new Error(lastError);
}

export async function geminiJson(
  prompt: string,
  opts?: GeminiJsonOptions
): Promise<unknown> {
  return geminiJsonParts([{ text: prompt }], opts);
}
