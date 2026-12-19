import Button from '@atlaskit/button/new';
import Lozenge from '@atlaskit/lozenge';
import SectionMessage from '@atlaskit/section-message';
import Spinner from '@atlaskit/spinner';
import { router, view } from '@forge/bridge';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProjectCoverage, ProjectDriftResponse, ProjectDriftRow, ProjectPageShare, ProjectUnpinnedWork } from '@shared/contract';
import { buildCompareUrl } from '@shared/links';
import { errorMessage, getProjectDrift } from '../api';
import specpinIcon from '../media/specpin-icon.svg';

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
  const [showAllUnpinned, setShowAllUnpinned] = useState(false);
  const visibleRows = drift.rows.filter((row) => (
    filter === 'all'
    || (filter === 'awaiting' && !row.acknowledged)
    || (filter === 'acknowledged' && row.acknowledged)
  ));

  return (
    <main className="specpin-project">
      <header
          className="specpin-toolbar"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            padding: '14px 16px',
            borderRadius: '10px',
            background: 'var(--ds-surface-raised, rgba(133, 144, 162, 0.06))',
            border: '1px solid var(--ds-border, rgba(133, 144, 162, 0.2))',
            marginBottom: '16px',
          }}
      >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: '240px', flex: '1 1 320px' }}>
              <img
                  src={specpinIcon}
                  alt="SpecPin"
                  style={{ width: '40px', height: '40px', flexShrink: 0 }}
              />
              <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <h1
                          style={{
                              margin: 0,
                              fontSize: '18px',
                              fontWeight: 600,
                              lineHeight: 1.25,
                              color: 'var(--ds-text, inherit)',
                          }}
                      >
                          SpecPin
                      </h1>
                      <Lozenge appearance="inprogress">{drift.projectKey}</Lozenge>
                      <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--ds-text-subtle, #626F86)' }}>
                · Baseline & review status
              </span>
                  </div>
                  <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--ds-text-subtle, #626F86)' }}>
                      Tracks in-progress work against its starting Confluence baseline so teams review changes before shipping.
                  </p>
              </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span
              title={`Auto-syncs every ${POLL_INTERVAL_MS / 1000}s`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '4px 10px',
                borderRadius: '999px',
                fontSize: '12px',
                fontWeight: 500,
                background: isLive(state.refreshedAt)
                    ? 'var(--ds-background-success, rgba(34, 160, 107, 0.12))'
                    : 'var(--ds-background-neutral, rgba(133, 144, 162, 0.12))',
                color: isLive(state.refreshedAt)
                    ? 'var(--ds-text-success, #22A06B)'
                    : 'var(--ds-text-subtle, #626F86)',
                border: `1px solid ${
                    isLive(state.refreshedAt)
                        ? 'var(--ds-border-success, rgba(34, 160, 107, 0.35))'
                        : 'var(--ds-border, rgba(133, 144, 162, 0.25))'
                }`,
              }}
          >
            <span
                aria-hidden="true"
                style={{
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  background: isLive(state.refreshedAt) ? '#22A06B' : '#8590A2',
                  display: 'inline-block',
                }}
            />
            {isLive(state.refreshedAt) ? 'Live sync' : `Updated ${formatSecondsAgo(state.refreshedAt, state.locale)}`}
          </span>

          <Button appearance="default" spacing="compact" onClick={onRefresh}>
            Refresh
          </Button>
        </div>
      </header>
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
            groupByPage(drift, visibleRows).map((group) => {
          const unreviewedCount = group.rows.filter((r) => !r.acknowledged).length;
          return (
          <div className="specpin-group" key={group.page.pageId}>
        <div className="specpin-group-head">
          <h3>{group.page.pageTitle}</h3>
          <span>
                    {unreviewedCount === 0
                        ? 'All acknowledged'
                        : unreviewedCount === 1
                            ? '1 awaiting review'
                            : `${unreviewedCount} awaiting review`}
                  </span>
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
      );
      })
      )}

      </section>

      <section className="specpin-panel specpin-work" aria-label="Work with no pinned baseline">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <h2>No pinned baseline ({drift.unpinned.length})</h2>
            <p className="specpin-panel-note">
              In-progress work with no saved starting version. Open each issue to confirm its linked specification and establish the baseline.
            </p>
          </div>
          {drift.unpinned.length > 3 ? (
              <Button appearance="subtle" spacing="compact" onClick={() => setShowAllUnpinned((v) => !v)}>
                {showAllUnpinned ? 'Show less' : `Show all (${drift.unpinned.length})`}
              </Button>
          ) : null}
        </div>
        {drift.unpinned.length === 0 ? (
            <p className="specpin-empty">Every checked work item has a starting-version baseline.</p>
        ) : (
            (showAllUnpinned ? drift.unpinned : drift.unpinned.slice(0, 3)).map((item) => (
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
  const toneColor =
      icon === 'synced'
          ? 'var(--ds-text-success, #22A06B)'
          : icon === 'behind'
              ? 'var(--ds-text-warning, #E56910)'
              : icon === 'work'
                  ? 'var(--ds-text-information, #1D7AFC)'
                  : 'var(--ds-text-subtlest, #8590A2)';

  const toneBg =
      icon === 'synced'
          ? 'var(--ds-background-success, rgba(34, 160, 107, 0.12))'
          : icon === 'behind'
              ? 'var(--ds-background-warning, rgba(229, 105, 16, 0.12))'
              : icon === 'work'
                  ? 'var(--ds-background-information, rgba(29, 122, 252, 0.12))'
                  : 'var(--ds-background-neutral, rgba(133, 144, 162, 0.12))';

  return (
      <article className="specpin-stat">
      <span
          className="specpin-stat-icon"
          aria-hidden="true"
          style={{
            color: toneColor,
            background: toneBg,
            borderRadius: '8px',
            padding: '8px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
      >
        {statIcon(icon)}
      </span>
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
  const detectedText = formatDetected(row.changedAt, locale);

  const accentBorder = row.acknowledged
      ? 'var(--ds-border-success, #22A06B)'
      : 'var(--ds-border-warning, #E56910)';

  const cardSurface = row.acknowledged
      ? 'var(--ds-background-success, rgba(34, 160, 107, 0.06))'
      : 'var(--ds-surface-raised, transparent)';

  return (
      <article
          className="specpin-review"
          style={{
            borderLeft: `4px solid ${accentBorder}`,
            background: cardSurface,
            transition: 'border-color 150ms ease, background 150ms ease',
          }}
      >
        <div
            className="specpin-review-top"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <a className="specpin-issue" href={issueUrl} onClick={(event) => openInProduct(event, issueUrl)}>
              {row.issueKey}
            </a>
            <Lozenge appearance="inprogress">{row.statusName}</Lozenge>
          </div>

          {row.acknowledged ? (
              <Lozenge appearance="success" isBold>
                ✓ Reviewed v{row.currentVersion}
              </Lozenge>
          ) : (
              <Lozenge appearance="moved" isBold>
                {behind}
              </Lozenge>
          )}
        </div>

        <h3 style={{ marginTop: '6px' }}>{row.summary}</h3>

        <div
            className="specpin-chips"
            aria-label={`Started at version ${row.pinnedVersion}, now version ${row.currentVersion}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginTop: '6px' }}
        >
          <span>Started v{row.pinnedVersion}</span>
          <span className="specpin-chip-arrow" aria-hidden="true">→</span>
          <span
              className="specpin-chip-now"
              style={
                row.acknowledged
                    ? {
                      background: 'var(--ds-background-success, rgba(34, 160, 107, 0.2))',
                      color: 'var(--ds-text-success, #4BCE97)',
                      border: '1px solid var(--ds-border-success, #22A06B)',
                      fontWeight: 600,
                    }
                    : undefined
              }
          >
            Now v{row.currentVersion}
          </span>
        </div>

        <div
            className="specpin-review-foot"
            style={{
              marginTop: '12px',
              paddingTop: '10px',
              borderTop: '1px solid var(--ds-border, rgba(133, 144, 162, 0.2))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px',
            }}
        >
          <p style={{ margin: 0 }}>
            <span>{row.assigneeName ?? 'Unassigned'}</span>
            <span aria-hidden="true"> · </span>
            {row.acknowledged ? (
                <span style={{ color: 'var(--ds-text-success, #22A06B)', fontWeight: 500 }}>
              Acknowledged latest
                  {row.acknowledgedAt
                      ? ` (${(formatDetected(row.acknowledgedAt, locale) ?? '').replace('Detected ', '')})`
                      : ''}
            </span>
            ) : (
                <span style={{ color: 'var(--ds-text-warning, #E56910)', fontWeight: 500 }}>
              {row.assigneeAccountId ? 'Awaiting assignee review' : 'No assignee to confirm review'}
            </span>
            )}
            {detectedText ? (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{detectedText}</span>
                </>
            ) : null}
          </p>

          <div className="specpin-review-links" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {compareUrl ? (
                <Button appearance="subtle" spacing="compact" onClick={() => void router.navigate(compareUrl)}>
                  Compare versions
                </Button>
            ) : null}
            <Button appearance="default" spacing="compact" onClick={() => void router.navigate(issueUrl)}>
              Open work item
            </Button>
          </div>
        </div>
      </article>
  );
}

function UnpinnedCard({ item, siteUrl }: { item: ProjectUnpinnedWork; siteUrl: string }) {
  const issueUrl = `${siteUrl}/browse/${item.issueKey}`;

  return (
      <article
          className="specpin-unpinned"
          style={{
            borderLeft: '4px solid var(--ds-border, #8590A2)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
      >
        <div>
          <div className="specpin-review-top" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <a className="specpin-issue" href={issueUrl} onClick={(event) => openInProduct(event, issueUrl)}>
              {item.issueKey}
            </a>
            <Lozenge appearance="inprogress">{item.statusName}</Lozenge>
            <Lozenge appearance="default">No baseline</Lozenge>
          </div>
          <h3 style={{ marginTop: '4px' }}>{item.summary}</h3>
          <p style={{ margin: 0 }}>{item.assigneeName ?? 'Unassigned'}</p>
        </div>
        <Button appearance="subtle" spacing="compact" onClick={() => void router.navigate(issueUrl)}>
          Open work item
        </Button>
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

function formatDetected(value: string | null, locale: string): string | null {
  if (!value) {
    return null;
  }
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) {
    return null;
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
