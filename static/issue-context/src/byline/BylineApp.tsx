import { router, view } from '@forge/bridge';
import { useCallback, useEffect, useState } from 'react';
import type { NudgeResponse, PageDriftResponse } from '@shared/contract';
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
  }, []);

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

  const assigned = state.drift.affected.filter((item) => item.assigneeAccountId).length;
  return (
    <section className="panel">
      <header className="panel-header">
        <div>
          <p className="eyebrow">SpecPin</p>
          <h2>{state.drift.affected.length === 0 ? 'No one is behind' : 'Still on an older version'}</h2>
        </div>
      </header>
      <p className="summary">
        {state.drift.pageTitle} is at v{state.drift.currentVersion}.
      </p>
      {state.drift.truncated && <p className="spec-note">Showing the first {state.drift.affected.length} work items.</p>}
      {state.drift.affected.map((item) => (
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
              {item.versionsBehind === 1 ? '1 behind' : `${item.versionsBehind} behind`}
            </span>
          </div>
          <p className="spec-meta">{item.summary}</p>
          <p className="spec-note">
            {item.assigneeName ?? 'Unassigned'} · pinned v{item.pinnedVersion}
          </p>
        </article>
      ))}
      {state.actionError && <p className="error">{state.actionError}</p>}
      {state.result && <NudgeResult result={state.result} />}
      {state.drift.affected.length > 0 && (
        <div className="spec-actions">
          <button type="button" disabled={state.pending || assigned === 0} onClick={() => void onNudge()}>
            {state.pending ? 'Nudging…' : assigned === 1 ? 'Nudge assignee' : `Nudge ${assigned} assignees`}
          </button>
        </div>
      )}
    </section>
  );
}

function NudgeResult({ result }: { result: NudgeResponse }) {
  return (
    <div className="spec-note">
      {result.notified.length > 0 && <p>Notified {result.notified.join(', ')}.</p>}
      {result.skipped.length > 0 && <p>Skipped unassigned work: {result.skipped.join(', ')}.</p>}
      {result.failures.map((failure) => (
        <p className="error" key={failure.issueKey}>{failure.issueKey}: {failure.reason}</p>
      ))}
    </div>
  );
}
