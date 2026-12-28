const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  clearFacebookTrendsCache,
  fetchFacebookTrendsViaApify,
  normalizeFacebookVideos,
  scoreFacebookVideo,
} = require('./dist/services/facebook-trends.service');
const { generateFacebookScript } = require('./dist/services/facebook-creative');

test('Facebook trends: returns unconfigured when APIFY_API_TOKEN is missing', async () => {
  const prev = process.env.APIFY_API_TOKEN;
  delete process.env.APIFY_API_TOKEN;
  try {
    const res = await fetchFacebookTrendsViaApify({ query: '#finance', mode: 'top', format: 'videos' });
    assert.equal(res.ok, true);
    assert.equal(res.isLive, false);
    assert.equal(res.provider, 'unconfigured');
    assert.deepEqual(res.videos, []);
    assert.equal(res.hashtag, 'finance');
  } finally {
    if (prev !== undefined) process.env.APIFY_API_TOKEN = prev;
  }
});

test('Facebook trends: hashtag search filters videos, scores with shares, and caps at Top 10', async (t) => {
  clearFacebookTrendsCache();
  const prev = process.env.APIFY_API_TOKEN;
  const prevTdb = process.env.TRENDING_DATABASE_URL;
  process.env.APIFY_API_TOKEN = 'apify_test_token';
  delete process.env.TRENDING_DATABASE_URL;
  t.after(() => {
    if (prev === undefined) delete process.env.APIFY_API_TOKEN;
    else process.env.APIFY_API_TOKEN = prev;
    if (prevTdb === undefined) delete process.env.TRENDING_DATABASE_URL;
    else process.env.TRENDING_DATABASE_URL = prevTdb;
  });

  const calls = [];
  t.mock.method(global, 'fetch', async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body || '{}')) });

    const dataset = Array.from({ length: 12 }, (_, i) => ({
      postId: `vid_${i + 1}`,
      url: `https://www.facebook.com/reel/${1000 + i}`,
      text: `Video hook ${i + 1}\nSecond line`,
      likesCount: (i + 1) * 50,
      commentsCount: (i + 1) * 5,
      sharesCount: (i + 1) * 10,
      playCount: (i + 1) * 1000,
      thumbnailUrl: `https://cdn.example.com/thumb_${i + 1}.jpg`,
      pageName: `Creator ${i + 1}`,
      time: new Date(Date.UTC(2026, 11, 1 + i)).toISOString(),
    }));

    // Add a non-video image post with high likes that should be filtered out in 'videos' mode
    dataset.push({
      postId: 'photo_only',
      type: 'Photo',
      url: 'https://www.facebook.com/photo/999',
      text: 'Static photo post',
      likesCount: 999999,
      commentsCount: 100,
      sharesCount: 50,
      imageUrl: 'https://cdn.example.com/photo.jpg',
      pageName: 'Photo Page',
    });

    return Response.json(dataset);
  });

  try {
    const topRes = await fetchFacebookTrendsViaApify({
      query: '#marketing',
      mode: 'top',
      format: 'videos',
    });
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /apify~facebook-hashtag-scraper/);
    assert.deepEqual(calls[0].body.keywordList, ['digitalmarketing']);
    assert.equal(topRes.isLive, true);
    assert.equal(topRes.provider, 'apify');
    assert.equal(topRes.videos.length, 10);
    assert.equal(topRes.videos[0].id, 'vid_12');
    assert.equal(topRes.videos[0].trendScore, 100);
    assert.equal(topRes.videos[0].shareCount, 120);
    assert.equal(topRes.videos.some((v) => v.id === 'photo_only'), false);

    const allRes = await fetchFacebookTrendsViaApify({
      query: 'marketing',
      mode: 'top',
      format: 'all',
    });
    assert.equal(allRes.videos[0].id, 'photo_only');

    const recentRes = await fetchFacebookTrendsViaApify({
      query: 'tech',
      mode: 'recent',
      format: 'videos',
    });
    assert.equal(recentRes.videos[0].id, 'vid_12');
  } finally {
    if (prev === undefined) delete process.env.APIFY_API_TOKEN;
    else process.env.APIFY_API_TOKEN = prev;
  }
});

test('Facebook trends: handles real Apify GraphQL snake_case Video schema', async (t) => {
  clearFacebookTrendsCache();
  const prev = process.env.APIFY_API_TOKEN;
  process.env.APIFY_API_TOKEN = 'apify_test_token';

  t.mock.method(global, 'fetch', async () =>
    Response.json([
      {
        id: '605275822258874',
        hashtag: 'finance',
        __typename: 'Video',
        __isNode: 'Video',
        play_count: 1140959,
        video_owner: { name: 'Behindwoods Air News', id: '100063662185937' },
        permalink_url: 'https://www.facebook.com/behindwoodsairnews/videos/605275822258874/',
        canonical_uri_with_fallback:
          'https://www.facebook.com/behindwoodsairnews/videos/budget-secrets-explained/605275822258874/',
        preferred_thumbnail: { image: { uri: 'https://cdn.example.com/fb-thumb.jpg' } },
      },
    ]),
  );

  try {
    const res = await fetchFacebookTrendsViaApify({
      query: 'finance',
      mode: 'top',
      format: 'videos',
      bypassCache: true,
    });
    assert.equal(res.videos.length, 1);
    assert.equal(res.videos[0].id, '605275822258874');
    assert.equal(res.videos[0].viewCount, 1140959);
    assert.equal(res.videos[0].ownerUsername, 'Behindwoods Air News');
    assert.equal(
      res.videos[0].permalink,
      'https://www.facebook.com/behindwoodsairnews/videos/605275822258874/',
    );
    assert.equal(res.videos[0].thumbnailUrl, 'https://cdn.example.com/fb-thumb.jpg');
    assert.equal(res.videos[0].title, 'budget secrets explained');
    assert.equal(res.videos[0].trendScore, 100);
  } finally {
    if (prev === undefined) delete process.env.APIFY_API_TOKEN;
    else process.env.APIFY_API_TOKEN = prev;
  }
});

test('Facebook trends: Facebook URL uses apify~facebook-reels-scraper', async (t) => {
  clearFacebookTrendsCache();
  const prev = process.env.APIFY_API_TOKEN;
  process.env.APIFY_API_TOKEN = 'apify_test_token';

  const calls = [];
  t.mock.method(global, 'fetch', async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body || '{}')) });
    return Response.json([
      {
        reelUrl: 'https://www.facebook.com/reel/555',
        text: 'Page reel sample',
        playCount: 5000,
        likes: 200,
        comments: 15,
        shares: 25,
        author: { name: 'Demo Page' },
      },
    ]);
  });

  try {
    const res = await fetchFacebookTrendsViaApify({
      query: 'https://www.facebook.com/NASA',
      mode: 'top',
      format: 'videos',
      bypassCache: true,
    });
    assert.match(calls[0].url, /apify~facebook-reels-scraper/);
    assert.deepEqual(calls[0].body.startUrls, [{ url: 'https://www.facebook.com/NASA' }]);
    assert.equal(res.videos.length, 1);
    assert.equal(res.videos[0].mediaType, 'REELS');
    assert.equal(res.videos[0].ownerUsername, 'Demo Page');
  } finally {
    if (prev === undefined) delete process.env.APIFY_API_TOKEN;
    else process.env.APIFY_API_TOKEN = prev;
  }
});

test('Facebook creative: generateFacebookScript includes selected reference videos', async (t) => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'fixture_key';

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
                  hook: 'Stop scrolling!',
                  body: 'Here are 3 habits.',
                  cta: 'Comment below!',
                  postCaption: '3 habits to save 10 hours.',
                  hashtags: ['#ai', '#productivity', '#creators', '#workflow'],
                  thumbnailPrompt: 'Studio desk with glowing screen',
                  thumbnailHeadline: 'SAVE 10 HOURS',
                }),
              },
            ],
          },
        },
      ],
    });
  });

  try {
    const res = await generateFacebookScript({
      topic: 'AI productivity',
      refs: [
        {
          title: 'Top FB Video 1',
          caption: 'How I automate my week',
          viewCount: 50000,
          shareCount: 300,
          trendScore: 95,
        },
      ],
    });
    assert.match(sentPrompt, /Top FB Video 1/);
    assert.equal(res.thumbnailHeadline, 'SAVE 10 HOURS');
    assert.equal(scoreFacebookVideo(100, 10, 1000, 5), 255);
    assert.equal(normalizeFacebookVideos([]).length, 0);
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
  }
});
