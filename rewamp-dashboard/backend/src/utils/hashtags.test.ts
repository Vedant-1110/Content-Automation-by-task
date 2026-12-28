import assert from 'node:assert/strict';
import {
  normalizeHashtagList,
  formatHashtags,
  appendHashtagsToText,
} from './hashtags.js';

// Table-driven tests for formatHashtags
assert.equal(formatHashtags('business, startup'), '#business #startup');
assert.equal(formatHashtags('#business #startup'), '#business #startup');
assert.equal(formatHashtags('business, #startup'), '#business #startup');
assert.equal(formatHashtags(['business', 'startup']), '#business #startup');
assert.equal(formatHashtags('business growth, startup'), '#businessgrowth #startup');
assert.equal(formatHashtags('##business'), '#business');
assert.equal(formatHashtags('Business, business, #Business'), '#Business');
assert.equal(formatHashtags('#Finance, #Startup'), '#Finance #Startup');
assert.equal(formatHashtags(['વ્યવસાય', 'ગુજરાતી']), '#વ્યવસાય #ગુજરાતી');
assert.equal(formatHashtags(''), '');
assert.equal(formatHashtags(null), '');
assert.equal(formatHashtags(undefined), '');
assert.deepEqual(normalizeHashtagList([]), []);

// Idempotency
const once = formatHashtags('entrepreneurship, businessgrowth, startup');
assert.equal(formatHashtags(once), once);

// Duplicate prevention in descriptions
const merged = appendHashtagsToText(
  'Here are five tips to grow your business. #business',
  'business, startup'
);
assert.equal(
  merged,
  'Here are five tips to grow your business. #business\n\n#startup'
);

// Empty hashtags leave description untouched
assert.equal(appendHashtagsToText('Hello world', []), 'Hello world');
assert.equal(appendHashtagsToText('', ['startup']), '#startup');

console.log('All hashtag utility tests passed!');
