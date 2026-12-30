import test from 'node:test';
import assert from 'node:assert/strict';
import { computeDraftLifecycleFromResults } from '../src/services/scheduled-reconciler.service.js';

test('computeDraftLifecycleFromResults handles single, multi-platform, partial, and failed states accurately', () => {
  const stillScheduled = computeDraftLifecycleFromResults(
    {
      youtube: { status: 'success', publishedAt: '2026-12-30T10:00:00.000Z' },
      instagram: { status: 'scheduled', publishedAt: '2026-12-31T10:00:00.000Z' },
    },
    { instagram: { scheduleAt: '2026-12-31T10:00:00.000Z' } }
  );
  assert.equal(stillScheduled.draftStatus, 'SCHEDULED');
  assert.equal(stillScheduled.hasScheduled, true);
  assert.equal(stillScheduled.nextScheduledFor?.toISOString(), '2026-12-31T10:00:00.000Z');

  const allPublished = computeDraftLifecycleFromResults({
    youtube: { status: 'success', publishedAt: '2026-12-30T10:00:00.000Z' },
    instagram: { status: 'success', publishedAt: '2026-12-30T11:00:00.000Z' },
    facebook: { status: 'success', publishedAt: '2026-12-30T11:05:00.000Z' },
  });
  assert.equal(allPublished.draftStatus, 'PUBLISHED');
  assert.equal(allPublished.hasScheduled, false);
  assert.equal(allPublished.hasFailed, false);
  assert.equal(allPublished.nextScheduledFor, null);

  // One succeeded, one failed -> NOT SCHEDULED
  const partial = computeDraftLifecycleFromResults({
    youtube: { status: 'success', publishedAt: '2026-12-30T10:00:00.000Z' },
    facebook: { status: 'failed', error: 'Token expired' },
  });
  assert.equal(partial.draftStatus, 'PUBLISHED');
  assert.equal(partial.hasScheduled, false);
  assert.equal(partial.hasSuccess, true);
  assert.equal(partial.hasFailed, true);
  assert.equal(partial.nextScheduledFor, null);

  const allFailed = computeDraftLifecycleFromResults({
    instagram: { status: 'failed', error: 'Network timeout' },
  });
  assert.equal(allFailed.draftStatus, 'FAILED');
  assert.equal(allFailed.nextScheduledFor, null);
});
