const DEFAULT_MODELS = [
  process.env.GEMINI_TEXT_MODEL,
  'gemini-2.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview',
].filter((m, i, arr): m is string => Boolean(m) && arr.indexOf(m) === i);

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function geminiJson(prompt: string): Promise<unknown> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in backend .env.');
  }

  let lastError = 'Gemini request failed.';

  for (const model of DEFAULT_MODELS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          signal: AbortSignal.timeout(60000),
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      );

      if (r.ok) {
        const data = (await r.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.at(-1)?.text;
        if (!text) throw new Error(`Gemini (${model}) returned an empty response.`);
        return JSON.parse(text);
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
          ? Math.min(retryHeader * 1000, 8000)
          : 1500 * (attempt + 1);
        await sleep(delayMs);
        continue;
      }

      // For 404/400/403 on this specific model, try the next fallback model immediately
      break;
    }
  }

  throw new Error(lastError);
}
