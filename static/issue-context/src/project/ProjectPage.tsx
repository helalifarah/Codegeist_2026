import Button from '@atlaskit/button/new';
import Lozenge from '@atlaskit/lozenge';
import SectionMessage from '@atlaskit/section-message';
import Spinner from '@atlaskit/spinner';
import { router, view } from '@forge/bridge';
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
    ProjectCoverage,
    ProjectDriftResponse,
    ProjectDriftRow,
    ProjectPageShare,
    ProjectUnpinnedWork,
} from '@shared/contract';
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
type OversightDimension = 'assignee' | 'specification';

const PAGE_SIZE = 25;
const LIVE_THRESHOLD_MS = 10_000;

const SEGMENTS = [
    { key: 'synced', label: 'Synced with spec', color: 'var(--ds-icon-accent-green, #22a06b)' },
    { key: 'behind', label: 'Behind spec', color: 'var(--ds-icon-accent-teal, #2898bd)' },
    { key: 'noSpec', label: 'No baseline', color: 'var(--ds-background-accent-gray-subtle, #8590a2)' },
    { key: 'blocked', label: 'Not verified', color: 'var(--ds-icon-danger, #c9372c)' },
] as const;

function isLive(refreshedAt: string): boolean {
    const timestamp = new Date(refreshedAt).getTime();
    if (Number.isNaN(timestamp)) {
        return false;
    }
    return Date.now() - timestamp < LIVE_THRESHOLD_MS;
}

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
        setState((current) => (current.status === 'ready'
            ? { ...current, refreshing: true, refreshError: null }
            : { status: 'loading' }));
        try {
            const [drift, context] = await Promise.all([getProjectDrift(), view.getContext()]);
            const totalPrs = drift.rows.reduce((sum, row) => sum + (row.pullRequests?.length ?? 0), 0);
            console.debug('[SpecPin ProjectPage] drift loaded', {
                projectKey: drift.projectKey,
                rowCount: drift.rows.length,
                totalPrs,
                rowsWithPrs: drift.rows
                    .filter((row) => (row.pullRequests?.length ?? 0) > 0)
                    .map((row) => ({
                        issueKey: row.issueKey,
                        prCount: row.pullRequests?.length ?? 0,
                        titles: row.pullRequests?.map((pr) => pr.title ?? pr.id),
                    })),
            });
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
            setState((current) => (current.status === 'ready'
                ? { ...current, refreshing: false, refreshError: message }
                : { status: 'error', message }));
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
        document.addEventListener('visibilitychange', refreshIfVisible);
        window.addEventListener('focus', refreshIfVisible);
        return () => {
            document.removeEventListener('visibilitychange', refreshIfVisible);
            window.removeEventListener('focus', refreshIfVisible);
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
    const [searchQuery, setSearchQuery] = useState('');
    const [oversightBy, setOversightBy] = useState<OversightDimension>('assignee');
    const [selectedEntity, setSelectedEntity] = useState<string | null>(null);
    const [collapsedPages, setCollapsedPages] = useState<Record<string, boolean>>({});
    const [showAckDrawer, setShowAckDrawer] = useState(false);
    const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
    const [showAllUnpinned, setShowAllUnpinned] = useState(false);

    const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
    const normalizedQuery = searchQuery.trim().toLowerCase();

    const matchingRows = drift.rows
        .filter((row) => {
            if (selectedTeamId && !(row.teams ?? []).some((team) => team.teamId === selectedTeamId)) {
                return false;
            }
            if (selectedEntity) {
                const label = oversightBy === 'assignee' ? (row.assigneeName ?? 'Unassigned') : row.pageTitle;
                if (label !== selectedEntity) {
                    return false;
                }
            }
            if (!normalizedQuery) {
                return true;
            }
            const assigneeText = (row.assigneeName ?? 'unassigned').toLowerCase();
            const teamText = (row.teams ?? []).map((team) => team.teamName ?? '').join(' ').toLowerCase();
            const prText = (row.pullRequests ?? []).map((pr) => pr.title ?? '').join(' ').toLowerCase();
            return (
                row.issueKey.toLowerCase().includes(normalizedQuery)
                || row.summary.toLowerCase().includes(normalizedQuery)
                || row.pageTitle.toLowerCase().includes(normalizedQuery)
                || assigneeText.includes(normalizedQuery)
                || teamText.includes(normalizedQuery)
                || prText.includes(normalizedQuery)
            );
        })
        .sort((a, b) => {
            if (b.versionsBehind !== a.versionsBehind) {
                return b.versionsBehind - a.versionsBehind;
            }
            const timeA = a.changedAt ? new Date(a.changedAt).getTime() : 0;
            const timeB = b.changedAt ? new Date(b.changedAt).getTime() : 0;
            return timeB - timeA;
        });

    const uniqueMatchingIssues = new Set(matchingRows.map((row) => row.issueId)).size;
    const selectedTeamLabel = selectedTeamId
        ? (drift.affectedTeams?.find((team) => team.teamId === selectedTeamId)?.teamName ?? 'Unnamed team')
        : null;
    const unacknowledgedRows = matchingRows.filter((row) => !row.acknowledged);
    const acknowledgedRows = matchingRows.filter((row) => row.acknowledged);
    const primaryRows = filter === 'acknowledged' ? acknowledgedRows : unacknowledgedRows;
    const paginatedPrimaryRows = primaryRows.slice(0, visibleLimit);
    const hasMorePrimary = primaryRows.length > visibleLimit;

    const syncTone = state.refreshError ? 'error' : isLive(state.refreshedAt) ? 'live' : 'idle';
    const syncLabel = state.refreshError
        ? 'Sync delayed'
        : isLive(state.refreshedAt)
            ? 'Live sync'
            : `Updated ${formatSecondsAgo(state.refreshedAt, state.locale)}`;

    const togglePageCollapsed = (pageId: string) => {
        setCollapsedPages((prev) => ({ ...prev, [pageId]: !prev[pageId] }));
    };

    function buildConfluencePageUrl(siteUrl: string, pageId: string): string | null {
        try {
            const origin = new URL(siteUrl).origin;
            return `${origin}/wiki/pages/viewpage.action?pageId=${encodeURIComponent(pageId)}`;
        } catch {
            return null;
        }
    }
    const openConfluencePage = (pageId: string) => {
        const url = buildConfluencePageUrl(state.siteUrl, pageId);
        if (url) {
            void router.open(url);
        }
    };
    return (
        <main className="specpin-project">
            <header className="specpin-toolbar">
                <div className="specpin-brand">
                    <img src={specpinIcon} alt="SpecPin" className="specpin-brand-icon" />
                    <div>
                        <div className="specpin-brand-title">
                            <h1>SpecPin</h1>
                            <Lozenge appearance="inprogress">{drift.projectKey}</Lozenge>
                            <span className="specpin-brand-sub">Baseline &amp; review status</span>
                        </div>
                        <p className="specpin-brand-desc">
                            Tracks in-progress work against its starting Confluence baseline so teams review changes before shipping.
                        </p>
                    </div>
                </div>

                <div className="specpin-toolbar-actions">
          <span
              className="specpin-sync-pill"
              data-tone={syncTone}
              title="Syncs on load, focus, or refresh"
          >
            <i className="specpin-sync-dot" aria-hidden="true" />
              {syncLabel}
          </span>
                    <Button appearance="subtle" spacing="compact" onClick={onRefresh}>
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
                <Stat icon="clock" value={coverage.awaitingReview} label="Awaiting review" />
                <Stat icon="synced" value={coverage.acknowledged} label="Acknowledged" />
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

            <div className="specpin-layout">
                <section
                    className="specpin-panel"
                    aria-label="Work affected by specification changes"
                >
                    <div className="specpin-panel-head">
                        <div>
                            <h2>Needs a look</h2>
                            <p className="specpin-panel-note">
                                Grouped by Confluence spec, highest drift first
                                {matchingRows.length !== uniqueMatchingIssues
                                    ? ` · ${uniqueMatchingIssues} ${uniqueMatchingIssues === 1 ? 'item' : 'items'} across ${matchingRows.length} spec links`
                                    : ''}
                                . Acknowledgements are tracked per assignee.
                            </p>
                        </div>

                        <div className="specpin-filters" role="group" aria-label="Filter affected work">
                            <button
                                type="button"
                                aria-pressed={filter === 'all'}
                                onClick={() => {
                                    setFilter('all');
                                    setVisibleLimit(PAGE_SIZE);
                                }}
                            >
                                All ({matchingRows.length})
                            </button>
                            <button
                                type="button"
                                aria-pressed={filter === 'awaiting'}
                                onClick={() => {
                                    setFilter('awaiting');
                                    setVisibleLimit(PAGE_SIZE);
                                }}
                            >
                                Unacknowledged ({unacknowledgedRows.length})
                            </button>
                            <button
                                type="button"
                                aria-pressed={filter === 'acknowledged'}
                                onClick={() => {
                                    setFilter('acknowledged');
                                    setVisibleLimit(PAGE_SIZE);
                                }}
                            >
                                Acknowledged ({acknowledgedRows.length})
                            </button>
                        </div>
                    </div>

                    <div className="specpin-controls">
                        <label className="specpin-search">
                            <SearchIcon />
                            <input
                                type="search"
                                value={searchQuery}
                                onChange={(e) => {
                                    setSearchQuery(e.target.value);
                                    setVisibleLimit(PAGE_SIZE);
                                }}
                                placeholder="Search issue key, spec title, assignee, team, or PR…"                                aria-label="Filter affected work items"
                            />
                        </label>

                        {selectedEntity || selectedTeamId ? (
                            <button
                                type="button"
                                className="specpin-active-chip"
                                onClick={() => {
                                    setSelectedEntity(null);
                                    setSelectedTeamId(null);
                                    setVisibleLimit(PAGE_SIZE);
                                }}
                                title="Clear selection filter"
                            >
                            <span>
                                {selectedTeamId
                                    ? 'Team'
                                    : oversightBy === 'assignee'
                                    ? 'Assignee'
                                    : 'Spec'}
                                    : <strong>{selectedTeamId ? selectedTeamLabel : selectedEntity}</strong>
                            </span>
                                <span aria-hidden="true">×</span>
                            </button>
                        ) : null}
                    </div>

                    {drift.rows.length === 0 ? (
                        <p className="specpin-empty">
                            {coverage.inProgress === 0
                                ? 'Nothing is in progress, so there is no specification to pin yet.'
                                : 'No linked specification has changed since work started.'}
                        </p>
                    ) : paginatedPrimaryRows.length === 0 ? (
                        <p className="specpin-empty">
                            {filter !== 'acknowledged' && acknowledgedRows.length > 0
                                ? 'All caught up — no unreviewed specification changes match this filter.'
                                : 'No affected work matches this filter.'}
                        </p>
                    ) : (
                        groupByPage(drift, paginatedPrimaryRows).map((group) => {
                            const isCollapsed = Boolean(collapsedPages[group.page.pageId]);
                            const unreviewedCount = group.rows.filter((r) => !r.acknowledged).length;
                            const hasPending = unreviewedCount > 0;
                            const pageUrl = buildConfluencePageUrl(state.siteUrl, group.page.pageId) ?? '#';

                            return (
                                <div className="specpin-group" key={group.page.pageId}>
                                    <div className="specpin-group-head">
                                        <button
                                            type="button"
                                            className="specpin-group-toggle"
                                            onClick={() => togglePageCollapsed(group.page.pageId)}
                                            aria-expanded={!isCollapsed}
                                            aria-label={isCollapsed ? `Expand ${group.page.pageTitle}` : `Collapse ${group.page.pageTitle}`}
                                        >
                                            <ChevronIcon collapsed={isCollapsed} />
                                        </button>

                                        <span
                                            className="specpin-spec-icon"
                                            data-tone={hasPending ? 'teal' : 'green'}
                                            aria-hidden="true"
                                        >
                      <PageIcon />
                    </span>

                                        <div className="specpin-spec-meta">
                                            <span className="specpin-spec-eyebrow">Confluence spec</span>
                                            <a
                                                className="specpin-spec-link"
                                                href={pageUrl}
                                                onClick={(e) => {
                                                    e.preventDefault();
                                                    openConfluencePage(group.page.pageId);
                                                }}
                                            >
                                                <span>{group.page.pageTitle}</span>
                                                <ExternalIcon />
                                            </a>
                                        </div>

                                        <span className={`specpin-pill ${hasPending ? 'specpin-pill-teal' : 'specpin-pill-green'}`}>
                      {hasPending
                          ? `${unreviewedCount} awaiting review`
                          : `${group.rows.length} acknowledged`}
                    </span>
                                    </div>

                                    {!isCollapsed
                                        ? group.rows.map((row) => (
                                            <ReviewCard
                                                key={`${row.issueId}:${row.pageId}`}
                                                row={row}
                                                siteUrl={state.siteUrl}
                                                locale={state.locale}
                                            />
                                        ))
                                        : null}
                                </div>
                            );
                        })
                    )}

                    {hasMorePrimary ? (
                        <div className="specpin-more">
                            <Button appearance="subtle" spacing="compact" onClick={() => setVisibleLimit((n) => n + PAGE_SIZE)}>
                                Show {Math.min(PAGE_SIZE, primaryRows.length - visibleLimit)} more ({primaryRows.length - visibleLimit} remaining)
                            </Button>
                        </div>
                    ) : null}

                    {filter === 'all' && acknowledgedRows.length > 0 ? (
                        <div className="specpin-ack-section">
                            <button
                                type="button"
                                className="specpin-ack-toggle"
                                onClick={() => setShowAckDrawer((open) => !open)}
                                aria-expanded={showAckDrawer}
                            >
                <span className="specpin-ack-toggle-left">
                  <ChevronIcon collapsed={!showAckDrawer} />
                  <span className="specpin-ack-check" aria-hidden="true">
                    <CheckIcon />
                  </span>
                  <span>Acknowledged ({acknowledgedRows.length})</span>
                </span>
                                <span className="specpin-ack-toggle-right">
                  {showAckDrawer ? 'Hide' : 'Show reviewed'}
                </span>
                            </button>

                            {showAckDrawer ? (
                                <div className="specpin-ack-list">
                                    {acknowledgedRows.map((row) => (
                                        <ReviewCard
                                            key={`ack:${row.issueId}:${row.pageId}`}
                                            row={row}
                                            siteUrl={state.siteUrl}
                                            locale={state.locale}
                                            showSpecLabel
                                        />
                                    ))}
                                </div>
                            ) : null}
                        </div>
                    ) : null}
                </section>

                <div className="specpin-rail">
                    <DriftOversightCard
                        rows={drift.rows}
                        dimension={oversightBy}
                        selectedEntity={selectedEntity}
                        onChangeDimension={(next) => {
                            setOversightBy(next);
                            setSelectedEntity(null);
                            setVisibleLimit(PAGE_SIZE);
                        }}
                        onSelectEntity={(entity) => {
                            setSelectedTeamId(null);
                            setSelectedEntity((current) => (current === entity ? null : entity));
                            setVisibleLimit(PAGE_SIZE);
                        }}
                    />

                    <TeamImpactCard
                        rows={drift.rows}
                        graphAvailable={Boolean(drift.graphAvailable)}
                        selectedTeamId={selectedTeamId}
                        onSelectTeam={(teamId) => {
                            setSelectedEntity(null);
                            setSelectedTeamId((current) => (current === teamId ? null : teamId));
                            setVisibleLimit(PAGE_SIZE);
                        }}
                    />
                </div>
            </div>

            <section className="specpin-panel specpin-unpinned-panel" aria-label="Work with no pinned baseline">
                <div className="specpin-panel-head">
                    <div>
                        <h2>No pinned baseline ({drift.unpinned.length})</h2>
                        <p className="specpin-panel-note">
                            In-progress work without a saved starting version. Open each issue to confirm its linked specification.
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
                    <div className="specpin-unpinned-list">
                        {(showAllUnpinned ? drift.unpinned : drift.unpinned.slice(0, 3)).map((item) => (
                            <UnpinnedCard key={item.issueId} item={item} siteUrl={state.siteUrl} />
                        ))}
                    </div>
                )}
            </section>

            {drift.unreadablePages > 0 || drift.verificationUnavailablePages > 0 ? (
                <div className="specpin-banner">
                    <SectionMessage appearance="warning" title="Some specifications could not be verified">
                        <p>
                            {drift.unreadablePages > 0 ? `${drift.unreadablePages} linked page(s) are inaccessible. ` : ''}
                            {drift.verificationUnavailablePages > 0
                                ? `${drift.verificationUnavailablePages} linked page(s) had a verification error.`
                                : ''}
                            {' '}Unavailable pages are not treated as current.
                        </p>
                    </SectionMessage>
                </div>
            ) : null}

            <p className="specpin-scope">
                SpecPin tracks starting specification baselines across Jira and Confluence and surfaces team &amp; delivery impact via Teamwork Graph.
            </p>
        </main>
    );
}

function Stat({ icon, value, label }: { icon: 'work' | 'synced' | 'behind' | 'clock' | 'none'; value: number; label: string }) {
    const tone = icon === 'synced'
        ? 'green'
        : icon === 'behind' || icon === 'clock'
            ? 'teal'
            : icon === 'work'
                ? 'info'
                : 'neutral';

    return (
        <article className="specpin-stat" data-tone={tone}>
      <span className="specpin-stat-icon" aria-hidden="true">
        {statIcon(icon)}
      </span>
            <div className="specpin-stat-body">
                <strong>{value}</strong>
                <span>{label}</span>
            </div>
        </article>
    );
}

function CoverageStrip({ coverage }: { coverage: ProjectCoverage }) {
    const segmentSum = SEGMENTS.reduce((sum, segment) => sum + coverage[segment.key], 0);
    const denom = segmentSum > 0 ? segmentSum : coverage.inProgress;
    const baselinedCount = Math.max(0, coverage.inProgress - coverage.noSpec);
    const baselinePct = coverage.baselineCoveragePct
        ?? (coverage.inProgress > 0 ? Math.round((baselinedCount / coverage.inProgress) * 100) : null);
    const freshnessPct = coverage.freshnessPct
        ?? (baselinedCount > 0 ? Math.round((coverage.synced / baselinedCount) * 100) : null);

    return (
        <section className="specpin-strip" aria-label="Baseline coverage">
            <div className="specpin-strip-head">
                <div className="specpin-strip-title">
                    <strong>Baseline coverage</strong>
                    <span
                        className={`specpin-pill ${baselinePct === null ? 'specpin-pill-neutral' : 'specpin-pill-teal'}`}
                        title="Percentage of checked work items with a pinned Confluence baseline"
                    >
                        {baselinePct === null ? 'No baselines yet' : `${baselinePct}% baselined`}
                    </span>
                    <span
                        className="specpin-pill specpin-pill-neutral"
                        title="Share of baselined items still matching the latest spec"
                    >
                        {freshnessPct === null ? 'Freshness N/A' : `${freshnessPct}% fresh`}
                    </span>
                </div>

                <ul className="specpin-legend">
                    {SEGMENTS.filter(
                        (segment) => coverage[segment.key] > 0 || segment.key === 'behind' || segment.key === 'synced',
                    ).map((segment) => (
                        <li key={segment.key}>
                            <i className="specpin-swatch" style={{ background: segment.color }} aria-hidden="true" />
                            <span>{segment.label}</span>
                            <b>{coverage[segment.key]}</b>
                        </li>
                    ))}
                </ul>
            </div>

            <div className="specpin-strip-bar" aria-hidden="true">
                {denom === 0 ? null : SEGMENTS.map((segment) => {
                    const value = coverage[segment.key];
                    if (value === 0) {
                        return null;
                    }
                    return (
                        <i
                            key={segment.key}
                            style={{ width: `${(value / denom) * 100}%`, background: segment.color }}
                        />
                    );
                })}
            </div>
        </section>
    );
}
function AssigneeAvatar({ name }: { name: string | null }) {
    if (!name) {
        return (
            <span className="specpin-avatar specpin-avatar-empty" aria-hidden="true" title="Unassigned">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="2" />
          <path d="M5 20c1.5-3.5 4.2-5 7-5s5.5 1.5 7 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </span>
        );
    }

    const parts = name.trim().split(/\s+/);
    const initials = (parts.length > 1
            ? `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`
            : name.slice(0, 2)
    ).toUpperCase();

    return (
        <span className="specpin-avatar" aria-hidden="true" title={name}>
      {initials}
    </span>
    );
}

function ReviewCard({
                        row,
                        siteUrl,
                        locale,
                        showSpecLabel = false,
                    }: {
    row: ProjectDriftRow;
    siteUrl: string;
    locale: string;
    showSpecLabel?: boolean;
}) {
    const issueUrl = `${siteUrl}/browse/${row.issueKey}`;
    const compareUrl = row.comparisonUrl ?? compareFromSite(siteUrl, row);
    const behindShort = row.versionsBehind === 1 ? '+1 version' : `+${row.versionsBehind} versions`;
    const detectedText = formatDetected(row.changedAt, locale);
    const ackAgo = row.acknowledgedAt
        ? (formatDetected(row.acknowledgedAt, locale) ?? '').replace(/^Detected\s+/, '')
        : '';

    const pullRequests = row.pullRequests ?? [];
    const prCount = pullRequests.length;
    const isHighDrift = !row.acknowledged && row.versionsBehind >= 5;

    return (
        <article
            className="specpin-review"
            data-acknowledged={String(row.acknowledged)}
            data-high-drift={String(isHighDrift)}
        >
            <div className="specpin-review-main">
                <div className="specpin-review-top">
                    <a className="specpin-issue" href={issueUrl} onClick={(event) => openInProduct(event, issueUrl)}>
                        {row.issueKey}
                    </a>
                    <Lozenge appearance="inprogress">{row.statusName}</Lozenge>
                    <span
                        className={`specpin-pill ${
                            row.acknowledged
                                ? 'specpin-pill-green'
                                : isHighDrift
                                    ? 'specpin-pill-coral'
                                    : 'specpin-pill-teal'
                        }`}
                        aria-label={`Started at version ${row.pinnedVersion}, now version ${row.currentVersion}`}
                    >
          v{row.pinnedVersion} → v{row.currentVersion}
                        <span className="specpin-delta">· {row.acknowledged ? 'Reviewed' : behindShort}</span>
        </span>
                </div>

                <h3 className="specpin-review-title">{row.summary}</h3>

                <div className="specpin-review-meta">
        <span className="specpin-assignee">
          <AssigneeAvatar name={row.assigneeName} />
          <span>{row.assigneeName ?? 'Unassigned'}</span>
        </span>

                    {row.teams && row.teams.length > 0 ? (
                        <span
                            className="specpin-team-chip"
                            title={row.teams.map((team) => team.teamName ?? 'Unnamed team').join(', ')}
                        >
            <TeamIcon />
            <span>{row.teams[0]?.teamName ?? 'Unnamed team'}</span>
                            {row.teams.length > 1 ? <span>+{row.teams.length - 1}</span> : null}
          </span>
                    ) : null}

                    {showSpecLabel ? (
                        <>
                            <span className="specpin-meta-sep" aria-hidden="true">·</span>
                            <span className="specpin-spec-inline">{row.pageTitle}</span>
                        </>
                    ) : null}

                    <span className="specpin-meta-sep" aria-hidden="true">·</span>
                    <span className="specpin-meta-status" data-tone={row.acknowledged ? 'green' : 'teal'}>
          {row.acknowledged
              ? `Acknowledged${ackAgo ? ` (${ackAgo})` : ''}`
              : row.assigneeAccountId
                  ? 'Awaiting assignee review'
                  : 'No assignee to confirm'}
        </span>

                    {detectedText ? (
                        <>
                            <span className="specpin-meta-sep" aria-hidden="true">·</span>
                            <span>{detectedText}</span>
                        </>
                    ) : null}
                    <span className="specpin-pill specpin-pill-neutral" title="Linked via SpecPin starting-version baseline">
                        Direct · Spec pin
                    </span>
                    {prCount > 0 ? (
                        <div className="specpin-review-prs">
                            {pullRequests.slice(0, 2).map((pr, index) => (
                                <a
                                    key={pr.id ?? `${row.issueId}-pr-${index}`}
                                    className="specpin-pr-chip"
                                    href={pr.url ?? issueUrl}
                                    title={`${pr.title ?? pr.id} (Related via Teamwork Graph)`}
                                    onClick={(event) => openInProduct(event, pr.url ?? issueUrl)}
                                >
                                    <BranchIcon />
                                    <span>{pr.title ? pr.title : pr.state ? `PR · ${pr.state}` : 'PR open'}</span>
                                </a>
                            ))}
                            {prCount > 2 ? (
                                <span className="specpin-pr-more">+{prCount - 2} more</span>
                            ) : null}
                        </div>
                    ) : null}
                </div>
            </div>

            <div className="specpin-review-actions">
                {compareUrl ? (
                    <Button appearance="subtle" spacing="compact" onClick={() => void router.navigate(compareUrl)}>
                        Compare
                    </Button>
                ) : null}
                <Button appearance="default" spacing="compact" onClick={() => void router.navigate(issueUrl)}>
                    Open item
                </Button>
            </div>
        </article>
    );
}

function UnpinnedCard({ item, siteUrl }: { item: ProjectUnpinnedWork; siteUrl: string }) {
    const issueUrl = `${siteUrl}/browse/${item.issueKey}`;

    return (
        <article className="specpin-unpinned">
            <div className="specpin-unpinned-main">
                <div className="specpin-review-top">
                    <a className="specpin-issue" href={issueUrl} onClick={(event) => openInProduct(event, issueUrl)}>
                        {item.issueKey}
                    </a>
                    <Lozenge appearance="inprogress">{item.statusName}</Lozenge>
                    <span className="specpin-pill specpin-pill-neutral">No baseline</span>
                </div>

                <h3 className="specpin-review-title">{item.summary}</h3>

                <div className="specpin-review-meta">
          <span className="specpin-assignee">
            <AssigneeAvatar name={item.assigneeName} />
            <span>{item.assigneeName ?? 'Unassigned'}</span>
          </span>
                </div>
            </div>

            <Button appearance="subtle" spacing="compact" onClick={() => void router.navigate(issueUrl)}>
                Open item
            </Button>
        </article>
    );
}

function DriftOversightCard({
                                rows,
                                dimension,
                                selectedEntity,
                                onChangeDimension,
                                onSelectEntity,
                            }: {
    rows: readonly ProjectDriftRow[];
    dimension: OversightDimension;
    selectedEntity: string | null;
    onChangeDimension: (next: OversightDimension) => void;
    onSelectEntity: (entity: string) => void;
}) {
    const buckets = new Map<
        string,
        { label: string; assigneeName: string | null; awaiting: number; acknowledged: number }
    >();

    for (const row of rows) {
        const label = dimension === 'assignee' ? (row.assigneeName ?? 'Unassigned') : row.pageTitle;
        const current = buckets.get(label) ?? {
            label,
            assigneeName: dimension === 'assignee' ? row.assigneeName : null,
            awaiting: 0,
            acknowledged: 0,
        };
        if (row.acknowledged) {
            current.acknowledged += 1;
        } else {
            current.awaiting += 1;
        }
        buckets.set(label, current);
    }

    const items = Array.from(buckets.values()).sort(
        (a, b) =>
            b.awaiting - a.awaiting
            || b.acknowledged - a.acknowledged
            || a.label.localeCompare(b.label),
    );

    const maxTotal = items.reduce(
        (max, item) => Math.max(max, item.awaiting + item.acknowledged),
        0,
    );
    const affectedPeopleCount = new Set(
        rows.filter((r) => !r.acknowledged).map((r) => r.assigneeName ?? 'Unassigned'),
    ).size;
    const activeDriftSpecsCount = items.filter((item) => item.awaiting > 0).length;

    return (
        <aside className="specpin-panel specpin-oversight" aria-label="Drift oversight breakdown">
            <div className="specpin-panel-head">
                <h2>Drift oversight</h2>
                <div className="specpin-filters" role="group" aria-label="Group drift oversight by">
                    <button
                        type="button"
                        aria-pressed={dimension === 'assignee'}
                        onClick={() => onChangeDimension('assignee')}
                    >
                        Assignee
                    </button>
                    <button
                        type="button"
                        aria-pressed={dimension === 'specification'}
                        onClick={() => onChangeDimension('specification')}
                    >
                        Spec
                    </button>
                </div>
            </div>

            <p className="specpin-panel-note">
                {rows.length === 0
                    ? 'Distribution of drifted work across assignees and specifications.'
                    : dimension === 'assignee'
                        ? `${affectedPeopleCount} ${affectedPeopleCount === 1 ? 'assignee has' : 'assignees have'} unreviewed drift. Click a row to filter.`
                        : `${activeDriftSpecsCount} ${activeDriftSpecsCount === 1 ? 'specification has' : 'specifications have'} active drift. Click a row to filter.`}
            </p>

            {items.length === 0 ? (
                <p className="specpin-empty">No drifted specifications to chart right now.</p>
            ) : (
                <div className="specpin-oversight-list">
                    {items.map((item) => {
                        const awaitingPct = maxTotal > 0 ? (item.awaiting / maxTotal) * 100 : 0;
                        const ackPct = maxTotal > 0 ? (item.acknowledged / maxTotal) * 100 : 0;
                        const isSelected = selectedEntity === item.label;

                        return (
                            <button
                                key={item.label}
                                type="button"
                                className="specpin-oversight-row"
                                data-selected={String(isSelected)}
                                onClick={() => onSelectEntity(item.label)}
                                aria-pressed={isSelected}
                            >
                                <div className="specpin-oversight-row-top">
                  <span className="specpin-oversight-label" title={item.label}>
                    {dimension === 'assignee' ? <AssigneeAvatar name={item.assigneeName} /> : <PageIcon />}
                      <span>{item.label}</span>
                  </span>

                                    <span className="specpin-oversight-counts">
                    {item.awaiting > 0 ? (
                        <strong className="specpin-count-teal">{item.awaiting} awaiting</strong>
                    ) : null}
                                        {item.awaiting > 0 && item.acknowledged > 0 ? ' · ' : ''}
                                        {item.acknowledged > 0 ? (
                                            <span className="specpin-count-green">{item.acknowledged} reviewed</span>
                                        ) : null}
                  </span>
                                </div>

                                <div className="specpin-oversight-track" aria-hidden="true">
                                    {awaitingPct > 0 ? <span className="specpin-bar-teal" style={{ width: `${awaitingPct}%` }} /> : null}
                                    {ackPct > 0 ? <span className="specpin-bar-green" style={{ width: `${ackPct}%` }} /> : null}
                                </div>
                            </button>
                        );
                    })}

                    <div className="specpin-oversight-legend">
            <span>
              <i className="specpin-oversight-dot specpin-bar-teal" aria-hidden="true" />
              Awaiting review
            </span>
                        <span>
              <i className="specpin-oversight-dot specpin-bar-green" aria-hidden="true" />
              Acknowledged
            </span>
                        <span className="specpin-oversight-total">Total: {rows.length}</span>
                    </div>
                </div>
            )}
        </aside>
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

function statIcon(icon: 'work' | 'synced' | 'behind' | 'clock' | 'none') {
    if (icon === 'synced') {
        return <CheckIcon />;
    }
    if (icon === 'behind') {
        return (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.9" />
                <path d="M12 8v4.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
                <circle cx="12" cy="16" r="1" fill="currentColor" />
            </svg>
        );
    }
    if (icon === 'clock') {
        return (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.9" />
                <path d="M12 7.5v4.8l3.2 2" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
        );
    }
    if (icon === 'none') {
        return (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <path d="M7 4.5h7.2L19 9.2V19.5H7z" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
                <path d="M14 4.5V9h5" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" />
            </svg>
        );
    }
    return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <rect x="4" y="5" width="16" height="14" rx="2" stroke="currentColor" strokeWidth="1.9" />
            <path d="M8 9.5h8M8 13.5h5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
    );
}

function PageIcon() {
    return (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
            <path d="M6.5 4h7.5L19 9v11H6.5z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M13.5 4v5H19" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
            <path d="M9.5 13h6M9.5 16.5h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
    );
}

function ChevronIcon({ collapsed }: { collapsed: boolean }) {
    return (
        <svg
            className="specpin-chevron"
            data-collapsed={String(collapsed)}
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
        >
            <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

function SearchIcon() {
    return (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.9" />
            <path d="M16 16l4 4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
    );
}

function ExternalIcon() {
    return (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M14 5h5v5M19 5l-8.5 8.5M18 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}

function CheckIcon() {
    return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="8.2" stroke="currentColor" strokeWidth="1.9" />
            <path d="M8.5 12.2 11 14.5 15.5 9.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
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

function TeamImpactCard({
                            rows,
                            graphAvailable,
                            selectedTeamId,
                            onSelectTeam,
                        }: {
    rows: readonly ProjectDriftRow[];
    graphAvailable: boolean;
    selectedTeamId: string | null;
    onSelectTeam: (teamId: string) => void;
}) {
    const [expandedTeamIds, setExpandedTeamIds] = useState<Record<string, boolean>>({});

    const buckets = new Map<
        string,
        {
            teamId: string;
            teamName: string;
            awaiting: number;
            acknowledged: number;
            prCount: number;
            members: Set<string>;
            prs: Map<string, { id: string; title: string; url: string | null; state: string | null; issueKeys: Set<string> }>;
        }
    >();

    for (const row of rows) {
        const rowPrs = row.pullRequests ?? [];

        for (const team of row.teams ?? []) {
            const current = buckets.get(team.teamId) ?? {
                teamId: team.teamId,
                teamName: team.teamName?.trim() || 'Unnamed team',
                awaiting: 0,
                acknowledged: 0,
                prCount: 0,
                members: new Set<string>(),
                prs: new Map(),
            };

            if (row.acknowledged) {
                current.acknowledged += 1;
            } else {
                current.awaiting += 1;
            }
            if (row.assigneeName) {
                current.members.add(row.assigneeName);
            }

            for (const pr of rowPrs) {
                const key = pr.url ?? pr.id;
                const existing = current.prs.get(key);
                if (existing) {
                    existing.issueKeys.add(row.issueKey);
                } else {
                    current.prs.set(key, {
                        id: pr.id,
                        title: pr.title?.trim() || pr.state || 'PR linked',
                        url: pr.url ?? null,
                        state: pr.state ?? null,
                        issueKeys: new Set([row.issueKey]),
                    });
                }
            }
            current.prCount = current.prs.size;

            buckets.set(team.teamId, current);
        }
    }

    const items = Array.from(buckets.values()).sort(
        (a, b) =>
            b.awaiting - a.awaiting
            || b.acknowledged - a.acknowledged
            || a.teamName.localeCompare(b.teamName),
    );
    const affectedIssueCount = new Set(rows.map((row) => row.issueId)).size;
    const uniquePrIds = new Set(
        rows.flatMap((row) => (row.pullRequests ?? []).map((pr) => pr.url ?? pr.id)),
    );
    const awaitingAssigneesCount = new Set(
        rows.filter((row) => !row.acknowledged).map((row) => row.assigneeAccountId ?? row.assigneeName ?? 'Unassigned'),
    ).size;
    const maxTotal = items.reduce((max, item) => Math.max(max, item.awaiting + item.acknowledged), 0);
    const assignedCount = rows.filter((row) => Boolean(row.assigneeAccountId)).length;
    const unmappedCount = rows.filter((row) => (row.teams?.length ?? 0) === 0).length;
    const badgeTone = graphAvailable ? 'live' : 'idle';

    const toggleTeamExpanded = (teamId: string) => {
        setExpandedTeamIds((prev) => ({ ...prev, [teamId]: !prev[teamId] }));
    };

    return (
        <aside className="specpin-panel" aria-label="Team impact via Teamwork Graph">
            <div className="specpin-panel-head">
                <h2>Team impact</h2>
                <span className="specpin-graph-badge" data-tone={badgeTone}>
                    <GraphIcon />
                    Teamwork Graph
                </span>
            </div>
            {!graphAvailable ? (
                <p className="specpin-empty">
                    Team relationships are currently unavailable from Teamwork Graph. Spec drift status remains up to date.
                </p>
            ) : items.length === 0 ? (
                <p className="specpin-empty">
                    {assignedCount === 0
                        ? 'No assigned drifted work items to map to teams yet.'
                        : 'No Atlassian teams are linked to assignees on drifted work yet.'}
                </p>
            ) : (
                <>
                    <div className="specpin-team-dimensions">
                        <span><strong>{affectedIssueCount}</strong> affected items</span>
                        <span><strong>{items.length}</strong> teams</span>
                        <span><strong>{uniquePrIds.size}</strong> linked PRs</span>
                        <span><strong>{awaitingAssigneesCount}</strong> awaiting review</span>
                    </div>
                    <p className="specpin-panel-note">
                        Direct: pinned Jira-to-Confluence drift · Related: teams &amp; PRs via Teamwork Graph.
                    </p>

                    <div className="specpin-oversight-list">
                        {items.map((item) => {
                            const awaitingPct = maxTotal > 0 ? (item.awaiting / maxTotal) * 100 : 0;
                            const ackPct = maxTotal > 0 ? (item.acknowledged / maxTotal) * 100 : 0;
                            const isSelected = selectedTeamId === item.teamId;
                            const isExpanded = Boolean(expandedTeamIds[item.teamId]);
                            const teamPrs = Array.from(item.prs.values());

                            return (
                                <div key={item.teamId} className="specpin-team-block">
                                    <button
                                        type="button"
                                        className="specpin-oversight-row"
                                        data-selected={String(isSelected)}
                                        onClick={() => onSelectTeam(item.teamId)}
                                        aria-pressed={isSelected}
                                    >
                                        <div className="specpin-oversight-row-top">
                                            <span className="specpin-oversight-label" title={item.teamName}>
                                                <TeamIcon />
                                                <span>{item.teamName}</span>
                                            </span>

                                            <span className="specpin-oversight-counts">
                                                {item.awaiting > 0 ? (
                                                    <strong className="specpin-count-teal">{item.awaiting} awaiting</strong>
                                                ) : null}
                                                {item.awaiting > 0 && item.acknowledged > 0 ? ' · ' : ''}
                                                {item.acknowledged > 0 ? (
                                                    <span className="specpin-count-green">{item.acknowledged} reviewed</span>
                                                ) : null}
                                            </span>
                                        </div>

                                        <div className="specpin-oversight-track" aria-hidden="true">
                                            {awaitingPct > 0 ? <span className="specpin-bar-teal" style={{ width: `${awaitingPct}%` }} /> : null}
                                            {ackPct > 0 ? <span className="specpin-bar-green" style={{ width: `${ackPct}%` }} /> : null}
                                        </div>

                                        {item.members.size > 0 || item.prCount > 0 ? (
                                            <span className="specpin-team-members">
                                                {Array.from(item.members).slice(0, 2).join(', ')}
                                                {item.members.size > 2 ? ` +${item.members.size - 2}` : ''}
                                                {item.prCount > 0 ? (
                                                    <>
                                                        {item.members.size > 0 ? ' · ' : ''}
                                                        <span className="specpin-count-magenta">
                                                            {item.prCount === 1 ? '1 related PR' : `${item.prCount} related PRs`}
                                                        </span>
                                                    </>
                                                ) : null}
                                            </span>
                                        ) : null}
                                    </button>

                                    {teamPrs.length > 0 ? (
                                        <div className="specpin-team-prs">
                                            <button
                                                type="button"
                                                className="specpin-team-prs-toggle"
                                                aria-expanded={isExpanded}
                                                onClick={() => toggleTeamExpanded(item.teamId)}
                                            >
                                                <ChevronIcon collapsed={!isExpanded} />
                                                <span>{isExpanded ? 'Hide PR details' : `Show PR details (${teamPrs.length})`}</span>
                                            </button>

                                            {isExpanded ? (
                                                <ul className="specpin-team-prs-list">
                                                    {teamPrs.map((pr) => (
                                                        <li key={pr.url ?? pr.id}>
                                                            {pr.url ? (
                                                                <a
                                                                    href={pr.url}
                                                                    onClick={(event) => openInProduct(event, pr.url!)}
                                                                >
                                                                    {pr.title}
                                                                </a>
                                                            ) : (
                                                                <span>{pr.title}</span>
                                                            )}
                                                            <span className="specpin-pr-meta">
                                                                {Array.from(pr.issueKeys).join(', ')}
                                                                {pr.state ? ` · ${pr.state}` : ''}
                                                                {' · Related'}
                                                            </span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            ) : null}
                                        </div>
                                    ) : null}
                                </div>
                            );
                        })}

                        {unmappedCount > 0 ? (
                            <div className="specpin-oversight-legend">
                                <span>
                                    {unmappedCount} drifted {unmappedCount === 1 ? 'item has' : 'items have'} no linked team
                                </span>
                            </div>
                        ) : null}
                    </div>
                </>
            )}
        </aside>
    );
}

function TeamIcon() {
    return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="9" cy="8.5" r="3" stroke="currentColor" strokeWidth="1.9" />
            <path d="M3.5 19c1-3 3-4.5 5.5-4.5s4.5 1.5 5.5 4.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            <circle cx="17" cy="9.5" r="2.2" stroke="currentColor" strokeWidth="1.8" />
            <path d="M16.2 14.5c2 .3 3.5 1.6 4.3 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
    );
}

function GraphIcon() {
    return (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="6" cy="12" r="2.5" stroke="currentColor" strokeWidth="1.9" />
            <circle cx="18" cy="6.5" r="2.5" stroke="currentColor" strokeWidth="1.9" />
            <circle cx="18" cy="17.5" r="2.5" stroke="currentColor" strokeWidth="1.9" />
            <path d="M8.3 10.9l7.4-3.3M8.3 13.1l7.4 3.3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
    );
}
function BranchIcon() {
    return (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="6" cy="6" r="2.5" stroke="currentColor" strokeWidth="1.9" />
            <circle cx="6" cy="18" r="2.5" stroke="currentColor" strokeWidth="1.9" />
            <circle cx="18" cy="12" r="2.5" stroke="currentColor" strokeWidth="1.9" />
            <path d="M6 8.5v7M8.5 6.5c4 0 4.5 5.5 7 5.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
    );
}