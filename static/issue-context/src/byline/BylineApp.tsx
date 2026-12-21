import Button from '@atlaskit/button/new';
import Lozenge from '@atlaskit/lozenge';
import SectionMessage from '@atlaskit/section-message';
import Spinner from '@atlaskit/spinner';
import { router, view } from '@forge/bridge';
import { useCallback, useEffect, useState } from 'react';
import type { ImpactAssessment, NudgeResponse, PageDriftResponse } from '@shared/contract';
import { buildCompareUrl } from '@shared/links';
import { errorMessage, getImpactAssessment, getPageDrift, nudgePageDrift } from '../api';

interface ReadyState {
    status: 'ready';
    drift: PageDriftResponse;
    impact: ImpactAssessment | null;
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

  useEffect(() => {
    void view.theme.enable();
  }, []);

    const load = useCallback(async () => {
        try {
            const [drift, impact, context] = await Promise.all([
                getPageDrift(),
                getImpactAssessment(),
                view.getContext(),
            ]);
            setState({
                status: 'ready',
                drift,
                impact,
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
        let shouldRun = false;
        setState((current) => {
            if (current.status !== 'ready' || current.pending) {
                return current;
            }
            shouldRun = true;
            return { ...current, pending: true, actionError: null, result: null };
        });
        if (!shouldRun) {
            return;
        }

        const NUDGE_TIMEOUT_MS = 25_000;
        let timer: ReturnType<typeof setTimeout> | undefined;

        try {
            const result = await Promise.race([
                nudgePageDrift(),
                new Promise<never>((_, reject) => {
                    timer = setTimeout(
                        () => reject(new Error('Notifying assignees timed out. Check Forge logs for partial results.')),
                        NUDGE_TIMEOUT_MS,
                    );
                }),
            ]);

            setState((current) => (
                current.status === 'ready' ? { ...current, pending: false, result } : current
            ));
        } catch (error) {
            setState((current) => (
                current.status === 'ready'
                    ? { ...current, pending: false, actionError: errorMessage(error) }
                    : { status: 'error', message: errorMessage(error) }
            ));
        } finally {
            if (timer) {
                clearTimeout(timer);
            }
        }
    }, []);
  if (state.status === 'loading') {
    return (
        <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '16px',
              background: 'transparent',
              color: 'var(--ds-text-subtle, #626F86)',
              fontSize: '13px',
            }}
        >
          <Spinner size="small" label="Checking affected work" />
          <span>Checking who is behind…</span>
        </div>
    );
  }

  if (state.status === 'error') {
    return (
        <section style={{ padding: '14px 16px', background: 'transparent' }}>
          <SectionMessage appearance="error">
            <p>{state.message}</p>
          </SectionMessage>
          <div style={{ marginTop: '10px' }}>
            <Button appearance="default" onClick={() => void load()}>
              Try again
            </Button>
          </div>
        </section>
    );
  }

  const unacknowledged = state.drift.affected.filter((item) => !item.acknowledged);
  const assigned = unacknowledged.filter((item) => item.assigneeAccountId).length;
  const affectedCount = state.drift.affectedCount;
  const incomplete = state.drift.unavailableIssues > 0 || state.drift.indexScanTruncated;

  return (
      <section
          style={{
            padding: '14px 16px 18px',
            background: 'transparent',
            color: 'var(--ds-text, inherit)',
          }}
      >
        {/* Header */}
        <header
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '10px',
              flexWrap: 'wrap',
            }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  color: 'var(--ds-text-subtlest, #626F86)',
                }}
            >
              SpecPin
            </span>
              <Lozenge appearance="inprogress">v{state.drift.currentVersion}</Lozenge>
            </div>
              <h2 style={{ margin: '4px 0 0', fontSize: '16px', fontWeight: 600 }}>
                  {incomplete
                      ? 'Drift verification incomplete'
                      : affectedCount === 0
                          ? 'All linked work is up to date'
                          : unacknowledged.length === 0
                              ? `${affectedCount} ${affectedCount === 1 ? 'work item' : 'work items'} updated & reviewed`
                              : `${affectedCount} ${affectedCount === 1 ? 'work item' : 'work items'} behind`}
              </h2>
          </div>

          {affectedCount > 0 && (
              <Lozenge appearance={unacknowledged.length > 0 ? 'moved' : 'success'} isBold>
                {unacknowledged.length > 0
                    ? `${unacknowledged.length} awaiting review`
                    : 'All reviewed'}
              </Lozenge>
          )}
        </header>

        <p style={{ margin: '6px 0 0', fontSize: '13px', color: 'var(--ds-text-subtle, #626F86)' }}>
          <strong>{state.drift.pageTitle}</strong> is checked against the baseline each Jira work item started from.
        </p>

        {/* Summary Strip */}
        <div
            aria-label="Affected work summary"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: '8px 14px',
              marginTop: '10px',
              padding: '8px 12px',
              borderRadius: '6px',
              background: 'var(--ds-background-neutral, rgba(133, 144, 162, 0.1))',
              border: '1px solid var(--ds-border, rgba(133, 144, 162, 0.2))',
              fontSize: '12px',
            }}
        >
         <span style={{ fontWeight: 600, color: 'var(--ds-text-information, #0C66E4)' }}>
            {affectedCount} {affectedCount === 1 ? 'linked item' : 'linked items'}
        </span>
          <span style={{ color: 'var(--ds-text-subtle, #626F86)' }}>
          {state.drift.awaitingReviewCount} awaiting review
        </span>
          <span style={{ color: 'var(--ds-text-success, #22A06B)', fontWeight: 500 }}>
          {state.drift.acknowledgedCount} acknowledged
        </span>
          {state.drift.unavailableIssues > 0 && (
              <span style={{ color: 'var(--ds-text-danger, #C9372C)' }}>
            {state.drift.unavailableIssues} unverified
          </span>
          )}
        </div>

        {state.drift.indexScanTruncated && (
            <div style={{ marginTop: '10px' }}>
              <SectionMessage appearance="warning">
                <p>
                  The bounded page index scan reached its limit. Some affected work may not be shown—refresh the Jira project page, then reload here.
                </p>
              </SectionMessage>
            </div>
        )}

        {/* Latest Page Update Box */}
        {(state.drift.editorName || state.drift.editorAccountId || state.drift.modifiedAt || state.drift.versionMessage) && (
            <div
                style={{
                  marginTop: '10px',
                  padding: '8px 12px',
                  borderRadius: '6px',
                  background: 'var(--ds-background-neutral-subtle, rgba(133, 144, 162, 0.06))',
                  border: '1px solid var(--ds-border, rgba(133, 144, 162, 0.18))',
                  fontSize: '12px',
                }}
            >
              <div style={{ fontWeight: 600, marginBottom: '2px' }}>Latest page update</div>
              <div style={{ color: 'var(--ds-text-subtle, #626F86)' }}>
                v{state.drift.currentVersion}
                {' · '}
                {state.drift.editorName
                    ? `Edited by ${state.drift.editorName}`
                    : state.drift.editorAccountId
                        ? 'Page editor name unavailable'
                        : 'Page editor unavailable'}
                {state.drift.modifiedAt ? ` · ${formatDateTime(state.drift.modifiedAt)}` : ''}
              </div>
              {state.drift.versionMessage && (
                  <div style={{ marginTop: '3px', fontStyle: 'italic', color: 'var(--ds-text-subtle, #626F86)' }}>
                    “{state.drift.versionMessage}”
                  </div>
              )}
            </div>
        )}

        {state.drift.truncated && (
            <p style={{ margin: '8px 0 0', fontSize: '12px', color: 'var(--ds-text-subtlest, #8590A2)' }}>
              Showing the first {state.drift.affected.length} work items.
            </p>
        )}

        {state.drift.unavailableIssues > 0 && (
            <div style={{ marginTop: '10px' }}>
              <SectionMessage appearance="error">
                <p>
                  Could not verify {state.drift.unavailableIssues} linked work item(s); no current-state claim is made for them.
                </p>
              </SectionMessage>
            </div>
        )}
          {/* Teamwork Graph Ecosystem Impact Box */}
          {state.impact && state.impact.graphAvailable ? (
              <ImpactSummaryBox impact={state.impact} />
          ) : affectedCount > 0 ? (
              <p style={{ margin: '8px 0 0', fontSize: '11.5px', color: 'var(--ds-text-subtlest, #8590A2)' }}>
                  Teamwork Graph context unavailable; version drift and review status above remain up to date.
              </p>
          ) : null}
          {/* Affected Work Cards */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '12px' }}>
          {state.drift.affected.map((item) => {
            const comparison = compareUrl(state.siteUrl, item.pageId, item.pinnedVersion, item.currentVersion);
            const issueUrl = `${state.siteUrl}/browse/${item.issueKey}`;

            const accentBorder = item.acknowledged
                ? 'var(--ds-border-success, #22A06B)'
                : 'var(--ds-border-warning, #E56910)';

            const cardSurface = item.acknowledged
                ? 'var(--ds-background-success, rgba(34, 160, 107, 0.07))'
                : 'var(--ds-background-warning, rgba(229, 105, 16, 0.07))';

            return (
                <article
                    key={item.issueKey}
                    style={{
                      background: cardSurface,
                      border: '1px solid var(--ds-border, rgba(133, 144, 162, 0.25))',
                      borderLeft: `4px solid ${accentBorder}`,
                      borderRadius: '8px',
                      padding: '10px 12px',
                    }}
                >
                  <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <a
                          href={issueUrl}
                          onClick={(e) => {
                            e.preventDefault();
                            void router.open(issueUrl);
                          }}
                          style={{
                            fontWeight: 600,
                            fontSize: '13px',
                            color: 'var(--ds-link, #0C66E4)',
                            textDecoration: 'none',
                          }}
                      >
                        {item.issueKey}
                      </a>
                      <Lozenge appearance="inprogress">{item.statusName}</Lozenge>
                    </div>

                    <Lozenge appearance={item.acknowledged ? 'success' : 'moved'} isBold>
                      v{item.pinnedVersion} → v{item.currentVersion}
                    </Lozenge>
                  </div>

                  <p style={{ margin: '6px 0 0', fontSize: '13px', fontWeight: 500 }}>
                    {item.summary}
                  </p>

                  <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '8px',
                        marginTop: '8px',
                        paddingTop: '8px',
                        borderTop: '1px solid var(--ds-border, rgba(133, 144, 162, 0.18))',
                        fontSize: '12px',
                      }}
                  >
                    <div style={{ color: 'var(--ds-text-subtle, #626F86)' }}>
                      <span>{item.assigneeName ?? 'Unassigned'}</span>
                      <span aria-hidden="true"> · </span>
                      {item.acknowledged ? (
                          <span style={{ color: 'var(--ds-text-success, #22A06B)', fontWeight: 600 }}>
                      ✓ Acknowledged
                    </span>
                      ) : (
                          <span style={{ color: 'var(--ds-text-warning, #E56910)', fontWeight: 600 }}>
                      Awaiting review
                    </span>
                      )}
                      {item.changedAt ? ` · ${formatSince(item.changedAt)}` : ''}
                    </div>

                    {comparison && (
                        <a
                            href={comparison}
                            onClick={(e) => {
                              e.preventDefault();
                              void router.open(comparison);
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                              fontSize: '12px',
                              fontWeight: 500,
                              color: 'var(--ds-link, #0C66E4)',
                              textDecoration: 'none',
                            }}
                        >
                          <span>Compare versions</span>
                          <span aria-hidden="true" style={{ fontSize: '11px' }}>↗</span>
                        </a>
                    )}
                  </div>
                </article>
            );
          })}
        </div>

        {state.actionError && (
            <div style={{ marginTop: '12px' }}>
              <SectionMessage appearance="error">
                <p>{state.actionError}</p>
              </SectionMessage>
            </div>
        )}

        {state.result && <NudgeResult result={state.result} />}

          {/* Notify Action Bar */}
          {unacknowledged.length > 0 && (
              <div
                  style={{
                      marginTop: '14px',
                      paddingTop: '12px',
                      borderTop: '1px solid var(--ds-border, rgba(133, 144, 162, 0.2))',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '10px',
                  }}
              >
          <span
              style={{
                  fontSize: '12px',
                  color: 'var(--ds-text-subtle, #626F86)',
                  flex: '1 1 180px',
              }}
          >
            {assigned === 0
                ? 'Only confirmed, unacknowledged Jira assignees can be notified.'
                : `Send a targeted comment to ${assigned === 1 ? '1 unreviewed assignee' : `${assigned} unreviewed assignees`}`}
          </span>

                  <div style={{ marginLeft: 'auto' }}>
                      <Button
                          appearance="primary"
                          isDisabled={state.pending || assigned === 0}
                          onClick={() => void onNudge()}
                      >
                          {state.pending ? 'Notifying…' : 'Notify affected people'}
                      </Button>
                  </div>
              </div>
          )}
      </section>
  );
}

function NudgeResult({ result }: { result: NudgeResponse }) {
    const hasWarnings = result.failures.length > 0 || result.alreadyHandled.length > 0;
    const toneBorder = hasWarnings
        ? 'var(--ds-border-information, #1D7AFC)'
        : 'var(--ds-border-success, #22A06B)';
    const toneBg = hasWarnings
        ? 'var(--ds-background-information, rgba(29, 122, 252, 0.1))'
        : 'var(--ds-background-success, rgba(34, 160, 107, 0.12))';
    const toneText = hasWarnings
        ? 'var(--ds-text-information, #579DFF)'
        : 'var(--ds-text-success, #4BCE97)';

    return (
        <div
            role="status"
            style={{
                marginTop: '12px',
                padding: '10px 12px',
                borderRadius: '6px',
                background: toneBg,
                border: `1px solid ${toneBorder}`,
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                fontSize: '12px',
                lineHeight: 1.4,
            }}
        >
      <span
          aria-hidden="true"
          style={{
              color: toneText,
              fontWeight: 700,
              fontSize: '13px',
              lineHeight: 1.3,
              flexShrink: 0,
          }}
      >
        {hasWarnings ? 'ⓘ' : '✓'}
      </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', color: 'var(--ds-text, inherit)' }}>
                {result.notified.length > 0 && (
                    <span>Notified <strong>{result.notified.join(', ')}</strong> in Jira.</span>
                )}
                {result.alreadyHandled.length > 0 && (
                    <span>Already notified for <strong>{result.alreadyHandled.join(', ')}</strong>.</span>
                )}
                {result.skipped.length > 0 && (
                    <span>Skipped acknowledged or unassigned work: {result.skipped.join(', ')}.</span>
                )}
                {result.failures.map((failure) => (
                    <span key={failure.issueKey} style={{ color: 'var(--ds-text-danger, #F87168)' }}>
            {failure.issueKey}: {failure.reason}
          </span>
                ))}
            </div>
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
function formatPrLabel(pr: {
    title?: string | null;
    name?: string | null;
    state?: string | null;
}): string {
    const title = pr.title?.trim();
    if (title) return title;

    const name = pr.name?.trim();
    if (name) return name;

    const state = pr.state?.trim();
    return state ? `PR · ${state}` : 'Pull request';
}

function ImpactSummaryBox({ impact }: { impact: ImpactAssessment }) {
    const teams = Array.from(
        new Map(
            impact.affectedTeams.map((team) => [team.teamId, team.teamName?.trim() || 'Unnamed team']),
        ).values(),
    );

    const contributors = Array.from(
        new Map(
            impact.affectedContributors.map((person) => [
                person.accountId,
                person.displayName?.trim() || 'Contributor',
            ]),
        ).values(),
    );

    const rawPullRequests = impact.impactedWork.flatMap((item) => item.pullRequests);
    const pullRequests = Array.from(
        new Map(
            rawPullRequests.map((pr, index) => [
                pr.id || pr.url || pr.title || `pr-${index}`,
                pr,
            ]),
        ).values(),
    );

    const otherArtifacts = Math.max(0, impact.totalDevelopmentArtifacts - pullRequests.length);
    const artifactSuffix =
        otherArtifacts > 0
            ? ` · ${otherArtifacts} ${otherArtifacts === 1 ? 'artifact' : 'artifacts'}`
            : '';

    return (
        <div
            style={{
                marginTop: '8px',
                padding: '7px 10px',
                borderRadius: '6px',
                background: 'var(--ds-background-information, rgba(29, 122, 252, 0.08))',
                border: '1px solid var(--ds-border-information, rgba(29, 122, 252, 0.35))',
                fontSize: '11.5px',
                lineHeight: 1.35,
            }}
        >
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '6px',
                    flexWrap: 'wrap',
                }}
            >
        <span style={{ fontWeight: 600, color: 'var(--ds-text-information, #0C66E4)' }}>
          Teamwork Graph Impact
        </span>
                <span style={{ color: 'var(--ds-text-subtle, #626F86)' }}>
          {pullRequests.length} PR{pullRequests.length === 1 ? '' : 's'}
                    {artifactSuffix}
                    {' · '}
                    {teams.length > 0 ? teams.join(', ') : 'No team linked'}
                    {contributors.length > 0 ? ` · ${contributors.join(', ')}` : ''}
        </span>
            </div>

            {pullRequests.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                    {pullRequests.map((pr, index) => {
                        const label = formatPrLabel(pr);
                        const key = pr.id || pr.url || `${label}-${index}`;

                        if (pr.url) {
                            return (
                                <a
                                    key={key}
                                    href={pr.url}
                                    onClick={(e) => {
                                        e.preventDefault();
                                        void router.open(pr.url!);
                                    }}
                                    style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '3px',
                                        padding: '2px 6px',
                                        borderRadius: '4px',
                                        background: 'var(--ds-surface-raised, rgba(133, 144, 162, 0.14))',
                                        color: 'var(--ds-link, #0C66E4)',
                                        textDecoration: 'none',
                                        fontWeight: 500,
                                    }}
                                >
                                    <span>{label}</span>
                                    <span aria-hidden="true">↗</span>
                                </a>
                            );
                        }

                        return (
                            <span
                                key={key}
                                style={{
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                    background: 'var(--ds-surface-raised, rgba(133, 144, 162, 0.14))',
                                }}
                            >
                {label}
              </span>
                        );
                    })}
                </div>
            )}
        </div>
    );
}