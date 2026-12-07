import { useCallback, useEffect, useState } from 'react';
import type { SpecContextResponse } from '@shared/contract';
import { acknowledgeLatest, errorMessage, getSpecContext } from './api';
import { SpecContextPanel } from './components/SpecContextPanel';

interface ReadyState {
  status: 'ready';
  context: SpecContextResponse;
  pendingPageId: string | null;
  actionError: string | null;
}

type PanelState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | ReadyState;

export default function App() {
  const [state, setState] = useState<PanelState>({ status: 'loading' });

  const load = useCallback(async () => {
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('preview')) {
      setState({ status: 'ready', context: previewContext, pendingPageId: null, actionError: null });
      return;
    }
    try {
      const context = await getSpecContext();
      setState({ status: 'ready', context, pendingPageId: null, actionError: null });
    } catch (error) {
      setState({ status: 'error', message: errorMessage(error) });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onAcknowledge = useCallback(async (pageId: string) => {
    setState((current) => (
      current.status === 'ready'
        ? { ...current, pendingPageId: pageId, actionError: null }
        : current
    ));
    try {
      const context = await acknowledgeLatest({ pageId });
      setState({ status: 'ready', context, pendingPageId: null, actionError: null });
    } catch (error) {
      setState((current) => (
        current.status === 'ready'
          ? { ...current, pendingPageId: null, actionError: errorMessage(error) }
          : { status: 'error', message: errorMessage(error) }
      ));
    }
  }, []);

  if (state.status === 'loading') {
    return <p className="summary">Checking specifications…</p>;
  }
  if (state.status === 'error') {
    return (
      <section className="panel">
        <p className="error">{state.message}</p>
        <button type="button" onClick={() => void load()}>Try again</button>
      </section>
    );
  }

  return (
    <SpecContextPanel
      context={state.context}
      pendingPageId={state.pendingPageId}
      actionError={state.actionError}
      onAcknowledge={(pageId) => void onAcknowledge(pageId)}
    />
  );
}

const previewContext: SpecContextResponse = {
  issueKey: 'SP-10224',
  started: true,
  statusName: 'In Progress',
  verdict: 'stale',
  truncated: false,
  linkedPageCount: 1,
  specs: [
    {
      pageId: '204832769',
      title: 'Release checklist spec',
      url: 'https://example.atlassian.net/wiki/pages/204832769',
      state: 'stale',
      pinnedVersion: 1,
      currentVersion: 2,
      latestSeenVersion: null,
      versionsBehind: 1,
      acknowledgedVersion: null,
      acknowledged: false,
      comparisonUrl: 'https://example.atlassian.net/wiki/pages/diffpagesbyversion.action?pageId=204832769',
      editorAccountId: null,
      editorName: null,
      modifiedAt: null,
      versionMessage: null,
      unavailableKind: null,
      unavailableReason: null,
      acknowledgedAt: null,
    },
  ],
};
