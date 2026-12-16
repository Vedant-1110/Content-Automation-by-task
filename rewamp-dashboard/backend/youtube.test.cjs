const { test } = require('node:test');
const assert = require('node:assert/strict');
const { uploadYouTubeVideo } = require('./dist/services/google-oauth.service');
const { creative } = require('./dist/services/youtube-creative');
test('private upload then thumbnails.set with new video ID', async () => {
  let calls = [];
  const mock = {
    videos: {
      insert: async (args) => {
        assert.equal(args.requestBody.status.privacyStatus, 'private');
        calls.push('video');
        return { data: { id: 'fake' } };
      },
    },
    thumbnails: {
      set: async (args) => {
        assert.equal(args.videoId, 'fake');
        calls.push('thumbnail');
      },
    },
  };
  const input = {
    privacyStatus: 'private',
    data: Buffer.from('fake'),
    thumbnail: Buffer.from('jpg'),
  };
  assert.equal(
    (await uploadYouTubeVideo(input, mock)).thumbnailStatus,
    'Applied',
  );
  assert.deepEqual(calls, ['video', 'thumbnail']);
  mock.thumbnails.set = async () => {
    throw Error('denied');
  };
  assert.match(
    (await uploadYouTubeVideo(input, mock)).thumbnailStatus,
    /failed/,
  );
  assert.equal(
    (await uploadYouTubeVideo({ ...input, thumbnail: undefined }, mock))
      .thumbnailStatus,
    'Skipped',
  );
});
test('Gemini and FLUX fixtures through real FFmpeg followed by outage', async (t) => {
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
  const mock = t.mock.method(global, 'fetch', async (url) =>
    url.includes('cloudflare')
      ? new Response(jpg)
      : Response.json({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      ideas: [1, 2, 3].map((i) => ({
                        headline: 'Test creative ' + i,
                        prompt: 'Detailed sample concept ' + i,
                      })),
                    }),
                  },
                ],
              },
            },
          ],
        }),
  );
  const brief = { script: 'script', topic: 'test' };
  const { ideas } = await creative('art', brief);
  assert.equal(ideas.length, 3);
  for (const idea of ideas) assert.match(idea.image, /^data:image\/jpeg/);
  mock.mock.mockImplementation(async () => {
    throw Error('offline');
  });
  assert.match(
    (await creative('art', brief, 1)).ideas[0].source,
    /Template fallback/,
  );
});
