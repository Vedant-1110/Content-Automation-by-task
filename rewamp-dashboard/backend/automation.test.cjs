const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  generateAutomationScripts,
  generateAutomationMetadata,
  generateAutomationThumbnail,
} = require('./dist/services/automation-creative.service');

const scope = { userId: 'user_test', workspaceId: 'ws_test' };

const mockContextLoader = async () => ({
  brand: {
    brandName: 'CreatorLab',
    primaryColor: '#4f46e5',
    secondaryColor: '#0f172a',
    fontFamily: 'Inter',
    voice: 'Practical & Energetic',
  },
  preferences: { mainNiche: 'AI Productivity', contentLanguages: ['English'] },
  topics: { interests: ['ai_tools'] },
  nicheBrief: {
    version: 2,
    category: 'AI Productivity',
    painPoint: 'Creators waste hours writing scripts manually',
    persona: 'Solo YouTubers and short-form founders',
    positioningStatement: 'Actionable 5-minute AI workflows tested live',
    pillars: [
      { name: 'AI Tools', description: 'Hands-on tool demos', targetSharePercent: 50 },
      { name: 'Automation', description: 'End-to-end workflows', targetSharePercent: 50 },
    ],
  },
});

test('Automation creative: generates 3 platform final scripts grounded in Niche Brief', async (t) => {
  process.env.GEMINI_API_KEY = 'fixture_gemini_key';

  let sentPrompt = '';
  t.mock.method(global, 'fetch', async (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}'));
    sentPrompt = String(body?.contents?.[0]?.parts?.[0]?.text || '');
    return Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  script: '[00:00] Master Hook\nMaster script body.',
                  youtubeScript: '[00:00] YT Hook\nYouTube detailed chapters & subscribe CTA.',
                  instagramScript: '[00:00] IG 2s Hook\nFast Reel pacing & save CTA.',
                  facebookScript: '[00:00] FB Story Hook\nRelatable Facebook story & share CTA.',
                }),
              },
            ],
          },
        },
      ],
    });
  });

  const res = await generateAutomationScripts(
    scope,
    {
      action: 'Generate',
      targetPlatform: 'all',
      brief: { topic: 'AI Workflow', selectedPillar: 'Automation' },
    },
    mockContextLoader
  );

  assert.match(sentPrompt, /Creators waste hours writing scripts manually/);
  assert.match(sentPrompt, /Automation/);
  assert.match(res.youtubeScript, /YT Hook/);
  assert.match(res.instagramScript, /IG 2s Hook/);
  assert.match(res.facebookScript, /FB Story Hook/);
});

test('Automation creative: generates YouTube, Instagram, and Facebook metadata', async (t) => {
  process.env.GEMINI_API_KEY = 'fixture_gemini_key';

  t.mock.method(global, 'fetch', async () =>
    Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  titles: ['Hook Title 1', 'Hook Title 2', 'Hook Title 3'],
                  youtubeTitle: '3 AI Automations That Save 10 Hours',
                  youtubeDescription: 'Full YouTube description with chapters.',
                  youtubeTags: 'ai, automation, productivity',
                  instagramCaption: 'Save this 3-step Reel workflow!',
                  instagramHashtags: '#ai #reels #productivity',
                  instagramFirstComment: 'Which step will you try first?',
                  facebookTitle: 'How Creators Automate Content in 5 Mins',
                  facebookDescription: 'Watch how this workflow replaces 10 hours of editing.',
                  facebookHashtags: '#automation #facebookvideo',
                }),
              },
            ],
          },
        },
      ],
    })
  );

  const meta = await generateAutomationMetadata(
    scope,
    {
      topic: 'AI Workflow',
      youtubeScript: 'YT script',
      instagramScript: 'IG script',
      facebookScript: 'FB script',
    },
    mockContextLoader
  );

  assert.equal(meta.titles.length, 3);
  assert.equal(meta.facebookTitle, 'How Creators Automate Content in 5 Mins');
  assert.match(meta.instagramHashtags, /#reels/);
});

test('Automation creative: custom thumbnail prompt + reference image works with Gemini/FLUX fallback', async (t) => {
  const jpg = require('node:child_process').execFileSync(
    require('ffmpeg-static'),
    [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=320x180',
      '-frames:v',
      '1',
      '-c:v',
      'mjpeg',
      '-f',
      'image2pipe',
      '-',
    ]
  );

  process.env.GEMINI_API_KEY = 'fixture_gemini_key';
  process.env.CLOUDFLARE_API_TOKEN = 'fixture_cf_token';
  process.env.CLOUDFLARE_ACCOUNT_ID = 'a'.repeat(32);

  let sawInlineImage = false;
  let sawFlux = false;

  t.mock.method(global, 'fetch', async (url, init) => {
    const u = String(url);
    if (u.includes('cloudflare')) {
      sawFlux = true;
      return new Response(jpg);
    }
    const body = JSON.parse(String(init?.body || '{}'));
    const parts = body?.contents?.[0]?.parts || [];
    if (parts.some((p) => p.inlineData?.data)) {
      sawInlineImage = true;
    }
    if (body?.generationConfig?.responseModalities?.includes('IMAGE')) {
      return new Response('quota exceeded', { status: 429 });
    }
    if (String(parts[0]?.text || '').includes('headline')) {
      return Response.json({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify({ headline: 'AI WORKFLOW SECRET', accent: '#22d3ee' }) }],
            },
          },
        ],
      });
    }
    return Response.json({
      candidates: [
        {
          content: {
            parts: [{ text: 'Studio desk with glowing blue laptop and dramatic neon rim light' }],
          },
        },
      ],
    });
  });

  const sampleRef = `data:image/jpeg;base64,${jpg.toString('base64')}`;
  const res = await generateAutomationThumbnail(
    scope,
    {
      mode: 'custom',
      prompt: 'Make a bold YouTube thumbnail using this reference desk setup',
      referenceImage: sampleRef,
      aspectRatio: '16:9',
      brief: { topic: 'AI Workflow' },
    },
    mockContextLoader
  );

  assert.equal(sawInlineImage, true);
  assert.equal(sawFlux, true);
  assert.equal(res.ideas.length, 1);
  assert.match(res.ideas[0].image, /^data:image\/jpeg;base64,/);
  assert.match(res.ideas[0].source, /Reference/);
});

test('Automation publish helpers: handles URL/base64 covers, failure summaries, and IG token hosts', () => {
  const { extractBase64Image, summarizePublishFailure } = require('./dist/routes/automation-workspace');
  const { getInstagramGraphBase } = require('./dist/services/instagram.service');

  const urlCover = extractBase64Image('https://res.cloudinary.com/demo/image/upload/sample.jpg');
  assert.equal(urlCover.coverUrl, 'https://res.cloudinary.com/demo/image/upload/sample.jpg');
  assert.equal(urlCover.coverDataUri, undefined);
  assert.equal(urlCover.buffer, undefined);

  const dataUriCover = extractBase64Image('data:image/jpeg;base64,/9j/4AAQ');
  assert.equal(dataUriCover.coverDataUri, 'data:image/jpeg;base64,/9j/4AAQ');
  assert.ok(Buffer.isBuffer(dataUriCover.buffer));

  const summary = summarizePublishFailure({
    youtube: { status: 'failed', error: 'Account is not OAuth-authorized.' },
    facebook: { status: 'failed', error: 'Facebook Page required.' },
  });
  assert.match(summary, /YOUTUBE: Account is not OAuth-authorized\./);
  assert.match(summary, /FACEBOOK: Facebook Page required\./);

  assert.equal(getInstagramGraphBase('IGAA_test_token'), 'https://graph.instagram.com/v21.0');
  assert.equal(getInstagramGraphBase('EAAl_test_token'), 'https://graph.facebook.com/v21.0');
});

test('Automation creative: unified single script + script_prompt drafts thumbnail prompt from Final Script', async (t) => {
  process.env.GEMINI_API_KEY = 'fixture_gemini_key';

  let calls = 0;
  t.mock.method(global, 'fetch', async () => {
    calls++;
    if (calls === 1) {
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    script: '[00:00] Hook: Stop using 5 apps.\n[00:15] Show glowing dashboard and coffee mug on desk.',
                  }),
                },
              ],
            },
          },
        ],
      });
    }
    return Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  headline: 'STOP USING 5 APPS',
                  prompt: 'Wide close-up of a glowing analytics dashboard beside a matte black coffee mug on a tidy studio desk, neon rim light, space left for bold text',
                }),
              },
            ],
          },
        },
      ],
    });
  });

  const unified = await generateAutomationScripts(
    scope,
    { action: 'Generate', targetPlatform: 'unified', brief: { topic: 'Single Workflow' } },
    mockContextLoader
  );
  assert.match(unified.script, /glowing dashboard/);
  assert.equal(unified.youtubeScript, unified.script);
  assert.equal(unified.instagramScript, unified.script);
  assert.equal(unified.facebookScript, unified.script);

  const drafted = await generateAutomationThumbnail(
    scope,
    {
      mode: 'script_prompt',
      aspectRatio: '16:9',
      brief: { topic: 'Single Workflow', script: unified.script },
    },
    mockContextLoader
  );
  assert.match(drafted.prompt, /dashboard/i);
  assert.equal(drafted.headline, 'STOP USING 5 APPS');
});
