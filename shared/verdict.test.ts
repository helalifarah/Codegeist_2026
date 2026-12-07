import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PinRecord } from './contract';
import type { LinkedConfluencePage } from './links';
import { countsAsStoredDrift, describeVerdict, isUnfinishedTrackedStatus, observedVersion, overallVerdict, shouldPinOnView, specState, toSpecView } from './verdict';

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
  it('includes unfinished tracked work but excludes done and unknown statuses', () => {
    assert.equal(isUnfinishedTrackedStatus('new'), true);
    assert.equal(isUnfinishedTrackedStatus('indeterminate'), true);
    assert.equal(isUnfinishedTrackedStatus('done'), false);
    assert.equal(isUnfinishedTrackedStatus('unknown'), false);
  });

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

  it('carries latest editor metadata into the issue surface', () => {
    const view = toSpecView({
      page,
      pin: pin(3),
      current: {
        ok: true,
        version: 4,
        title: 'CSV spec',
        editorAccountId: 'editor-1',
        editorName: 'Sarah Johnson',
        modifiedAt: '2026-12-06T12:00:00.000Z',
        versionMessage: 'Added export requirements',
      },
      started: true,
    });

    assert.equal(view.editorName, 'Sarah Johnson');
    assert.equal(view.editorAccountId, 'editor-1');
    assert.equal(view.modifiedAt, '2026-12-06T12:00:00.000Z');
    assert.equal(view.versionMessage, 'Added export requirements');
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

  it('never treats a failed live read as current', () => {
    const seen = { ...pin(3), latestSeenVersion: 5 };
    assert.equal(observedVersion({ ok: false, reason: 'Confluence returned 500.' }), null);
    assert.equal(observedVersion({ ok: false, reason: 'Confluence denied access to this page.', blocked: true }), null);
    const view = toSpecView({
      page,
      pin: seen,
      current: { ok: false, reason: 'Confluence returned 500.' },
      started: true,
    });
    assert.equal(view.state, 'unavailable');
    assert.equal(view.unavailableKind, 'error');
    assert.equal(view.pinnedVersion, 3);
    assert.equal(view.currentVersion, null);
    assert.equal(view.versionsBehind, 0);
  });

  it('records a per-user acknowledgement without moving the original baseline', () => {
    const view = toSpecView({
      page,
      pin: pin(3),
      current: { ok: true, version: 4, title: 'CSV spec' },
      started: true,
      acknowledgement: {
        acknowledgedVersion: 4,
        acknowledgedAt: '2026-12-01T10:00:00.000Z',
      },
    });
    assert.equal(view.state, 'current');
    assert.equal(view.pinnedVersion, 3);
    assert.equal(view.currentVersion, 4);
    assert.equal(view.versionsBehind, 1);
    assert.equal(view.acknowledged, true);
    assert.equal(view.acknowledgedVersion, 4);
  });

  it('does not let one human acknowledgement clear another human review state', () => {
    const changed = { ok: true as const, version: 4, title: 'CSV spec' };
    const reviewed = toSpecView({
      page,
      pin: pin(3),
      current: changed,
      started: true,
      acknowledgement: { acknowledgedVersion: 4, acknowledgedAt: '2026-12-01T10:00:00.000Z' },
    });
    const notReviewed = toSpecView({
      page,
      pin: pin(3),
      current: changed,
      started: true,
    });

    assert.equal(reviewed.state, 'current');
    assert.equal(notReviewed.state, 'stale');
    assert.equal(notReviewed.pinnedVersion, reviewed.pinnedVersion);
  });

  it('describes the panel from the worst linked page', () => {
    assert.equal(overallVerdict(['current', 'stale', 'unavailable']), 'unavailable');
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
