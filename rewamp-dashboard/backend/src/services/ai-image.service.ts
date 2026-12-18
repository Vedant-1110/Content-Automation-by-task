export interface ThumbnailConcept {
  headline: string;
  visualPrompt: string;
}

export async function generateThumbnailConcept(params: {
  title: string;
  topic?: string;
  scriptText?: string;
  style?: string;
  customPrompt?: string;
}): Promise<ThumbnailConcept> {
  if (params.customPrompt?.trim()) {
    return {
      headline: params.title.split(/\s+/).slice(0, 4).join(' ').toUpperCase(),
      visualPrompt: params.customPrompt.trim(),
    };
  }

  const fallbackPrompt = `High-contrast, studio-lit ${params.style || 'professional'} YouTube thumbnail background representing "${params.title}". Clean composition with strong focal subject, dramatic lighting, vibrant depth, and clear negative space for headline text. No text inside the image.`;
  const fallbackHeadline = params.title.split(/\s+/).slice(0, 4).join(' ').toUpperCase();

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { headline: fallbackHeadline, visualPrompt: fallbackPrompt };
  }

  try {
    const prompt = `You are a professional YouTube thumbnail art director.
Video Title: "${params.title}"
Topic: "${params.topic || params.title}"
Style: "${params.style || 'Automatic'}"
Script excerpt: "${(params.scriptText || '').slice(0, 300)}"

Return ONLY JSON:
{
  "headline": "2-4 punchy uppercase words for the thumbnail",
  "visualPrompt": "detailed image generation prompt describing the visual scene, subject, lighting, colors, and composition with negative space for text. Explicitly state NO TEXT in the generated image."
}`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      }
    );

    if (res.ok) {
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const raw = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]) as Partial<ThumbnailConcept>;
        if (parsed.headline && parsed.visualPrompt) {
          return { headline: parsed.headline, visualPrompt: parsed.visualPrompt };
        }
      }
    }
  } catch (err) {
    console.warn('Gemini concept generation fallback:', (err as Error).message);
  }

  return { headline: fallbackHeadline, visualPrompt: fallbackPrompt };
}

export async function generateAIImages(params: {
  prompt: string;
  aspectRatio: string;
  count: number;
}): Promise<{ provider: string; model: string; images: string[] }> {
  const geminiKey = process.env.GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  const localFallback = () => {
    const count = Math.min(Math.max(params.count, 1), 4);
    const palettes = [
      ['#090e19', '#164e63', '#22d3ee'],
      ['#120b2f', '#4c1d95', '#f472b6'],
      ['#071a12', '#166534', '#4ade80'],
      ['#25120a', '#9a3412', '#fbbf24'],
    ];
    const images = palettes.slice(0, count).map(([base, mid, accent]) => {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${base}"/><stop offset=".58" stop-color="${mid}"/><stop offset="1" stop-color="${accent}"/></linearGradient><radialGradient id="r"><stop stop-color="${accent}" stop-opacity=".8"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient></defs><rect width="1280" height="720" fill="url(#g)"/><circle cx="1030" cy="160" r="390" fill="url(#r)"/><path d="M0 600 C260 420 420 720 690 510 S1090 480 1280 280" fill="none" stroke="${accent}" stroke-opacity=".45" stroke-width="34"/><path d="M0 670 C260 490 430 760 710 560 S1100 530 1280 340" fill="none" stroke="#ffffff" stroke-opacity=".12" stroke-width="3"/></svg>`;
      return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
    });
    return { provider: 'local', model: 'offline-gradient-fallback', images };
  };

  const friendlyGoogleError = async (res: Response) => {
    const raw = await res.text().catch(() => '');
    if (res.status === 429 || /RESOURCE_EXHAUSTED|quota|rate.limit/i.test(raw)) {
      return 'Google image generation is temporarily rate-limited or out of free quota. Add OPENAI_API_KEY, wait for the Google quota window to reset, or use the offline background fallback.';
    }
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string } };
      return `Google image generation failed (${res.status}): ${parsed.error?.message || 'request rejected'}`;
    } catch {
      return `Google image generation failed (${res.status}).`;
    }
  };

  if (geminiKey) {
    const models = ['gemini-3.1-flash-image', 'gemini-2.5-flash-image'];
    const images: string[] = [];
    let lastError = '';

    for (const model of models) {
      try {
        while (images.length < Math.min(Math.max(params.count, 1), 4)) {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
              body: JSON.stringify({
                contents: [{ parts: [{ text: `${params.prompt}\n\nCreate this image in a ${params.aspectRatio} aspect ratio. Return only the generated image.` }] }],
                generationConfig: { responseModalities: ['IMAGE'] },
              }),
            }
          );

          if (!res.ok) {
            throw new Error(await friendlyGoogleError(res));
          }

          const data = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }>;
          };
          const imagePart = data.candidates?.[0]?.content?.parts?.find((part) => part.inlineData?.data)?.inlineData;
          if (!imagePart?.data) throw new Error('Google image API returned no image data.');
          images.push(`data:${imagePart.mimeType || 'image/png'};base64,${imagePart.data}`);
        }

        return { provider: 'google', model, images };
      } catch (error) {
        lastError = (error as Error).message;
        images.length = 0;
      }
    }

    if (!openaiKey) {
      console.warn('Google image generation fallback:', lastError);
      return localFallback();
    }
  }

  if (openaiKey) {
    const size =
      params.aspectRatio === '9:16'
        ? '1024x1792'
        : params.aspectRatio === '1:1'
          ? '1024x1024'
          : '1792x1024';

    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openaiKey}`,
      },
      body: JSON.stringify({
        model: 'dall-e-3',
        prompt: params.prompt,
        n: 1,
        size,
        response_format: 'b64_json',
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`OpenAI Image API error (${res.status}): ${errBody}`);
    }

    const data = (await res.json()) as { data?: Array<{ b64_json?: string }> };
    const images = (data.data || [])
      .filter((d) => d.b64_json)
      .map((d) => `data:image/png;base64,${d.b64_json}`);

    return { provider: 'openai', model: 'dall-e-3', images };
  }

  console.warn('No image-generation API key configured; using offline background fallback.');
  return localFallback();
}
