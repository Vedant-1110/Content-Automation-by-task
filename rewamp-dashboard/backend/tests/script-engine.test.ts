import test from 'node:test';
import assert from 'node:assert/strict';
import {
  synchronizeScriptTimestamps,
  estimateDurationSeconds,
  countSpokenWords,
} from '../src/services/script-duration.service.js';
import {
  buildDurationStrategyGuidance,
  buildLanguageBalanceGuidance,
  validateOutputLanguage,
  validateScriptQuality,
} from '../src/services/script-quality.service.js';

function extractTimestampSeconds(script: string): number[] {
  const matches = [...script.matchAll(/\[(\d{2}):(\d{2})\]/g)];
  return matches.map((m) => Number(m[1]) * 60 + Number(m[2]));
}

test('60-second script timestamps never exceed 60 seconds even when spoken words run slightly long', () => {
  const sixtySecDraft = [
    '[00:00] Hook',
    'Stop scrolling for one second because most creators waste half their editing time on something invisible.',
    '[00:25] Context',
    'When you upload a horizontal thumbnail to a vertical feed, key headlines get cropped off right at the edges and viewers scroll past before your point lands.',
    '[01:12] Main Point',
    'Instead, export one high-contrast master visual and frame your subject inside the central safe zone so every platform preserves the face and headline cleanly.',
    '[01:45] Conclusion & CTA',
    'Keep your framing tight, test the mobile crop first, and comment PPT to get my safe-zone checklist.',
  ].join('\n');

  const synced = synchronizeScriptTimestamps(sixtySecDraft, 'English', 'Conversational', 'Tutorial', 60);
  const timestamps = extractTimestampSeconds(synced);
  assert.ok(timestamps.length >= 4, 'Expected at least 4 timestamps');
  for (const sec of timestamps) {
    assert.ok(sec <= 60, `Timestamp ${sec}s exceeded 60s target duration`);
  }
  assert.ok(synced.includes('comment PPT'), 'CTA keyword must be preserved');
});

test('Language guidance & validation support English, Hindi (Devanagari), Gujarati, and Hinglish without old overrides', () => {
  const enGuide = buildLanguageBalanceGuidance('English', 'roman', '70_30');
  assert.match(enGuide, /English ONLY/i);
  assert.equal(validateOutputLanguage('Here is why consistency beats luck in digital creators.', 'English').valid, true);
  assert.equal(validateOutputLanguage('Aap kaise ho bhai ye video dekho.', 'English').valid, false);

  const hiGuide = buildLanguageBalanceGuidance('Hindi', 'roman', '30_70');
  assert.match(hiGuide, /Devanagari/i);
  assert.doesNotMatch(hiGuide, /30% primary regional language/);
  assert.equal(
    validateOutputLanguage('अगर आप रोज़ एक छोटा कदम उठाते हैं तो बदलाव ज़रूर दिखता है।', 'Hindi').valid,
    true
  );
  assert.equal(validateOutputLanguage('This is completely written in English text only.', 'Hindi').valid, false);

  const guGuide = buildLanguageBalanceGuidance('Gujarati');
  assert.match(guGuide, /Gujarati script/i);
  assert.equal(
    validateOutputLanguage('જો તમે દરરોજ થોડું શીખો તો તમારા કન્ટેન્ટમાં મોટો ફેરફાર આવશે.', 'Gujarati').valid,
    true
  );

  const hinglishGuide = buildLanguageBalanceGuidance('Hinglish', 'devanagari', '70_30');
  assert.doesNotMatch(hinglishGuide, /70% primary regional language/);
  assert.equal(validateOutputLanguage('Aaj hum AI tools ko practically workflow mein use karna seekhenge.', 'Hinglish').valid, true);
});

test('Script quality validation catches cliché openers, unsupported hype claims, and duration guidance bounds', () => {
  const badScript = 'Hello everyone, today we are going to discuss AI tools that give completely free and 100% guaranteed results with instantaneous results.';
  const res = validateScriptQuality(badScript, 'AI tools');
  assert.equal(res.passed, false);
  assert.ok(res.issues.some((i) => i.includes('cliché')));
  assert.ok(res.issues.some((i) => i.includes('unsupported hype')));

  for (const dur of [60, 300, 600, 900]) {
    const g = buildDurationStrategyGuidance(dur);
    assert.ok(g.includes(`${dur} seconds`), `Expected duration bound for ${dur}s`);
  }

  const words = countSpokenWords('One two three four five [VISUAL: camera zoom] six seven.');
  assert.equal(words, 7);
  assert.ok(estimateDurationSeconds(145, 'English', 'Conversational', 'Tutorial') > 45);
});
