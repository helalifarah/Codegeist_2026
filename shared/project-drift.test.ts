import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PinRecord } from './contract';
import { buildProjectDrift, parseStartedSearch, type ProjectIssueInput } from './project-drift';

function pin(pageId: string, pinnedVersion: number, pinnedAt: string, latestSeenVersion?: number): PinRecord {
  return {
    issueId: '10001',
    issueKey: 'SP-1',
    pageId,
    pinnedVersion,
    pinnedAt,
    pinnedBy: 'app',
    reason: 'started',
    ...(latestSeenVersion === undefined ? {} : { latestSeenVersion, latestSeenAt: pinnedAt }),
  };
}

function issue(pins: PinRecord[], key = 'SP-1'): ProjectIssueInput {
  return {
    id: '10001',
    key,
    summary: 'Export closed issues',
    assigneeName: 'Ada Lovelace',
    assigneeAccountId: 'ada-account',
    statusName: 'In Progress',
    pins,
  };
}

describe('project drift', () => {
  it('keeps stale specifications and drops pages that still match', () => {
    const drift = buildProjectDrift({
      origin: 'https://acme.atlassian.net',
      issues: [issue([pin('10', 2, '2026-09-20T00:00:00.000Z'), pin('11', 4, '2026-09-21T00:00:00.000Z')])],
      pages: [
        { pageId: '10', result: { ok: true, version: 4, title: 'Closed-issue CSV spec' } },
        { pageId: '11', result: { ok: true, version: 4, title: 'Current spec' } },
      ],
    });

    assert.equal(drift.rows.length, 1);
    assert.equal(drift.rows[0]?.pageTitle, 'Closed-issue CSV spec');
    assert.equal(drift.rows[0]?.versionsBehind, 2);
    assert.match(drift.rows[0]?.comparisonUrl ?? '', /selectedPageVersions=2/);
    assert.equal(drift.unreadablePages, 0);
    assert.equal(drift.coverage.behind, 1);
    assert.equal(drift.coverage.synced, 0);
    assert.deepEqual(
      drift.pages.map((page) => [page.pageTitle, page.behind, page.synced]),
      [['Closed-issue CSV spec', 1, 0], ['Current spec', 0, 1]],
    );
  });

  it('lists the oldest pin first', () => {
    const drift = buildProjectDrift({
      origin: null,
      issues: [
        issue([pin('10', 1, '2026-10-01T00:00:00.000Z')], 'SP-2'),
        { ...issue([pin('11', 1, '2026-09-01T00:00:00.000Z')], 'SP-1'), id: '10002' },
      ],
      pages: [
        { pageId: '10', result: { ok: true, version: 2, title: 'Newer pin' } },
        { pageId: '11', result: { ok: true, version: 2, title: 'Older pin' } },
      ],
    });

    it('counts acknowledgement only for the assigned human and keeps changed work visible', () => {
      const changedAt = '2026-12-01T10:00:00.000Z';
      const drift = buildProjectDrift({
        origin: 'https://acme.atlassian.net',
        issues: [{
          ...issue([{ ...pin('10', 2, '2026-09-20T00:00:00.000Z'), latestSeenAt: changedAt }]),
          acknowledgements: [{
            issueId: '10001',
            pageId: '10',
            accountId: 'someone-else',
            acknowledgedVersion: 4,
            acknowledgedAt: changedAt,
          }],
        }],
        pages: [{ pageId: '10', result: { ok: true, version: 4, title: 'Release spec' } }],
      });

      assert.equal(drift.rows.length, 1);
      assert.equal(drift.rows[0]?.acknowledged, false);
      assert.equal(drift.rows[0]?.changedAt, changedAt);
      assert.equal(drift.coverage.awaitingReview, 1);
      assert.equal(drift.coverage.acknowledged, 0);
    });

    it('counts the assigned human acknowledgement while preserving the original baseline', () => {
      const changedAt = '2026-12-01T10:00:00.000Z';
      const drift = buildProjectDrift({
        origin: 'https://acme.atlassian.net',
        issues: [{
          ...issue([pin('10', 2, '2026-09-20T00:00:00.000Z')]),
          acknowledgements: [{
            issueId: '10001',
            pageId: '10',
            accountId: 'ada-account',
            acknowledgedVersion: 4,
            acknowledgedAt: changedAt,
          }],
        }],
        pages: [{ pageId: '10', result: { ok: true, version: 4, title: 'Release spec' } }],
      });

      assert.equal(drift.rows[0]?.pinnedVersion, 2);
      assert.equal(drift.rows[0]?.acknowledged, true);
      assert.equal(drift.rows[0]?.acknowledgedAt, changedAt);
      assert.equal(drift.coverage.awaitingReview, 0);
      assert.equal(drift.coverage.acknowledged, 1);
    });

    it('separates inaccessible pages from verification errors', () => {
      const drift = buildProjectDrift({
        origin: null,
        issues: [
          issue([pin('10', 2, '2026-09-20T00:00:00.000Z')]),
          { ...issue([pin('11', 2, '2026-09-20T00:00:00.000Z')]), id: '10002', key: 'SP-2' },
        ],
        pages: [
          { pageId: '10', result: { ok: false, blocked: true, reason: 'Confluence denied access.' } },
          { pageId: '11', result: { ok: false, reason: 'Confluence returned 503.' } },
        ],
      });

      assert.equal(drift.unreadablePages, 1);
      assert.equal(drift.verificationUnavailablePages, 1);
      assert.equal(drift.coverage.blocked, 2);
      assert.equal(drift.coverage.synced, 0);
    });

    assert.deepEqual(drift.rows.map((row) => row.issueKey), ['SP-1', 'SP-2']);
    assert.equal(drift.rows[0]?.comparisonUrl, null);
  });

  it('hides a page the user cannot read and counts it', () => {
    const drift = buildProjectDrift({
      origin: 'https://acme.atlassian.net',
      issues: [issue([pin('10', 2, '2026-09-20T00:00:00.000Z', 5)])],
      pages: [{ pageId: '10', result: { ok: false, blocked: true, reason: 'Confluence denied access to this page.' } }],
    });

    assert.equal(drift.rows.length, 0);
    assert.equal(drift.unreadablePages, 1);
    assert.equal(drift.coverage.blocked, 1);
    assert.equal(drift.pages[0]?.blocked, 1);
  });

  it('does not report current state when the live read fails', () => {
    const drift = buildProjectDrift({
      origin: 'https://acme.atlassian.net',
      issues: [issue([pin('10', 2, '2026-09-20T00:00:00.000Z', 5)])],
      pages: [{ pageId: '10', result: { ok: false, reason: 'Confluence returned 503.' } }],
    });

    assert.equal(drift.rows.length, 0);
    assert.equal(drift.verificationUnavailablePages, 1);
    assert.equal(drift.coverage.blocked, 1);
    assert.equal(drift.coverage.synced, 0);
  });

  it('counts work with no linked specification separately from work that still matches', () => {
    const drift = buildProjectDrift({
      origin: null,
      issues: [
        issue([], 'SP-1'),
        { ...issue([pin('10', 3, '2026-09-20T00:00:00.000Z')], 'SP-2'), id: '10002' },
      ],
      pages: [{ pageId: '10', result: { ok: true, version: 3, title: 'Release checklist spec' } }],
    });

    assert.equal(drift.rows.length, 0);
    assert.deepEqual(drift.coverage, {
      inProgress: 2,
      synced: 1,
      behind: 0,
      acknowledged: 0,
      awaitingReview: 0,
      noSpec: 1,
      blocked: 0,
    });
    assert.equal(drift.pages[0]?.synced, 1);
    assert.equal(drift.unpinned.length, 1);
    assert.equal(drift.unpinned[0]?.issueKey, 'SP-1');
    assert.equal(drift.unpinned[0]?.summary, 'Export closed issues');
  });

  it('lists work with no specification in issue-key order', () => {
    const drift = buildProjectDrift({
      origin: null,
      issues: [
        { ...issue([], 'SP-20'), id: '10020' },
        { ...issue([], 'SP-3'), id: '10003', summary: 'Ship the checklist' },
      ],
      pages: [],
    });

    assert.deepEqual(drift.unpinned.map((item) => item.issueKey), ['SP-20', 'SP-3']);
    assert.equal(drift.unpinned[1]?.summary, 'Ship the checklist');
    assert.equal(drift.coverage.noSpec, 2);
  });

  it('reads both Jira search response shapes', () => {
    const modern = parseStartedSearch({
      isLast: false,
      issues: [{
        id: '10001',
        key: 'SP-4701',
        fields: { summary: ' Export ', assignee: { displayName: 'Ada' }, status: { name: 'In Progress' } },
      }],
    });
    assert.equal(modern.truncated, true);
    assert.equal(modern.issues[0]?.summary, 'Export');
    assert.equal(modern.issues[0]?.assigneeName, 'Ada');
    assert.equal(modern.issues[0]?.assigneeAccountId, null);

    const legacy = parseStartedSearch({
      startAt: 0,
      total: 2,
      issues: [{ id: '10001', key: 'SP-1', fields: {} }],
    });
    assert.equal(legacy.truncated, true);
    assert.equal(legacy.issues[0]?.summary, 'SP-1');
    assert.equal(legacy.issues[0]?.assigneeName, null);
  });
});