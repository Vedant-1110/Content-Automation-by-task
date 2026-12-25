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
            return JSON.parse(cleaned.slice(start, i + 1));
          }
        }
      }
    }
    throw err;
  }
}

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function geminiJsonParts(
  parts: GeminiPart[],
  opts?: { models?: string[]; timeoutMs?: number; maxOutputTokens?: number }
): Promise<unknown> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in backend .env.');
  }

  const candidateModels = (opts?.models?.length ? opts.models : DEFAULT_MODELS).filter(Boolean);
  let lastError = 'Gemini request failed.';

  for (const model of candidateModels) {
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
                ...(opts?.maxOutputTokens ? { maxOutputTokens: opts.maxOutputTokens } : {}),
              },
            }),
          }
        );
      } catch (err) {
        lastError = `Gemini ${model}: ${(err as Error).message}`;
        break;
      }

      if (r.ok) {
        const data = (await r.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.at(-1)?.text;
        if (!text) throw new Error(`Gemini (${model}) returned an empty response.`);
        try {
          return parseGeminiJsonPayload(text);
        } catch (parseErr) {
          lastError = `Gemini ${model}: ${(parseErr as Error).message}`;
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

      lastError = `Gemini ${model} (${r.status}): ${detail || 'Rate limit or quota exceeded.'}`;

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
  opts?: { models?: string[]; timeoutMs?: number; maxOutputTokens?: number }
): Promise<unknown> {
  return geminiJsonParts([{ text: prompt }], opts);
}
