import Button from '@atlaskit/button/new';
import Lozenge from '@atlaskit/lozenge';
import SectionMessage from '@atlaskit/section-message';
import Spinner from '@atlaskit/spinner';
import { router, view } from '@forge/bridge';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProjectCoverage, ProjectDriftResponse, ProjectDriftRow, ProjectPageShare, ProjectUnpinnedWork } from '@shared/contract';
import { buildCompareUrl } from '@shared/links';
import { errorMessage, getProjectDrift } from '../api';

interface ReadyState {
  status: 'ready';
  drift: ProjectDriftResponse;
  siteUrl: string;
  locale: string;
  refreshing: boolean;
  refreshedAt: string;
  refreshError: string | null;
}

type PageState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | ReadyState;

type DriftFilter = 'all' | 'awaiting' | 'acknowledged';

const SEGMENTS = [
  { key: 'synced', label: 'Synced with spec', color: '#22A06B' },
  { key: 'behind', label: 'Behind spec', color: '#E56910' },
  { key: 'noSpec', label: 'No baseline', color: '#8590A2' },
  { key: 'blocked', label: 'Not verified', color: '#C9372C' },
] as const;

/** How often the project page polls for fresh data (milliseconds). */
const POLL_INTERVAL_MS = 3_000;
/** How recently data must have been refreshed to show a "live" indicator (milliseconds). */
const LIVE_THRESHOLD_MS = 10_000;

/** Returns true if the data was refreshed within the live threshold window. */
function isLive(refreshedAt: string): boolean {
  const timestamp = new Date(refreshedAt).getTime();
  if (Number.isNaN(timestamp)) {
    return false;
  }
  return Date.now() - timestamp < LIVE_THRESHOLD_MS;
}

/** Returns a human-readable "time ago" string for the last refresh timestamp. */
function formatSecondsAgo(refreshedAt: string, locale: string): string {
  const timestamp = new Date(refreshedAt).getTime();
  if (Number.isNaN(timestamp)) {
    return 'unknown';
  }
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 5) {
    return 'just now';
  }
  if (seconds < 60) {
    return `${seconds}s ago`;
  }
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(timestamp);
}

export function ProjectPage() {
  const [state, setState] = useState<PageState>({ status: 'loading' });
  const refreshing = useRef(false);

  useEffect(() => {
    void view.theme.enable();
  }, []);

  const load = useCallback(async () => {
    if (refreshing.current) {
      return;
    }
    refreshing.current = true;
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('preview')) {
      setState({
        status: 'ready',
        drift: previewDrift,
        siteUrl: 'https://example.atlassian.net',
        locale: 'en-US',
        refreshing: false,
        refreshedAt: new Date().toISOString(),
        refreshError: null,
      });
      refreshing.current = false;
      return;
    }
    setState((current) => current.status === 'ready'
      ? { ...current, refreshing: true, refreshError: null }
      : { status: 'loading' });
    try {
      const [drift, context] = await Promise.all([getProjectDrift(), view.getContext()]);
      setState({
        status: 'ready',
        drift,
        siteUrl: context.siteUrl,
        locale: context.locale,
        refreshing: false,
        refreshedAt: new Date().toISOString(),
        refreshError: null,
      });
    } catch (error) {
      const message = errorMessage(error);
      setState((current) => current.status === 'ready'
        ? { ...current, refreshing: false, refreshError: message }
        : { status: 'error', message });
    } finally {
      refreshing.current = false;
    }
  }, []);

  useEffect(() => {
    void load();
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void load();
      }
    };
    const interval = window.setInterval(refreshIfVisible, POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', refreshIfVisible);
    window.addEventListener('focus', refreshIfVisible);
    window.addEventListener('blur', () => {
      // Tab hidden: polling continues but will skip when not visible
    });
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshIfVisible);
      window.removeEventListener('focus', refreshIfVisible);
      window.removeEventListener('blur', () => {});
    };
  }, [load]);

  if (state.status === 'loading') {
    return (
      <div className="specpin-loading">
        <Spinner size="large" label="Checking specifications" />
      </div>
    );
  }

  if (state.status === 'error') {
    return (
      <main className="specpin-project">
        <SectionMessage appearance="error" title="SpecPin could not check this project">
          <p>{state.message}</p>
        </SectionMessage>
        <div className="specpin-retry">
          <Button appearance="primary" onClick={() => void load()}>Try again</Button>
        </div>
      </main>
    );
  }

  return <Dashboard state={state} onRefresh={() => void load()} />;
}

function Dashboard({ state, onRefresh }: { state: ReadyState; onRefresh: () => void }) {
  const { drift } = state;
  const { coverage } = drift;
  const [filter, setFilter] = useState<DriftFilter>('all');
  const visibleRows = drift.rows.filter((row) => (
    filter === 'all'
    || (filter === 'awaiting' && !row.acknowledged)
    || (filter === 'acknowledged' && row.acknowledged)
  ));

  return (
    <main className="specpin-project">
      <div className="specpin-toolbar">
        <p>
          Specification consistency for in-progress work in {drift.projectKey}. Review changed specs before work continues.
        </p>
        <Button appearance="default" isDisabled={state.refreshing} onClick={onRefresh}>
          {state.refreshing ? 'Refreshing…' : 'Refresh'}
        </Button>
      </div>
      <p className="specpin-refresh-note">
        {state.refreshing
          ? 'Refreshing project data…'
          : (
            <>
              Updated {formatSecondsAgo(state.refreshedAt, state.locale)}
              {isLive(state.refreshedAt) && (
                <span className="specpin-live"> · ● live</span>
              )}
              · automatically refreshes every {POLL_INTERVAL_MS / 1000}s
            </>
          )}
      </p>
      {state.refreshError ? (
        <div className="specpin-banner">
          <SectionMessage appearance="warning" title="Showing the last successful check">
            <p>{state.refreshError} SpecPin will retry automatically.</p>
          </SectionMessage>
        </div>
      ) : null}

      <section className="specpin-stats" aria-label="Specification summary">
        <Stat icon="work" value={coverage.inProgress} label="Work items checked" />
        <Stat
          icon="behind"
          value={new Set(drift.rows.map((row) => row.issueId)).size}
          label="Affected work items"
        />
        <Stat icon="behind" value={coverage.awaitingReview} label="Specifications awaiting review" />
        <Stat icon="synced" value={coverage.acknowledged} label="Specifications acknowledged" />
        <Stat icon="none" value={coverage.noSpec} label="Missing baseline" />
      </section>

      {drift.truncated ? (
        <div className="specpin-banner">
          <SectionMessage appearance="information" title="Recent work only">
            <p>These numbers cover the 50 most recently updated items in progress. Older items were not included.</p>
          </SectionMessage>
        </div>
      ) : null}

      <CoverageStrip coverage={coverage} />

      <section className="specpin-panel specpin-work" aria-label="Work affected by specification changes">
        <h2>Needs a look</h2>
        <p className="specpin-panel-note">
          Compare the page. Acknowledgements are tracked separately for each work-item assignee.
        </p>
        <div className="specpin-filters" role="group" aria-label="Filter affected work">
          <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
            All ({drift.rows.length})
          </button>
          <button type="button" aria-pressed={filter === 'awaiting'} onClick={() => setFilter('awaiting')}>
            Unacknowledged ({coverage.awaitingReview})
          </button>
          <button type="button" aria-pressed={filter === 'acknowledged'} onClick={() => setFilter('acknowledged')}>
            Acknowledged ({coverage.acknowledged})
          </button>
        </div>
        {drift.rows.length === 0 ? (
          <p className="specpin-empty">
            {coverage.inProgress === 0
              ? 'Nothing is in progress, so there is no specification to pin yet.'
              : 'No linked specification has changed since work started.'}
          </p>
        ) : visibleRows.length === 0 ? (
          <p className="specpin-empty">No affected work matches this filter.</p>
        ) : (
          groupByPage(drift, visibleRows).map((group) => (
            <div className="specpin-group" key={group.page.pageId}>
              <div className="specpin-group-head">
                <h3>{group.page.pageTitle}</h3>
                <span>{group.rows.length === 1 ? '1 work item behind' : `${group.rows.length} work items behind`}</span>
              </div>
              {group.rows.map((row) => (
                <ReviewCard
                  key={`${row.issueId}:${row.pageId}`}
                  row={row}
                  siteUrl={state.siteUrl}
                  locale={state.locale}
                />
              ))}
            </div>
          ))
        )}
      </section>

      <section className="specpin-panel specpin-work" aria-label="Work with no pinned baseline">
        <h2>No pinned baseline</h2>
        <p className="specpin-panel-note">
          In-progress work with no saved starting version. Open each issue to confirm its linked specification and establish the baseline.
        </p>
        {drift.unpinned.length === 0 ? (
          <p className="specpin-empty">Every checked work item has a starting-version baseline.</p>
        ) : (
          drift.unpinned.map((item) => (
            <UnpinnedCard key={item.issueId} item={item} siteUrl={state.siteUrl} />
          ))
        )}
      </section>

      {drift.unreadablePages > 0 || drift.verificationUnavailablePages > 0 ? (
        <div className="specpin-banner">
          <SectionMessage appearance="warning" title="Some specifications could not be verified">
            <p>
              {drift.unreadablePages > 0
                ? `${drift.unreadablePages} linked page(s) are inaccessible. `
                : ''}
              {drift.verificationUnavailablePages > 0
                ? `${drift.verificationUnavailablePages} linked page(s) had a verification error.`
                : ''}
              {' '}Unavailable pages are not treated as current.
            </p>
          </SectionMessage>
        </div>
      ) : null}

      <p className="specpin-scope">
        SpecPin connects work items to their starting specification and makes review status visible.
        It does not infer pull requests, releases, or other delivery relationships.
      </p>
    </main>
  );
}

function Stat({ icon, value, label }: { icon: 'work' | 'synced' | 'behind' | 'none'; value: number; label: string }) {
  return (
    <article className="specpin-stat">
      <span className="specpin-stat-icon" aria-hidden="true">{statIcon(icon)}</span>
      <div>
        <strong>{value}</strong>
        <span>{label}</span>
      </div>
    </article>
  );
}

function CoverageStrip({ coverage }: { coverage: ProjectCoverage }) {
  const total = coverage.inProgress;

  return (
    <section className="specpin-strip" aria-label="Specification coverage">
      <div className="specpin-strip-bar" aria-hidden="true">
        {total === 0 ? null : SEGMENTS.map((segment) => {
          const value = coverage[segment.key];
          if (value === 0) {
            return null;
          }
          return <i key={segment.key} style={{ width: `${(value / total) * 100}%`, background: segment.color }} />;
        })}
      </div>
      <ul className="specpin-legend">
        {SEGMENTS.filter((segment) => coverage[segment.key] > 0 || segment.key === 'behind' || segment.key === 'synced').map((segment) => (
          <li key={segment.key}>
            <span>
              <i className="specpin-swatch" style={{ background: segment.color }} />
              {segment.label}
            </span>
            <b>{coverage[segment.key]}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ReviewCard({ row, siteUrl, locale }: { row: ProjectDriftRow; siteUrl: string; locale: string }) {
  const issueUrl = `${siteUrl}/browse/${row.issueKey}`;
  const compareUrl = row.comparisonUrl ?? compareFromSite(siteUrl, row);
  const behind = row.versionsBehind === 1 ? '1 version behind' : `${row.versionsBehind} versions behind`;

  return (
    <article className="specpin-review">
      <div className="specpin-review-top">
        <a className="specpin-issue" href={issueUrl} onClick={(event) => openInProduct(event, issueUrl)}>
          {row.issueKey}
        </a>
        <Lozenge appearance="inprogress">{row.statusName}</Lozenge>
        <span className="specpin-gap">{behind}</span>
      </div>
      <h3>{row.summary}</h3>
      <div className="specpin-chips" aria-label={`Started at version ${row.pinnedVersion}, now version ${row.currentVersion}`}>
        <span>Started v{row.pinnedVersion}</span>
        <span className="specpin-chip-arrow" aria-hidden="true">→</span>
        <span className="specpin-chip-now">Now v{row.currentVersion}</span>
      </div>
      <div className="specpin-review-foot">
        <p>
          {row.assigneeName ?? 'Unassigned'}
          <span aria-hidden="true"> · </span>
          {row.acknowledged
            ? 'Assignee acknowledged latest'
            : row.assigneeAccountId ? 'Awaiting assignee review' : 'No assignee to confirm review'}
          <span aria-hidden="true"> · </span>
          {formatDetected(row.changedAt, locale)}
        </p>
        <div className="specpin-review-links">
          {compareUrl ? (
            <button type="button" className="specpin-textlink" onClick={() => void router.navigate(compareUrl)}>
              Compare versions
            </button>
          ) : null}
          <button type="button" className="specpin-textlink" onClick={() => void router.navigate(issueUrl)}>
            Open work item
          </button>
        </div>
      </div>
    </article>
  );
}

function UnpinnedCard({ item, siteUrl }: { item: ProjectUnpinnedWork; siteUrl: string }) {
  const issueUrl = `${siteUrl}/browse/${item.issueKey}`;

  return (
    <article className="specpin-unpinned">
      <div>
        <div className="specpin-review-top">
          <a className="specpin-issue" href={issueUrl} onClick={(event) => openInProduct(event, issueUrl)}>
            {item.issueKey}
          </a>
          <Lozenge appearance="inprogress">{item.statusName}</Lozenge>
        </div>
        <h3>{item.summary}</h3>
        <p>{item.assigneeName ?? 'Unassigned'}</p>
      </div>
      <button type="button" className="specpin-textlink" onClick={() => void router.navigate(issueUrl)}>
        Open work item
      </button>
    </article>
  );
}

function groupByPage(
  drift: ProjectDriftResponse,
  visibleRows: ProjectDriftRow[],
): Array<{ page: ProjectPageShare; rows: ProjectDriftRow[] }> {
  const rowsByPage = new Map<string, ProjectDriftRow[]>();
  for (const row of visibleRows) {
    const current = rowsByPage.get(row.pageId) ?? [];
    current.push(row);
    rowsByPage.set(row.pageId, current);
  }
  return drift.pages.flatMap((page) => {
    const rows = rowsByPage.get(page.pageId) ?? [];
    return rows.length === 0 ? [] : [{ page, rows }];
  });
}

function statIcon(icon: 'work' | 'synced' | 'behind' | 'none') {
  if (icon === 'synced') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="2" />
        <path d="M8.5 12.2 11 14.5 15.5 9.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (icon === 'behind') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="2" />
        <path d="M12 8v5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="12" cy="16" r="1" fill="currentColor" />
      </svg>
    );
  }
  if (icon === 'none') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
        <path d="M7 4.5h7.2L19 9.2V19.5H7z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
        <path d="M14 4.5V9h5" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
      <rect x="4" y="5" width="16" height="14" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M8 9h8M8 13h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function compareFromSite(siteUrl: string, row: ProjectDriftRow): string | null {
  try {
    return buildCompareUrl(new URL(siteUrl).origin, row.pageId, row.pinnedVersion, row.currentVersion);
  } catch {
    return null;
  }
}

function openInProduct(event: { preventDefault: () => void }, url: string) {
  event.preventDefault();
  void router.navigate(url);
}

function formatDetected(value: string | null, locale: string): string {
  if (!value) {
    return 'Change time unavailable';
  }
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) {
    return 'Change time unavailable';
  }
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) {
    return 'Detected just now';
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `Detected ${minutes} min ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `Detected ${hours} hr ago`;
  }
  return `Detected ${new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(timestamp)}`;
}

const previewDrift: ProjectDriftResponse = {
  projectKey: 'SP',
  scannedIssues: 4,
  truncated: false,
  unreadablePages: 0,
  verificationUnavailablePages: 0,
  coverage: {
    inProgress: 4,
    synced: 0,
    behind: 2,
    acknowledged: 0,
    awaitingReview: 2,
    noSpec: 2,
    blocked: 0,
  },
  unpinned: [
    {
      issueId: '10020',
      issueKey: 'SP-20',
      summary: 'Write the export acceptance tests',
      assigneeName: 'Ada Lovelace',
      assigneeAccountId: 'ada-account',
      statusName: 'In Progress',
    },
    {
      issueId: '10003',
      issueKey: 'SP-3',
      summary: 'Ship the checklist',
      assigneeName: null,
      assigneeAccountId: null,
      statusName: 'In Progress',
    },
  ],
  pages: [
    { pageId: '10', pageTitle: 'Getting started in Confluence', synced: 0, behind: 1, blocked: 0 },
    { pageId: '11', pageTitle: 'Release checklist spec', synced: 0, behind: 1, blocked: 0 },
  ],
  rows: [
    {
      issueId: '10001',
      issueKey: 'SP-4701',
      summary: 'Node 1',
      assigneeName: null,
      assigneeAccountId: null,
      statusName: 'In Progress',
      pageId: '10',
      pageTitle: 'Getting started in Confluence',
      pinnedVersion: 4,
      currentVersion: 5,
      versionsBehind: 1,
      comparisonUrl: 'https://example.atlassian.net/wiki/pages/diffpagesbyversion.action?pageId=10',
      pinnedAt: '2026-11-10T09:24:00.000Z',
      changedAt: '2026-12-06T16:30:00.000Z',
      acknowledged: false,
      acknowledgedAt: null,
    },
    {
      issueId: '10002',
      issueKey: 'SP-10224',
      summary: 'Build the release checklist app',
      assigneeName: 'Farah Helali',
      assigneeAccountId: 'farah-account',
      statusName: 'In Progress',
      pageId: '11',
      pageTitle: 'Release checklist spec',
      pinnedVersion: 1,
      currentVersion: 2,
      versionsBehind: 1,
      comparisonUrl: 'https://example.atlassian.net/wiki/pages/diffpagesbyversion.action?pageId=11',
      pinnedAt: '2026-11-15T09:00:00.000Z',
      changedAt: '2026-12-06T18:00:00.000Z',
      acknowledged: false,
      acknowledgedAt: null,
    },
  ],
};
