import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SpecContextResponse, SpecView } from './contract';
import { toSpecCheck } from './spec-check';

function spec(state: SpecView['state'], versionsBehind = 0): SpecView {
  return {
    pageId: '10',
    title: 'Getting started in Confluence',
    url: 'https://acme.atlassian.net/wiki/spaces/SPEC/pages/10/Start',
    state,
    pinnedVersion: state === 'not_started' ? null : 2,
    currentVersion: state === 'unavailable' ? null : 2 + versionsBehind,
    latestSeenVersion: null,
    versionsBehind,
    acknowledgedVersion: null,
    acknowledged: false,
    comparisonUrl: versionsBehind > 0 ? 'https://acme.atlassian.net/wiki/pages/diffpagesbyversion.action?pageId=10' : null,
    editorAccountId: null,
    editorName: null,
    modifiedAt: null,
    versionMessage: null,
    unavailableKind: state === 'unavailable' ? 'inaccessible' : null,
    unavailableReason: state === 'unavailable' ? 'Confluence denied access to this page.' : null,
    acknowledgedAt: null,
  };
}

function context(verdict: SpecContextResponse['verdict'], item: SpecView): SpecContextResponse {
  return {
    issueKey: 'SP-4701',
    started: verdict !== 'not_started',
    statusName: 'In Progress',
    verdict,
    specs: [item],
    truncated: false,
    linkedPageCount: 1,
  };
}

describe('agent spec check', () => {
  it('tells the agent to continue when the pin matches', () => {
    const check = toSpecCheck(context('current', spec('current')));
    assert.equal(check.status, 'current');
    assert.equal(check.verdict, 'current');
    assert.equal(check.specs[0]?.recommendedAction, 'continue');
    assert.match(check.summary, /safe to continue/);
  });

  it('tells the agent to stop when the specification moved', () => {
    const check = toSpecCheck(context('stale', spec('stale', 1)));
    assert.equal(check.status, 'stale');
    assert.equal(check.verdict, 'stale');
    assert.equal(check.specs[0]?.recommendedAction, 'review_spec');
    assert.equal(check.specs[0]?.versionsBehind, 1);
    assert.match(check.summary, /^Stop\./);
  });

  it('blocks the agent when the page cannot be read', () => {
    const check = toSpecCheck(context('unavailable', spec('unavailable')));
    assert.equal(check.status, 'inaccessible');
    assert.equal(check.verdict, 'blocked');
    assert.equal(check.specs[0]?.recommendedAction, 'ask_human');
  });

  it('returns unknown for started work with no pin instead of continuing', () => {
    const check = toSpecCheck({ ...context('not_started', spec('not_started')), started: true });
    assert.equal(check.status, 'pin_missing');
    assert.equal(check.verdict, 'unknown');
    assert.equal(check.specs[0]?.recommendedAction, 'ask_human');
    assert.match(check.summary, /no specification version is pinned/);
  });

  it('returns unknown when one page is pinned and another is not', () => {
    const mixed: SpecContextResponse = {
      ...context('current', spec('current')),
      specs: [spec('current'), spec('not_started')],
    };
    assert.equal(toSpecCheck(mixed).verdict, 'unknown');
    assert.equal(toSpecCheck(mixed).status, 'pin_missing');
  });

  it('still reports stale when another page is unpinned', () => {
    const mixed: SpecContextResponse = {
      ...context('stale', spec('stale', 1)),
      specs: [spec('stale', 1), spec('not_started')],
    };
    assert.equal(toSpecCheck(mixed).verdict, 'stale');
  });

  it('does not treat an unpinned work item as safe', () => {
    const check = toSpecCheck({
      ...context('not_started', spec('not_started')),
      started: false,
      specs: [],
      linkedPageCount: 0,
      verdict: 'empty',
    });
    assert.equal(check.verdict, 'unknown');
    assert.equal(check.status, 'pin_missing');
    assert.match(check.summary, /No Confluence specification is linked/);
  });

  it('does not continue when verification fails', () => {
    const failed = {
      ...spec('unavailable'),
      latestSeenVersion: 5,
      unavailableKind: 'error' as const,
    };
    const check = toSpecCheck(context('unavailable', failed));
    assert.equal(check.status, 'error');
    assert.equal(check.specs[0]?.recommendation, 'ask_human');
    assert.equal(check.specs[0]?.changed, true);
    assert.equal(check.specs[0]?.latestSeenVersion, 5);
  });

  it('reports whether the assignee acknowledged the latest version', () => {
    const acknowledged = {
      ...spec('current', 2),
      acknowledgedVersion: 4,
      acknowledged: true,
    };
    const check = toSpecCheck(context('current', acknowledged));
    assert.equal(check.status, 'current');
    assert.equal(check.specs[0]?.changed, true);
    assert.equal(check.specs[0]?.acknowledged, true);
    assert.equal(check.specs[0]?.recommendation, 'continue');
    assert.equal(check.specs[0]?.compareUrl, acknowledged.comparisonUrl);
  });
});
