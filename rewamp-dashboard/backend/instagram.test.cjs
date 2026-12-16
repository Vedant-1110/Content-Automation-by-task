const { test } = require('node:test');
const assert = require('node:assert/strict');
const { creative } = require('./dist/services/instagram-creative');
const {
  publishInstagramReel,
  postInstagramComment,
} = require('./dist/services/instagram.service');

test('Instagram creative: script from 1-3 reels, SEO, custom prompt art, outage fallback, and comment reply', async (t) => {
  const jpg = require('node:child_process').execFileSync(
    require('ffmpeg-static'),
    [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=640x480',
      '-frames:v',
      '1',
      '-c:v',
      'mjpeg',
      '-f',
      'image2pipe',
      '-',
    ],
  );

  process.env.GEMINI_API_KEY = 'fixture';
  process.env.CLOUDFLARE_API_TOKEN = 'fixture';
  process.env.CLOUDFLARE_ACCOUNT_ID = 'a'.repeat(32);

  const mock = t.mock.method(global, 'fetch', async (url, init) => {
    if (String(url).includes('cloudflare')) {
      return new Response(jpg);
    }
    const body = JSON.parse(String(init?.body || '{}'));
    const promptText = String(body?.contents?.[0]?.parts?.[0]?.text || '');

    let payload;
    if (promptText.includes('facebookCaption')) {
      payload = {
        titles: ['Hook 1', 'Hook 2', 'Hook 3', 'Hook 4', 'Hook 5'],
        caption: 'Save this 3-step workflow for your next Reel.',
        facebookCaption: 'Watch our 3-step workflow video.',
        hashtags: '#reels #creator #ai',
        keywords: 'ai tools, instagram growth, productivity',
        altText: 'Creator studio desk with neon lighting',
        firstComment: 'Which tip are you trying first?',
        audioTip: 'Upbeat lo-fi 105 BPM',
      };
    } else if (promptText.includes('replies')) {
      payload = {
        replies: ['Thanks so much!', 'Glad it helped!', 'Try step 2 next!'],
      };
    } else if (promptText.includes('headline, accent') || promptText.includes('custom thumbnail prompt')) {
      payload = {
        headline: '3 AI Tools Fast',
        accent: '#f472b6',
      };
    } else if (promptText.includes('ideas:[')) {
      payload = {
        ideas: [1, 2, 3].map((i) => ({
          headline: 'Reel Hook ' + i,
          prompt: 'Detailed studio concept ' + i,
          accent: '#ffdf32',
        })),
      };
    } else {
      payload = {
        script: '[00:00] Hook\nStop scrolling.\n\n[00:05] Value\nHere are 3 steps.',
      };
    }

    return Response.json({
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
    });
  });

  const refs = [
    { title: 'Reel 1', caption: 'Hook example 1', viewCount: 10000 },
    { title: 'Reel 2', caption: 'Hook example 2', viewCount: 25000 },
  ];

  const scriptRes = await creative('Generate', {
    topic: 'AI productivity',
    refs,
    trainedKeywords: ['ai tools', 'productivity'],
  });
  assert.match(scriptRes.script, /Hook/);

  const seoRes = await creative('SEO', {
    topic: 'AI productivity',
    script: scriptRes.script,
    trainedKeywords: ['ai tools'],
  });
  assert.equal(seoRes.titles.length, 5);
  assert.ok(seoRes.facebookCaption.length > 0);
  assert.ok(seoRes.firstComment.length > 0);

  const customArt = await creative('custom_art', {
    topic: 'AI productivity',
    customPrompt: 'Minimalist studio desk with pink rim light',
  });
  assert.equal(customArt.ideas.length, 1);
  assert.match(customArt.ideas[0].image, /^data:image\/jpeg/);
  assert.match(customArt.ideas[0].source, /Custom Prompt/);

  const threeArts = await creative('art', {
    topic: 'AI productivity',
    script: scriptRes.script,
  });
  assert.equal(threeArts.ideas.length, 3);
  for (const idea of threeArts.ideas) {
    assert.match(idea.image, /^data:image\/jpeg/);
  }

  const replyRes = await creative('suggest_reply', {
    reelCaption: seoRes.caption,
    viewerComment: 'What tool did you use?',
    viewerName: 'alex',
  });
  assert.equal(replyRes.replies.length, 3);

  mock.mock.mockImplementation(async () => {
    throw Error('offline');
  });
  const fallback = await creative(
    'art',
    { topic: 'AI productivity', script: scriptRes.script },
    1,
  );
  assert.match(fallback.ideas[0].source, /Template fallback/);
});

test('Instagram publish Reel with coverUrl and post comment via Graph API mock', async (t) => {
  process.env.INSTAGRAM_ACCOUNT_ID = '17841400000000000';
  process.env.INSTAGRAM_ACCESS_TOKEN = 'ig-test-token';

  const calls = [];
  t.mock.method(global, 'fetch', async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes('/media_publish')) {
      return Response.json({ id: 'ig_media_123' });
    }
    if (u.includes('/media?')) {
      assert.match(u, /cover_url=https/);
      return Response.json({ id: 'ig_creation_123' });
    }
    if (u.includes('fields=status_code')) {
      return Response.json({ status_code: 'FINISHED' });
    }
    if (u.includes('fields=permalink')) {
      return Response.json({ permalink: 'https://www.instagram.com/reel/abc/' });
    }
    if (u.includes('/ig_media_123/comments')) {
      return Response.json({ id: 'ig_comment_456' });
    }
    return Response.json({});
  });

  const published = await publishInstagramReel({
    videoUrl: 'https://res.cloudinary.com/demo/video/upload/reel.mp4',
    coverUrl: 'https://res.cloudinary.com/demo/image/upload/cover.jpg',
    caption: 'Test Reel #ai',
    shareToFeed: true,
  });

  assert.equal(published.mediaId, 'ig_media_123');
  assert.equal(published.permalink, 'https://www.instagram.com/reel/abc/');

  const comment = await postInstagramComment('ig_media_123', 'Pinned tip!');
  assert.equal(comment.id, 'ig_comment_456');
  assert.ok(calls.some((c) => c.includes('/media_publish')));
});
