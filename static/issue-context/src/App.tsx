import Button from '@atlaskit/button/new';
import SectionMessage from '@atlaskit/section-message';
import Spinner from '@atlaskit/spinner';
import { view } from '@forge/bridge';
import { useCallback, useEffect, useState } from 'react';
import type { SpecContextResponse } from '@shared/contract';
import { acknowledgeLatest, errorMessage, getSpecContext, pinBaseline } from './api';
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

  useEffect(() => {
    void view.theme.enable();
  }, []);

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
  const onPinBaseline = useCallback(async (pageId: string) => {
    setState((current) => (
        current.status === 'ready'
            ? { ...current, pendingPageId: pageId, actionError: null }
            : current
    ));
    try {
      const context = await pinBaseline({ pageId });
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
    return (
        <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '14px 4px',
              background: 'transparent',
              color: 'var(--ds-text-subtle, #8590A2)',
              fontSize: '13px',
            }}
        >
          <Spinner size="small" label="Checking specifications" />
          <span>Checking specifications…</span>
        </div>
    );
  }

  if (state.status === 'error') {
    return (
        <section className="panel" style={{ background: 'transparent' }}>
          <SectionMessage appearance="error">
            <p>{state.message}</p>
          </SectionMessage>
          <div style={{ marginTop: '10px' }}>
            <Button appearance="default" spacing="compact" onClick={() => void load()}>
              Try again
            </Button>
          </div>
        </section>
    );
  }

  return (
      <SpecContextPanel
          context={state.context}
          pendingPageId={state.pendingPageId}
          actionError={state.actionError}
          onAcknowledge={(pageId) => void onAcknowledge(pageId)}
          onPinBaseline={(pageId) => void onPinBaseline(pageId)}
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
