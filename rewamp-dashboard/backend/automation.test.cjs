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

test('FFmpeg Short cover embed: embeds 9:16 cover on Frame 1 of Short video and normalizes YT thumbnail', async () => {
  const { execFileSync } = require('node:child_process');
  const ffmpeg = require('ffmpeg-static');
  const { embedCoverFrameInVideo, normalizeYouTubeThumbnail } = require('./dist/services/ffmpeg-media.service');

  const sampleVideo = execFileSync(ffmpeg, [
    '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'color=c=black:s=360x640:d=1:r=25',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-f', 'mp4', '-movflags', 'frag_keyframe+empty_moov', '-',
  ]);
  const sampleCover = execFileSync(ffmpeg, [
    '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'color=c=red:s=1080x1920',
    '-frames:v', '1', '-c:v', 'mjpeg', '-f', 'image2pipe', '-',
  ]);

  const embedded = await embedCoverFrameInVideo(sampleVideo, sampleCover, 0.3);
  assert.ok(Buffer.isBuffer(embedded) && embedded.length > 500);

  const normalized = await normalizeYouTubeThumbnail(sampleCover);
  assert.ok(Buffer.isBuffer(normalized) && normalized.length > 500 && normalized.length <= 2_000_000);
});

test('Reference analyzer: inspects YouTube watch URL via fileData and IG Reel MP4 via inlineData, preventing unrelated NicheBrief hijack', async (t) => {
  const prevGem = process.env.GEMINI_API_KEY;
  t.after(() => {
    process.env.GEMINI_API_KEY = prevGem;
  });
  process.env.GEMINI_API_KEY = 'real_key_for_analyzer_unit_test';

  const { analyzeSelectedReferences } = require('./dist/services/reference-analyzer.service');
  let sawYtFileUri = false;
  let sawIgVideoInline = false;

  t.mock.method(global, 'fetch', async (url, init) => {
    const u = String(url);
    if (u === 'https://cdn.example.com/viral-reel.mp4') {
      return new Response(Buffer.alloc(2048, 1), {
        status: 200,
        headers: { 'Content-Type': 'video/mp4' },
      });
    }
    const body = JSON.parse(String(init?.body || '{}'));
    const parts = body?.contents?.[0]?.parts || [];
    if (parts.some((p) => p?.fileData?.fileUri === 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')) {
      sawYtFileUri = true;
    }
    if (parts.some((p) => p?.inlineData?.mimeType === 'video/mp4')) {
      sawIgVideoInline = true;
    }
    if (parts.some((p) => typeof p?.text === 'string' && p.text.includes('Deconstruct this trending'))) {
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    actualContentSummary: 'Comedy negotiation ending on Feb 30th.',
                    openingHook: 'Dad demands monthly donation promise.',
                    viralFormula: 'Clever loophole punchline triggers replays.',
                    keyBeats: ['Setup', 'Negotiation', 'Feb 30 payoff'],
                    suggestedVisualScenes: 'Close-up smirk next to red-circled Feb 30 calendar.',
                    targetToneAndLanguage: 'Comedic sitcom delivery',
                  }),
                },
              ],
            },
          },
        ],
      });
    }
    const sentPromptText = String(parts[0]?.text || '');
    assert.doesNotMatch(sentPromptText, /Creators waste hours writing scripts manually/);
    return Response.json({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify({ script: '[00:00] Hook: Watch this clever February 30th trap!' }) }],
          },
        },
      ],
    });
  });

  const breakdowns = await analyzeSelectedReferences({
    refs: [
      { title: 'YT Viral Clip', platform: 'YouTube', url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' },
      { title: 'IG Viral Reel', platform: 'Instagram', videoUrl: 'https://cdn.example.com/viral-reel.mp4' },
    ],
  });
  assert.equal(sawYtFileUri, true);
  assert.equal(sawIgVideoInline, true);
  assert.equal(breakdowns.length, 2);
  assert.match(breakdowns[0].actualContentSummary, /Feb 30th/);

  const res = await generateAutomationScripts(
    scope,
    {
      action: 'Generate',
      targetPlatform: 'unified',
      brief: {
        topic: 'Comedy Clip',
        refs: [{ title: 'YT Viral Clip', platform: 'YouTube', url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' }],
      },
    },
    mockContextLoader
  );
  assert.match(res.script, /February 30th/);
});

test('FLUX.2-dev image service: sends native width/height + input_image_0 reference and surfaces quota warning cleanly', async (t) => {
  const { execFileSync } = require('node:child_process');
  const ffmpeg = require('ffmpeg-static');
  const jpg = execFileSync(ffmpeg, [
    '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x240',
    '-frames:v', '1', '-c:v', 'mjpeg', '-f', 'image2pipe', '-',
  ]);
  const { generateImageWithCloudflareFlux } = require('./dist/services/cloudflare-image.service');

  const prevAcc = process.env.CLOUDFLARE_ACCOUNT_ID;
  const prevTok = process.env.CLOUDFLARE_API_TOKEN;
  t.after(() => {
    process.env.CLOUDFLARE_ACCOUNT_ID = prevAcc;
    process.env.CLOUDFLARE_API_TOKEN = prevTok;
  });
  process.env.CLOUDFLARE_ACCOUNT_ID = 'b'.repeat(32);
  process.env.CLOUDFLARE_API_TOKEN = 'cf_test_token';

  let calledFlux2 = false;
  let hasMultipartForm = false;
  const m = t.mock.method(global, 'fetch', async (url, init) => {
    if (String(url).includes('flux-2-dev')) {
      calledFlux2 = true;
      hasMultipartForm = init?.body instanceof FormData;
      assert.equal(init.body.get('width'), '768');
      assert.equal(init.body.get('height'), '1344');
      assert.ok(init.body.get('input_image_0'));
    }
    return new Response(jpg, { status: 200 });
  });

  const outFile = require('node:path').join(require('node:os').tmpdir(), `flux2-test-${Date.now()}.jpg`);
  t.after(() => require('node:fs').rmSync(outFile, { force: true }));
  const res = await generateImageWithCloudflareFlux({
    prompt: 'Dramatic studio portrait with clean upper negative space',
    outPath: outFile,
    width: 768,
    height: 1344,
    referenceImageBuffer: jpg,
  });
  assert.equal(calledFlux2, true);
  assert.equal(hasMultipartForm, true);
  assert.ok(res.byteLength > 100);

  m.mock.mockImplementation(async () => new Response('{"errors":[{"code":4006,"message":"daily free allocation exceeded"}]}', { status: 429 }));
  await assert.rejects(
    () => generateImageWithCloudflareFlux({ prompt: 'Test prompt', outPath: outFile }),
    /quota (?:or credits )?exceeded/i
  );
});

test('FFmpeg video frame extractor & cover aspect normalizer: extracts frames and formats 16:9 ref into 9:16 cover', async () => {
  const { execFileSync } = require('node:child_process');
  const ffmpeg = require('ffmpeg-static');
  const { extractVideoFrames, normalizeCoverAspect } = require('./dist/services/ffmpeg-media.service');

  const sampleVideo = execFileSync(ffmpeg, [
    '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'color=c=blue:s=360x640:d=2:r=15',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-f', 'mp4', '-movflags', 'frag_keyframe+empty_moov', '-',
  ]);
  const frames = await extractVideoFrames(sampleVideo, '9:16');
  assert.ok(Array.isArray(frames) && frames.length >= 1);
  assert.match(frames[0], /^data:image\/jpeg;base64,/);

  const wideCover = execFileSync(ffmpeg, [
    '-loglevel', 'error',
    '-f', 'lavfi', '-i', 'color=c=green:s=1280x720',
    '-frames:v', '1', '-c:v', 'mjpeg', '-f', 'image2pipe', '-',
  ]);
  const verticalCover = await normalizeCoverAspect(wideCover, '9:16');
  assert.match(verticalCover, /^data:image\/jpeg;base64,/);
});

test('Thumbnail niche blueprints: detects Finance vs Entertainment niches and aligns 9:16 & 16:9 negative space slots', () => {
  const {
    detectNicheFromText,
    assembleNicheBlueprintPrompt,
    getPlacementForSlot,
  } = require('./dist/services/thumbnail-blueprints');

  assert.equal(
    detectNicheFromText('How a ₹500 SIP compounds into 1 Crore with Mutual Funds and Stock Market investing'),
    'finance'
  );
  assert.equal(
    detectNicheFromText('Shinchan funny cartoon drama episode where Mitsy caught him selling Action Kamen toys'),
    'entertainment'
  );

  const slot916Bold = getPlacementForSlot('9:16', 0);
  assert.match(slot916Bold.negativeSpace, /Upper-middle/i);

  const slot169Left = getPlacementForSlot('16:9', 0);
  assert.match(slot169Left.subjectPlacement, /right half/i);
  assert.match(slot169Left.negativeSpace, /Left 48%/i);

  const built = assembleNicheBlueprintPrompt({
    niche: 'finance',
    aspectRatio: '9:16',
    variantIndex: 0,
    subjectFocus: 'Indian finance creator',
    visualProof: 'glowing 3D ₹1 Crore compound chart',
    accentColorName: 'emerald green',
  });
  assert.match(built, /Authentic editorial photograph/i);
  assert.match(built, /glowing 3D ₹1 Crore compound chart/i);
  assert.match(built, /Indian finance creator/i);
  assert.doesNotMatch(built, /\[FORMAT|\[VISUAL PROOF|\[NEGATIVE SPACE|\[ACCENT COLOR/);
});
