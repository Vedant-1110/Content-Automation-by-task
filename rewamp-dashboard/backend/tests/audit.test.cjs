const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const tsxRegister = (() => {
  try {
    return require('tsx/cjs/api');
  } catch {
    return null;
  }
})();

if (tsxRegister && typeof tsxRegister.register === 'function') {
  tsxRegister.register();
}

const { signToken } = require('../dist/middleware/auth');
const jwt = require('jsonwebtoken');
const {
  normalizeLanguageCode,
  buildLanguageBalanceGuidance,
  validateOutputLanguage,
  validateScriptQuality,
} = require('../dist/services/script-quality.service');
const {
  countSpokenWords,
  getTargetWordCount,
  estimateDurationSeconds,
  synchronizeScriptTimestamps,
} = require('../dist/services/script-duration.service');
const {
  generateAutomationScripts,
} = require('../dist/services/automation-creative.service');
const {
  generateNicheThumbnailPlan,
  assembleNicheBlueprintPrompt,
} = require('../dist/services/thumbnail-blueprints');
const {
  generateThumbnailWithFfmpeg,
  getMediaRootDir,
} = require('../dist/services/ffmpeg-media.service');
const {
  searchYouTubeTrends,
  rankTrendVideos,
} = require('../dist/services/youtube.service');
const { filterDedupeAndRankIdeas } = require('../dist/services/idea-ranking.service');
const { summarizePublishFailure } = require('../dist/routes/automation-workspace');
const { verifyMetaWebhookSignature } = require('../dist/services/comment-to-dm.service');

// ---------------------------------------------------------------------------
// 1. Authentication & JWT Role Integrity
// ---------------------------------------------------------------------------
test('Auth JWT tokens encode userId + role and reject tampered signatures', () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'audit-test-jwt-secret-key';
  const token = signToken({ userId: 'usr_audit_1', role: 'APPROVER' });
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  assert.equal(decoded.userId, 'usr_audit_1');
  assert.equal(decoded.role, 'APPROVER');
  assert.throws(() => jwt.verify(token + 'x', process.env.JWT_SECRET));
});

// ---------------------------------------------------------------------------
// 2. Language Normalization & Gujarati Validation (Including Devanagari Drift Repair)
// ---------------------------------------------------------------------------
test('Script language validation detects Gujarati script, Roman Gujarati, and catches Devanagari/Hindi drift', () => {
  assert.equal(normalizeLanguageCode('English'), 'en');
  assert.equal(normalizeLanguageCode('Gujarati'), 'gu');
  assert.equal(normalizeLanguageCode('ગુજરાતી'), 'gu');
  assert.equal(normalizeLanguageCode('Roman Gujarati'), 'gu-Latn');
  assert.equal(normalizeLanguageCode('Gujarati', 'roman'), 'gu-Latn');
  assert.equal(normalizeLanguageCode('Hinglish'), 'hinglish');

  const validGujarati =
    'શું તમે ક્યારેય વિચાર્યું છે કે માત્ર ₹500 ની માસિક SIP થી પણ લાંબા ગાળે મોટું ફંડ કેવી રીતે બની શકે છે? ચાલો આજે સરળ ગુજરાતીમાં સમજીએ કે કમ્પાઉન્ડિંગ કેવી રીતે કામ કરે છે.';
  assert.equal(validateOutputLanguage(validGujarati, 'gu').valid, true);

  const hindiDrift =
    'क्या आपने कभी सोचा है कि सिर्फ 500 रुपये की एसआईपी से भी आपका बड़ा फंड बन सकता है? चलिए आज विस्तार से समझते हैं कि यह कैसे काम करता है।';
  const driftRes = validateOutputLanguage(hindiDrift, 'gu');
  assert.equal(driftRes.valid, false);
  assert.match(driftRes.reason, /Devanagari\/Hindi/i);

  const validRomanGujarati =
    'Shu tame kyarey vicharyu chhe ke dar mahine paisa kem bachta nathi? Aaje aapne e j samajshu ane saral upay joishu.';
  assert.equal(validateOutputLanguage(validRomanGujarati, 'gu-Latn').valid, true);

  const romanHindiDrift =
    'Kya aapne kabhi socha hai ki aapka paisa kyu nahi bachta hai aur aapko kya karna chahiye?';
  assert.equal(validateOutputLanguage(romanHindiDrift, 'gu-Latn').valid, false);

  const englishWithHinglish = 'Here is what you should do, bhai, aapko ye zaroor dekhna chahiye.';
  assert.equal(validateOutputLanguage(englishWithHinglish, 'en').valid, false);

  assert.match(buildLanguageBalanceGuidance('Gujarati'), /ગુજરાતી લિપિ/);
});

test('Script generator overrides saved Hindi preferences with explicit Gujarati and repairs Devanagari drift cleanly', async (t) => {
  process.env.GEMINI_API_KEY = 'fixture_audit_key';
  let callCount = 0;
  let capturedPrompts = [];

  t.mock.method(global, 'fetch', async (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}'));
    const prompt = String(body?.contents?.[0]?.parts?.[0]?.text || '');
    capturedPrompts.push(prompt);
    callCount++;

    if (callCount === 1) {
      // First Gemini call mistakenly outputs Hindi Devanagari
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    script:
                      '[00:00] Hook\nक्या आपने कभी सोचा है कि सिर्फ 500 रुपये की SIP से कितना पैसा बन सकता है? आइए जानते हैं।',
                  }),
                },
              ],
            },
          },
        ],
      });
    }

    // Second (language repair) call outputs clean Gujarati matching target ~1 min duration
    const guWords =
      '[00:00] Hook\n[VISUAL: Creator smiling near notebook]\n' +
      'શું તમે જાણો છો કે માત્ર ₹500 ની માસિક SIP તમારા ભવિષ્યને કેવી રીતે બદલી શકે છે? ' +
      'એક છોકરો હંમેશા નવું શીખવા, YouTube ચેનલ શરૂ કરવા અને ફિટ થવા માંગતો હતો, પણ દરરોજ કહેતો કે હું કાલે શરૂ કરીશ. ' +
      'મહિનાઓ વીતી ગયા અને કંઈ બદલાયું નહીં, પરંતુ એક દિવસ તેને સમજાયું કે તેની સૌથી મોટી દુશ્મન નિષ્ફળતા નહીં પણ આળસ અને વિલંબ હતો. ' +
      'જો તમે પણ દરરોજ કાલ પર ટાળો છો, તો આજે જ એક નાનું પગલું ભરો અને નિયમિતતા અપનાવો. ' +
      'દર મહિને નાની શરૂઆત લાંબા ગાળે મોટો ફરક લાવે છે, કારણ કે સમય અને શિસ્ત બંને સાથે મળીને પરિણામ આપે છે. ' +
      'ચાલો આ આદતને આજથી જ અમલમાં મૂકીએ અને નવા લક્ષ્યો પૂરા કરીએ. ' +
      'તમે કયા વિષય પર આજે શરૂઆત કરવાના છો તે નીચે કમેન્ટમાં ચોક્કસ જણાવો.';
    return Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ script: guWords }) }] } }],
    });
  });

  const ctxLoader = async () => ({
    brand: { brandName: 'MoneyLab', primaryColor: '#4f46e5', secondaryColor: '#0f172a', fontFamily: 'Inter', voice: 'Friendly' },
    preferences: { contentLanguages: ['Hindi'], languages: ['Hindi'], mainNiche: 'Personal Finance' },
    topics: { interests: ['investing'] },
    nicheBrief: { category: 'Finance', painPoint: 'Procrastination in starting SIP', persona: 'Young earners', positioningStatement: 'Simple guidance', pillars: [] },
  });

  const res = await generateAutomationScripts(
    { userId: 'u_1', workspaceId: 'ws_1' },
    {
      action: 'Generate',
      targetPlatform: 'unified',
      brief: {
        topic: 'SIP and Overcoming Procrastination',
        niche: 'Personal Finance',
        language: 'Gujarati',
        durationSeconds: 60,
        personalization: {
          personalAngle: 'A boy always wanted to learn, start a YouTube channel, get fit, and kept saying I will start tomorrow until he realized procrastination was his biggest enemy.',
        },
      },
    },
    ctxLoader
  );

  assert.equal(res.detectedLanguage, 'Gujarati');
  assert.equal(validateOutputLanguage(res.script, 'gu').valid, true);
  assert.match(capturedPrompts[0], /Gujarati/);
  assert.doesNotMatch(capturedPrompts[0], /contentLanguages/);
  assert.match(capturedPrompts[0], /procrastination/i);
  assert.ok(callCount >= 2, 'Expected language correction call after Devanagari drift');
  assert.ok(res.spokenWords > 50);
  assert.ok(res.estimatedDurationSeconds > 20);
});

// ---------------------------------------------------------------------------
// 3. Spoken-Word Duration Calculation & Unicode Timestamps
// ---------------------------------------------------------------------------
test('Duration calculator excludes cues & Unicode headings, counts Gujarati words accurately, and syncs timestamps', () => {
  const guScript = [
    '**[00:00] પરિચય (Hook)**',
    '[VISUAL: Show SIP chart on screen]',
    'Narrator: માત્ર ₹500 થી રોકાણ કેવી રીતે શરૂ કરવું તે આજે આપણે શીખીશું.',
    '',
    '**[01:30] મુખ્ય ભાગ (Main)**',
    '(pause 2s)',
    'દર મહિને નિયમિત બચત કરવાથી કમ્પાઉન્ડિંગનો પૂરો ફાયદો મળે છે અને ભવિષ્ય સુરક્ષિત બને છે.',
  ].join('\n');

  const count = countSpokenWords(guScript);
  assert.ok(count >= 24 && count <= 30, `Expected 24-30 spoken words, got ${count}`);

  assert.ok(getTargetWordCount(60, 'English') >= 130);
  assert.ok(getTargetWordCount(600, 'English') >= 1300);
  assert.ok(getTargetWordCount(900, 'English') >= 1950);
  assert.ok(estimateDurationSeconds(140, 'English') === 60);

  const synced = synchronizeScriptTimestamps(guScript, 'Gujarati');
  assert.match(synced, /\[00:00\]/);
  assert.doesNotMatch(synced, /\[01:30\]/); // Replaced stale [01:30] with actual spoken timing (~[00:07])
});

test('Script quality checker detects robotic filler and cliché openers', () => {
  const bad = validateScriptQuality("Have you ever wondered? Let's dive right in to today's fast-paced world.", 'Finance');
  assert.equal(bad.passed, false);
  assert.ok(bad.issues.length >= 2);
});

// ---------------------------------------------------------------------------
// 4. Thumbnail Prompts, 3 Headline Options & Unicode Gujarati/Hindi FFmpeg Rendering
// ---------------------------------------------------------------------------
test('Thumbnail generator produces 3 distinct target-language headlines, art direction, and realistic photography prompt', async (t) => {
  process.env.GEMINI_API_KEY = 'fixture_audit_key';
  t.mock.method(global, 'fetch', async () =>
    Response.json({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  niche: 'finance',
                  accentHex: '#15803D',
                  headline: {
                    primary: 'માત્ર ₹500 થી SIP!',
                    alternative: 'રોજના ₹17 બચાવો',
                    placement: 'Top uncluttered dark margin',
                    contrastStyle: 'Bold white text with amber highlight over dark gradient',
                  },
                  headlineOptions: [
                    'માત્ર ₹500 થી SIP!',
                    'રોજના ₹17 બચાવો',
                    'આ ભૂલ ટાળો',
                  ],
                  finalPrompt:
                    'Candid editorial photograph in natural morning window daylight of an Indian young professional sitting at a real oak wooden desk with a paper notebook and real rupee coins, authentic thoughtful expression, natural skin pores, wearing a plain olive shirt, clean dark top negative space reserved for typography, realistic shadows and shallow depth of field, 16:9 horizontal framing with safe outer padding, no gibberish text.',
                  compactPrompt: 'Indian creator at desk with notebook and rupee coins, natural window light, dark upper space, no text',
                }),
              },
            ],
          },
        },
      ],
    })
  );

  const plan = await generateNicheThumbnailPlan({
    topic: 'માત્ર ₹500 થી Mutual Fund માં SIP કેવી રીતે શરૂ કરવી?',
    language: 'Gujarati',
    script: 'આજે આપણે શીખીશું કે દર મહિને માત્ર ₹500 થી SIP કેવી રીતે શરૂ કરી શકાય.',
    refsText: '[]',
    aspectRatio: '16:9',
    variantCount: 1,
    hasUserFacePhoto: false,
  });

  assert.equal(plan.headlineOptions.length, 3);
  assert.match(plan.headlineOptions[0], /[\u0A80-\u0AFF]/);
  assert.doesNotMatch(plan.ideas[0].prompt, /\b(8k|cyberpunk|hologram|neon rim light)\b/i);

  const built = assembleNicheBlueprintPrompt({
    niche: 'finance',
    aspectRatio: '9:16',
    variantIndex: 0,
    subjectFocus: 'young Indian investor checking mutual fund passbook at wooden desk',
    visualProof: 'physical notebook with handwritten ₹500 SIP calculation',
  });
  assert.doesNotMatch(built, /\[FORMAT|\[VISUAL PROOF|\[NEGATIVE SPACE/);
});

test('FFmpeg server thumbnail renderer renders Gujarati & Devanagari Unicode text cleanly into PNG via Nirmala/textfile', async () => {
  const pkgId = `audit-thumb-test-${Date.now()}`;
  const outDir = path.join(getMediaRootDir(), pkgId);
  fs.rmSync(outDir, { recursive: true, force: true });

  // Clear Cloudflare creds temporarily so fallback solid backdrop exercises pure FFmpeg Unicode textfile rendering
  const prevAcc = process.env.CLOUDFLARE_ACCOUNT_ID;
  const prevTok = process.env.CLOUDFLARE_API_TOKEN;
  delete process.env.CLOUDFLARE_ACCOUNT_ID;
  delete process.env.CLOUDFLARE_API_TOKEN;

  try {
    const rendered = await generateThumbnailWithFfmpeg({
      packageId: pkgId,
      headline: 'માત્ર ₹500 થી SIP · हिंदी',
      brandName: 'RewampAI',
      width: 1280,
      height: 720,
    });
    assert.ok(fs.existsSync(rendered.filePath), 'Expected rendered PNG to exist');
    const buf = fs.readFileSync(rendered.filePath);
    assert.ok(buf.length > 3000, `Expected non-empty rendered PNG (>3KB), got ${buf.length}`);
    assert.equal(buf[0], 0x89);
    assert.equal(buf[1], 0x50);
    assert.equal(buf[2], 0x4e);
    assert.equal(buf[3], 0x47);
  } finally {
    if (prevAcc !== undefined) process.env.CLOUDFLARE_ACCOUNT_ID = prevAcc;
    if (prevTok !== undefined) process.env.CLOUDFLARE_API_TOKEN = prevTok;
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 5. YouTube Data Parsing, Missing Stats vs Genuine Zero, Country Filtering & Error Sanitization
// ---------------------------------------------------------------------------
test('YouTube trend search distinguishes missing/disabled stats as null (not 0), filters mismatched countries, and sanitizes errors', async () => {
  const prevKey = process.env.YOUTUBE_API_KEY;
  process.env.YOUTUBE_API_KEY = 'AIza_SUPER_SECRET_TEST_KEY';

  try {
    // 1. Live invalid key call sanitizes error cleanly without leaking API key
    await assert.rejects(
      () => searchYouTubeTrends({ query: 'inflation', regionCode: 'US', maxResults: 3 }),
      (err) => {
        assert.ok(err instanceof Error);
        assert.doesNotMatch(err.message, /AIza_SUPER_SECRET_TEST_KEY/);
        return true;
      }
    );

    // 2. Mocked YouTube Data API v3 client verifies stats parsing & country filtering
    const mockYtClient = {
      search: {
        list: async () => ({
          data: {
            items: [
              { id: { videoId: 'vid_us_disabled' }, snippet: { title: 'US Inflation Explained' } },
              { id: { videoId: 'vid_in_mismatch' }, snippet: { title: 'India Stock Market' } },
              { id: { videoId: 'vid_us_zero_likes' }, snippet: { title: 'US Market Open' } },
            ],
          },
        }),
      },
      videos: {
        list: async () => ({
          data: {
            items: [
              {
                id: 'vid_us_disabled',
                snippet: {
                  title: 'US Inflation Explained',
                  channelTitle: 'US Econ Desk',
                  channelId: 'ch_us_1',
                  publishedAt: new Date(Date.now() - 86_400_000).toISOString(),
                  thumbnails: { high: { url: 'https://i.ytimg.com/vi/a/hqdefault.jpg' } },
                },
                statistics: { viewCount: '45000' },
                contentDetails: { duration: 'PT8M10S' },
              },
              {
                id: 'vid_in_mismatch',
                snippet: {
                  title: 'India Stock Market',
                  channelTitle: 'Mumbai Finance',
                  channelId: 'ch_in_1',
                  publishedAt: new Date(Date.now() - 86_400_000).toISOString(),
                  thumbnails: { high: { url: 'https://i.ytimg.com/vi/b/hqdefault.jpg' } },
                },
                statistics: { viewCount: '900000', likeCount: '25000', commentCount: '1200' },
                contentDetails: { duration: 'PT10M' },
              },
              {
                id: 'vid_us_zero_likes',
                snippet: {
                  title: 'US Market Open',
                  channelTitle: 'NY Live',
                  channelId: 'ch_us_2',
                  publishedAt: new Date(Date.now() - 86_400_000).toISOString(),
                  thumbnails: { high: { url: 'https://i.ytimg.com/vi/c/hqdefault.jpg' } },
                },
                statistics: { viewCount: '15000', likeCount: '0', commentCount: '12' },
                contentDetails: { duration: 'PT5M' },
              },
            ],
          },
        }),
      },
      channels: {
        list: async () => ({
          data: {
            items: [
              { id: 'ch_us_1', snippet: { country: 'US', thumbnails: { default: { url: 'https://yt.ggpht.com/1' } } } },
              { id: 'ch_in_1', snippet: { country: 'IN', thumbnails: { default: { url: 'https://yt.ggpht.com/2' } } } },
              { id: 'ch_us_2', snippet: { country: 'US', thumbnails: { default: { url: 'https://yt.ggpht.com/3' } } } },
            ],
          },
        }),
      },
    };

    const results = await searchYouTubeTrends({
      query: 'inflation',
      regionCode: 'US',
      strictCountry: true,
      maxResults: 10,
      ytClient: mockYtClient,
    });

    // Strict US filter must exclude Indian channel even with 900k views
    assert.equal(results.length, 2);
    assert.equal(results.some((r) => r.id === 'vid_in_mismatch'), false);

    const disabledCommentsVideo = results.find((r) => r.id === 'vid_us_disabled');
    assert.equal(disabledCommentsVideo.viewCount, 45000);
    assert.equal(disabledCommentsVideo.likeCount, null, 'Hidden likes must be null, NOT 0');
    assert.equal(disabledCommentsVideo.commentCount, null, 'Disabled comments must be null, NOT 0');
    assert.equal(disabledCommentsVideo.engagementRate, null, 'Engagement unavailable when both likes & comments missing');

    const zeroLikesVideo = results.find((r) => r.id === 'vid_us_zero_likes');
    assert.equal(zeroLikesVideo.likeCount, 0, 'Genuine zero likes must remain 0');
    assert.equal(zeroLikesVideo.commentCount, 12);
  } finally {
    if (prevKey === undefined) delete process.env.YOUTUBE_API_KEY;
    else process.env.YOUTUBE_API_KEY = prevKey;
  }

  // Ranking sanity check: real low-view zero-engagement video cannot outrank high-performing video
  const rankedPool = filterDedupeAndRankIdeas({
    candidates: [
      { id: 'v_dup', title: 'Top Finance Guide', viewCount: 250000, likeCount: 12000, commentCount: 400, publishedAt: new Date(Date.now() - 3 * 86_400_000).toISOString() },
      { id: 'v_dup', title: 'Top Finance Guide', viewCount: 250000, likeCount: 12000, commentCount: 400, publishedAt: new Date(Date.now() - 3 * 86_400_000).toISOString() },
      { id: 'v_noise', title: 'Top Finance Guide Test', viewCount: 120, likeCount: 0, commentCount: 0, publishedAt: new Date(Date.now() - 3 * 86_400_000).toISOString() },
      { id: 'v_deleted', title: 'Deleted video', viewCount: 5000, likeCount: 100, commentCount: 10, publishedAt: new Date().toISOString() },
    ],
    relevanceScorer: () => 0.9,
  });
  assert.equal(rankedPool.length, 2); // Deleted video & duplicate ID dropped
  assert.equal(rankedPool[0].id, 'v_dup');
  assert.ok(rankedPool[1].trendScore <= 35, 'Low-view zero-engagement video must be capped <= 35');

  // Verify rankTrendVideos supports null stats safely
  const scoredDirect = rankTrendVideos([
    {
      id: 'x1',
      title: 'Test',
      channelTitle: 'Ch',
      publishedAt: new Date().toISOString(),
      thumbnailUrl: null,
      viewCount: 1000,
      likeCount: null,
      commentCount: null,
      duration: 'PT1M',
      url: 'https://youtube.com/watch?v=x1',
    },
  ]);
  assert.equal(scoredDirect[0].likeCount, null);
  assert.equal(scoredDirect[0].engagementRate, null);
});

// ---------------------------------------------------------------------------
// 6. Publishing Helpers & Webhook Signature Security
// ---------------------------------------------------------------------------
test('Publish partial-failure summary & Meta webhook HMAC signature verification work accurately', () => {
  const partialSummary = summarizePublishFailure({
    youtube: { status: 'success', externalId: 'yt_123' },
    instagram: { status: 'failed', error: 'Token expired. Please reconnect.' },
  });
  assert.equal(partialSummary, 'INSTAGRAM: Token expired. Please reconnect.');

  const payload = JSON.stringify({ object: 'instagram', entry: [{ id: '123' }] });
  const secret = 'meta_test_secret_123';
  const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(payload).digest('hex');
  assert.equal(verifyMetaWebhookSignature(payload, sig, secret), true);
  assert.equal(verifyMetaWebhookSignature(payload, 'sha256=badhex', secret), false);
});
