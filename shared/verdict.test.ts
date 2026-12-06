import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PinRecord } from './contract';
import type { LinkedConfluencePage } from './links';
import { countsAsStoredDrift, describeVerdict, observedVersion, overallVerdict, shouldPinOnView, specState, toSpecView } from './verdict';

const page: LinkedConfluencePage = {
  pageId: '10',
  title: 'CSV spec',
  url: 'https://acme.atlassian.net/wiki/spaces/SPEC/pages/10/CSV',
  origin: 'https://acme.atlassian.net',
};

function pin(version: number): PinRecord {
  return {
    issueId: '100',
    issueKey: 'PLAT-214',
    pageId: '10',
    pinnedVersion: version,
    pinnedAt: '2026-09-20T00:00:00.000Z',
    pinnedBy: 'app',
    reason: 'started',
  };
}

describe('spec state', () => {
  it('does not pin work that has not started', () => {
    assert.equal(specState({ started: false, pinnedVersion: null, currentVersion: 3 }), 'not_started');
    assert.equal(shouldPinOnView({ started: false, pin: null, currentVersion: 3 }), false);
  });

  it('pins a started issue the first time the current version is known', () => {
    assert.equal(shouldPinOnView({ started: true, pin: null, currentVersion: 3 }), true);
    assert.equal(shouldPinOnView({ started: true, pin: pin(3), currentVersion: 4 }), false);
  });

  it('is stale only when the page moved past the pin', () => {
    assert.equal(specState({ started: true, pinnedVersion: 3, currentVersion: 4 }), 'stale');
    assert.equal(specState({ started: true, pinnedVersion: 4, currentVersion: 4 }), 'current');
    assert.equal(specState({ started: true, pinnedVersion: 3, currentVersion: null }), 'unavailable');
  });

  it('keeps an existing pin after the issue leaves In Progress', () => {
    const view = toSpecView({
      page,
      pin: pin(3),
      current: { ok: true, version: 4, title: 'CSV spec' },
      started: false,
    });
    assert.equal(view.state, 'stale');
    assert.equal(view.versionsBehind, 1);
    assert.equal(view.comparisonUrl?.includes('selectedPageVersions=3'), true);
  });

  it('counts stored drift only for work that is not done', () => {
    assert.equal(countsAsStoredDrift({
      pinnedVersion: 2,
      latestSeenVersion: 3,
      statusCategory: 'indeterminate',
    }), true);
    assert.equal(countsAsStoredDrift({
      pinnedVersion: 2,
      latestSeenVersion: 3,
      statusCategory: 'done',
    }), false);
    assert.equal(countsAsStoredDrift({
      pinnedVersion: 3,
      latestSeenVersion: 3,
      statusCategory: 'indeterminate',
    }), false);
  });

  it('uses the version recorded by the page trigger when the live read fails', () => {
    const seen = { ...pin(3), latestSeenVersion: 5 };
    assert.equal(observedVersion({ ok: false, reason: 'Confluence returned 500.' }, seen), 5);
    assert.equal(observedVersion({ ok: false, reason: 'Confluence denied access to this page.', blocked: true }, seen), null);
    const view = toSpecView({
      page,
      pin: seen,
      current: { ok: false, reason: 'Confluence returned 500.' },
      started: true,
    });
    assert.equal(view.state, 'stale');
    assert.equal(view.pinnedVersion, 3);
    assert.equal(view.versionsBehind, 2);
  });

  it('describes the panel from the worst linked page', () => {
    assert.equal(overallVerdict(['current', 'stale', 'unavailable']), 'stale');
    assert.equal(overallVerdict([]), 'empty');
    const copy = describeVerdict({
      verdict: 'stale',
      specs: [
        toSpecView({
          page,
          pin: pin(3),
          current: { ok: true, version: 5, title: 'CSV spec' },
          started: true,
        }),
      ],
    });
    assert.equal(copy, '1 specification changed · 2 versions behind.');
  });
});
