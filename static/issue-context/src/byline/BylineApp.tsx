import { router, view } from '@forge/bridge';
import { useCallback, useEffect, useState } from 'react';
import type { NudgeResponse, PageDriftResponse } from '@shared/contract';
import { buildCompareUrl } from '@shared/links';
import { errorMessage, getPageDrift, nudgePageDrift } from '../api';

interface ReadyState {
  status: 'ready';
  drift: PageDriftResponse;
  siteUrl: string;
  pending: boolean;
  result: NudgeResponse | null;
  actionError: string | null;
}

type BylineState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | ReadyState;

export function BylineApp() {
  const [state, setState] = useState<BylineState>({ status: 'loading' });

  const load = useCallback(async () => {
    try {
      const [drift, context] = await Promise.all([getPageDrift(), view.getContext()]);
      setState({
        status: 'ready',
        drift,
        siteUrl: context.siteUrl,
        pending: false,
        result: null,
        actionError: null,
      });
    } catch (error) {
      setState({ status: 'error', message: errorMessage(error) });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onNudge = useCallback(async () => {
    if (state.status !== 'ready' || state.pending) {
      return;
    }
    setState((current) => (
      current.status === 'ready' ? { ...current, pending: true, actionError: null, result: null } : current
    ));
    try {
      const result = await nudgePageDrift();
      setState((current) => (
        current.status === 'ready' ? { ...current, pending: false, result } : current
      ));
    } catch (error) {
      setState((current) => (
        current.status === 'ready'
          ? { ...current, pending: false, actionError: errorMessage(error) }
          : { status: 'error', message: errorMessage(error) }
      ));
    }
  }, [state]);

  if (state.status === 'loading') {
    return <p className="summary">Checking who is behind…</p>;
  }
  if (state.status === 'error') {
    return (
      <section className="panel">
        <p className="error">{state.message}</p>
        <button type="button" onClick={() => void load()}>Try again</button>
      </section>
    );
  }

  const unacknowledged = state.drift.affected.filter((item) => !item.acknowledged);
  const assigned = unacknowledged.filter((item) => item.assigneeAccountId).length;
  const affectedCount = state.drift.affectedCount;
  return (
    <section className="panel">
      <header className="panel-header">
        <div>
          <p className="eyebrow">SpecPin</p>
          <h2>
            {state.drift.unavailableIssues > 0 || state.drift.indexScanTruncated
              ? 'Drift verification incomplete'
              : affectedCount === 0
                ? 'No unfinished tracked work is behind'
                : `${affectedCount} ${affectedCount === 1 ? 'work item' : 'work items'} behind`}
          </h2>
        </div>
      </header>
      <p className="summary">
        {state.drift.pageTitle} is at v{state.drift.currentVersion}. This page is checked against the baseline each work item started from.
      </p>
      <div className="drift-summary" aria-label="Affected work summary">
        <strong>{affectedCount} behind</strong>
        <span>{state.drift.awaitingReviewCount} awaiting review</span>
        <span>{state.drift.acknowledgedCount} acknowledged</span>
        {state.drift.unavailableIssues > 0 && (
          <span>{state.drift.unavailableIssues} unverified</span>
        )}
      </div>
      {state.drift.indexScanTruncated && (
        <p className="error">
          The bounded page index scan reached its limit. Some affected work may not be shown. Refresh the Jira project page, then reload this page to complete verification.
        </p>
      )}
      {(state.drift.editorName || state.drift.editorAccountId || state.drift.modifiedAt || state.drift.versionMessage) && (
        <div className="spec-note">
          <strong>Latest page update</strong>
          <p>
            v{state.drift.currentVersion}
            {' · '}
            {state.drift.editorName
              ? `Page editor: ${state.drift.editorName}`
              : state.drift.editorAccountId
                ? 'Page editor name unavailable'
                : 'Page editor unavailable'}
            {state.drift.modifiedAt ? ` · ${formatDateTime(state.drift.modifiedAt)}` : ''}
          </p>
          {state.drift.versionMessage && <p>{state.drift.versionMessage}</p>}
        </div>
      )}
      {state.drift.truncated && <p className="spec-note">Showing the first {state.drift.affected.length} work items.</p>}
      {state.drift.unavailableIssues > 0 && (
        <p className="error">
          Could not verify {state.drift.unavailableIssues} linked work item(s); no current-state claim is made for them.
        </p>
      )}
      {state.drift.affected.map((item) => {
        const comparison = compareUrl(state.siteUrl, item.pageId, item.pinnedVersion, item.currentVersion);
        return (
          <article className="spec spec-stale" key={item.issueKey}>
            <div className="spec-heading">
              <button
                className="link-button"
                type="button"
                onClick={() => void router.navigate(`${state.siteUrl}/browse/${item.issueKey}`)}
              >
                {item.issueKey}
              </button>
              <span className="badge badge-stale">
                v{item.pinnedVersion} → v{item.currentVersion}
              </span>
            </div>
            <p className="spec-meta">{item.summary}</p>
            <p className="spec-note">
              {item.statusName} · Assigned to {item.assigneeName ?? 'Unassigned'} · {item.acknowledged ? 'Acknowledged' : 'Not acknowledged'}
              {item.changedAt ? ` · Change detected ${formatSince(item.changedAt)}` : ''}
            </p>
            {comparison && (
              <div className="spec-actions">
                <a className="text-action" href={comparison} target="_blank" rel="noopener noreferrer">
                  Compare versions
                </a>
              </div>
            )}
          </article>
        );
      })}
      {state.actionError && <p className="error">{state.actionError}</p>}
      {state.result && <NudgeResult result={state.result} />}
      {unacknowledged.length > 0 && (
        <div className="spec-actions">
          <button type="button" disabled={state.pending || assigned === 0} onClick={() => void onNudge()}>
            {state.pending ? 'Notifying…' : 'Notify affected people'}
          </button>
          {assigned === 0 && <p className="spec-note">Only confirmed, unacknowledged Jira assignees can be notified.</p>}
        </div>
      )}
    </section>
  );
}

function NudgeResult({ result }: { result: NudgeResponse }) {
  return (
    <div className="spec-note">
      {result.notified.length > 0 && <p>Notified {result.notified.join(', ')}.</p>}
      {result.alreadyHandled.length > 0 && (
        <p>A notification was already sent or a previous attempt is still being verified for: {result.alreadyHandled.join(', ')}.</p>
      )}
      {result.skipped.length > 0 && <p>Skipped acknowledged or unassigned work: {result.skipped.join(', ')}.</p>}
      {result.failures.map((failure) => (
        <p className="error" key={failure.issueKey}>{failure.issueKey}: {failure.reason}</p>
      ))}
    </div>
  );
}

function compareUrl(siteUrl: string, pageId: string, pinnedVersion: number, currentVersion: number): string | null {
  try {
    return buildCompareUrl(new URL(siteUrl).origin, pageId, pinnedVersion, currentVersion);
  } catch {
    return null;
  }
}

function formatSince(value: string): string {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) {
    return 'at an unknown time';
  }
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  const units: Array<[number, Intl.RelativeTimeFormatUnit]> = [
    [60, 'second'],
    [60, 'minute'],
    [24, 'hour'],
    [7, 'day'],
    [4.35, 'week'],
    [12, 'month'],
  ];
  let amount = seconds;
  let unit: Intl.RelativeTimeFormatUnit = 'second';
  for (const [limit, nextUnit] of units) {
    if (amount < limit) {
      break;
    }
    amount = Math.floor(amount / limit);
    unit = nextUnit;
  }
  const formatter = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  return formatter.format(-amount, unit);
}

function formatDateTime(value: string): string {
  const timestamp = new Date(value);
  return Number.isNaN(timestamp.getTime())
    ? 'date unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(timestamp);
}
