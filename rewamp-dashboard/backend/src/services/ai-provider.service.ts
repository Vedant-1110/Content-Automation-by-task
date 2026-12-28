/**
 * Configurable AI Provider (Gemini free-tier primary, deterministic NLP fallback).
 */
export async function generateKeywordsWithAI(context: {
  niche?: string;
  industry?: string;
  interests?: string[];
  customTopics?: string[];
  keywordsToTrack?: string[];
}): Promise<string[]> {
  const baseTerms = [
    ...(context.keywordsToTrack || []),
    ...(context.customTopics || []),
    ...(context.interests || []),
    context.niche || '',
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || baseTerms.length === 0) {
    return Array.from(new Set(baseTerms)).slice(0, 6);
  }

  try {
    const prompt = `You are a social media trend researcher. Based on this creator profile:
Niche: ${context.niche || 'General'}
Industry: ${context.industry || 'General'}
Interests: ${(context.interests || []).join(', ')}
Topics: ${(context.customTopics || []).join(', ')}
Tracked keywords: ${(context.keywordsToTrack || []).join(', ')}

Return a JSON array of 5 concise YouTube search queries (2-4 words each) to discover emerging trends in this niche. Return ONLY the JSON array.`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
      }
    );

    if (res.ok) {
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const match = rawText.match(/\[[\s\S]*\]/);
      if (match) {
        const parsed = JSON.parse(match[0]) as string[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return Array.from(new Set([...parsed, ...baseTerms])).slice(0, 6);
        }
      }
    }
  } catch (err) {
    console.warn('Gemini keyword generation fallback:', (err as Error).message);
  }

  return Array.from(new Set(baseTerms)).slice(0, 6);
}

export async function summarizeTrendWithAI(params: {
  topic: string;
  niche: string;
  sampleTitles: string[];
}): Promise<{ summary: string; hooks: string[] }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      summary: `Trending topic "${params.topic}" detected across ${params.sampleTitles.length} recent videos in ${params.niche || 'your niche'}.`,
      hooks: [
        `Why everyone in ${params.niche || 'this space'} is talking about ${params.topic}`,
        `3 things you need to know about ${params.topic} right now`,
      ],
    };
  }

  try {
    const prompt = `Summarize this emerging trend for a ${params.niche || 'content'} creator based ONLY on these real video titles:
${params.sampleTitles.map((t) => `- ${t}`).join('\n')}

Return JSON: {"summary": "2 sentence grounded summary", "hooks": ["hook 1", "hook 2"]}. Return ONLY JSON.`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
      }
    );

    if (res.ok) {
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const match = rawText.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]) as { summary?: string; hooks?: string[] };
        if (parsed.summary) {
          return {
            summary: parsed.summary,
            hooks: Array.isArray(parsed.hooks) ? parsed.hooks.slice(0, 3) : [],
          };
        }
      }
    }
  } catch (err) {
    console.warn('Gemini trend summary fallback:', (err as Error).message);
  }

  return {
    summary: `Trending topic "${params.topic}" detected across ${params.sampleTitles.length} recent videos.`,
    hooks: [`What you need to know about ${params.topic}`],
  };
}
