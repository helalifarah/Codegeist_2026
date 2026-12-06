import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PinRecord } from './contract';
import { readPageUpdate, withSeenVersion } from './page-update';

const pin: PinRecord = {
  issueId: '100',
  issueKey: 'PLAT-214',
  pageId: '10',
  pinnedVersion: 3,
  pinnedAt: '2026-09-20T00:00:00.000Z',
  pinnedBy: 'app',
  reason: 'started',
};

describe('page update events', () => {
  it('reads the page id and version and ignores other events', () => {
    assert.deepEqual(readPageUpdate({
      content: { id: '838205441', type: 'page', version: { number: 4 } },
    }), { pageId: '838205441', version: 4 });
    assert.equal(readPageUpdate({ selfGenerated: true, content: { id: '1', type: 'page', version: { number: 2 } } }), null);
    assert.equal(readPageUpdate({ content: { id: '1', type: 'blogpost', version: { number: 2 } } }), null);
  });

  it('records a newer version without moving the pin', () => {
    const next = withSeenVersion(pin, 4, '2026-10-28T00:00:00.000Z');
    assert.equal(next?.pinnedVersion, 3);
    assert.equal(next?.latestSeenVersion, 4);
    assert.equal(next?.reason, 'started');
  });

  it('ignores a version that is not newer than one already seen', () => {
    const seen = { ...pin, latestSeenVersion: 5, latestSeenAt: '2026-10-28T00:00:00.000Z' };
    assert.equal(withSeenVersion(seen, 5, '2026-10-29T00:00:00.000Z'), null);
    assert.equal(withSeenVersion(seen, 4, '2026-10-29T00:00:00.000Z'), null);
  });
});
