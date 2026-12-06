import Button from '@atlaskit/button/new';
import Lozenge from '@atlaskit/lozenge';
import SectionMessage from '@atlaskit/section-message';
import Spinner from '@atlaskit/spinner';
import { router, view } from '@forge/bridge';
import { useCallback, useEffect, useState } from 'react';
import type { ProjectCoverage, ProjectDriftResponse, ProjectDriftRow, ProjectPageShare, ProjectUnpinnedWork } from '@shared/contract';
import { buildCompareUrl } from '@shared/links';
import { errorMessage, getProjectDrift } from '../api';

interface ReadyState {
  status: 'ready';
  drift: ProjectDriftResponse;
  siteUrl: string;
  locale: string;
}

type PageState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | ReadyState;

const SEGMENTS = [
  { key: 'synced', label: 'Synced with spec', color: '#22A06B' },
  { key: 'behind', label: 'Behind spec', color: '#E56910' },
  { key: 'noSpec', label: 'No specification', color: '#8590A2' },
  { key: 'blocked', label: 'Page unreadable', color: '#C9372C' },
] as const;

export function ProjectPage() {
  const [state, setState] = useState<PageState>({ status: 'loading' });

  useEffect(() => {
    void view.theme.enable();
  }, []);

  const load = useCallback(async () => {
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('preview')) {
      setState({
        status: 'ready',
        drift: previewDrift,
        siteUrl: 'https://example.atlassian.net',
        locale: 'en-US',
      });
      return;
    }
    setState({ status: 'loading' });
    try {
      const [drift, context] = await Promise.all([getProjectDrift(), view.getContext()]);
      setState({
        status: 'ready',
        drift,
        siteUrl: context.siteUrl,
        locale: context.locale,
      });
    } catch (error) {
      setState({ status: 'error', message: errorMessage(error) });
    }
  }, []);

  useEffect(() => {
    void load();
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

  return (
    <main className="specpin-project">
      <div className="specpin-toolbar">
        <p>
          In-progress work in {drift.projectKey}, checked against the Confluence page it started from.
        </p>
        <Button appearance="default" onClick={onRefresh}>Refresh</Button>
      </div>

      <section className="specpin-stats" aria-label="Specification summary">
        <Stat icon="work" value={coverage.inProgress} label="In progress checked" />
        <Stat icon="synced" value={coverage.synced} label="Synced with spec" />
        <Stat icon="behind" value={coverage.behind} label="Behind spec" />
        <Stat icon="none" value={coverage.noSpec} label="No specification" />
      </section>

      {drift.truncated ? (
        <div className="specpin-banner">
          <SectionMessage appearance="information" title="Recent work only">
            <p>These numbers cover the 50 most recently updated items in progress. Older items were not included.</p>
          </SectionMessage>
        </div>
      ) : null}

      <CoverageStrip coverage={coverage} />

      <section className="specpin-panel specpin-work" aria-label="Work behind its specification">
        <h2>Needs a look</h2>
        <p className="specpin-panel-note">
          Compare the page, then open the work item and choose Acknowledge latest.
        </p>
        {drift.rows.length === 0 ? (
          <p className="specpin-empty">
            {coverage.inProgress === 0
              ? 'Nothing is in progress, so there is no specification to pin yet.'
              : 'Nothing checked here is sitting on an older page.'}
          </p>
        ) : (
          groupByPage(drift).map((group) => (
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

      <section className="specpin-panel specpin-work" aria-label="Work with no specification">
        <h2>No specification</h2>
        <p className="specpin-panel-note">
          In progress, with no Confluence page linked. Link the page this work started from.
        </p>
        {drift.unpinned.length === 0 ? (
          <p className="specpin-empty">Every checked work item has a specification pinned.</p>
        ) : (
          drift.unpinned.map((item) => (
            <UnpinnedCard key={item.issueId} item={item} siteUrl={state.siteUrl} />
          ))
        )}
      </section>

      {drift.unreadablePages > 0 ? (
        <div className="specpin-banner">
          <SectionMessage appearance="warning" title="Some pages could not be read">
            <p>
              {drift.unreadablePages === 1
                ? '1 linked page is hidden from the list because you cannot read it.'
                : `${drift.unreadablePages} linked pages are hidden from the list because you cannot read them.`}
            </p>
          </SectionMessage>
        </div>
      ) : null}

      <p className="specpin-scope">
        Releases, pull requests, and Compass components are not part of this check.
        SpecPin only compares a work item with the Confluence page linked to it.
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
          Pinned {formatPinned(row.pinnedAt, locale)}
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

function groupByPage(drift: ProjectDriftResponse): Array<{ page: ProjectPageShare; rows: ProjectDriftRow[] }> {
  const rowsByPage = new Map<string, ProjectDriftRow[]>();
  for (const row of drift.rows) {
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

function formatPinned(value: string, locale: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
}

const previewDrift: ProjectDriftResponse = {
  projectKey: 'SP',
  scannedIssues: 4,
  truncated: false,
  unreadablePages: 0,
  coverage: { inProgress: 4, synced: 0, behind: 2, noSpec: 2, blocked: 0 },
  unpinned: [
    {
      issueId: '10020',
      issueKey: 'SP-20',
      summary: 'Write the export acceptance tests',
      assigneeName: 'Ada Lovelace',
      statusName: 'In Progress',
    },
    {
      issueId: '10003',
      issueKey: 'SP-3',
      summary: 'Ship the checklist',
      assigneeName: null,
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
      statusName: 'In Progress',
      pageId: '10',
      pageTitle: 'Getting started in Confluence',
      pinnedVersion: 4,
      currentVersion: 5,
      versionsBehind: 1,
      comparisonUrl: 'https://example.atlassian.net/wiki/pages/diffpagesbyversion.action?pageId=10',
      pinnedAt: '2026-11-10T09:24:00.000Z',
    },
    {
      issueId: '10002',
      issueKey: 'SP-10224',
      summary: 'Build the release checklist app',
      assigneeName: 'Farah Helali',
      statusName: 'In Progress',
      pageId: '11',
      pageTitle: 'Release checklist spec',
      pinnedVersion: 1,
      currentVersion: 2,
      versionsBehind: 1,
      comparisonUrl: 'https://example.atlassian.net/wiki/pages/diffpagesbyversion.action?pageId=11',
      pinnedAt: '2026-11-15T09:00:00.000Z',
    },
  ],
};
