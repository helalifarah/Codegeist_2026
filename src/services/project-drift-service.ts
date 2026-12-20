import type { ProjectDriftResponse, ProjectTeamRef, ProjectPullRequestRef} from '../../shared/contract';
import { buildProjectDrift, type ProjectPageRead } from '../../shared/project-drift';
import { STARTED_STATUS_CATEGORY } from '../../shared/verdict';
import { fetchPageVersion } from '../confluence/client';
import { searchStartedIssues } from '../jira/client';
import { listPinsForIssue, readAcknowledgement, writePageIndex } from '../storage/pin-store';
import { TeamworkGraphService } from './teamwork-graph-service';
const ISSUE_BATCH = 8;
const PAGE_BATCH = 5;
const TEAM_BATCH = 5;
const TEAM_CACHE_TTL_MS = 5 * 60 * 1000;
const TEAM_CACHE_MAX_ENTRIES = 200;

interface CachedTeamEntry {
  teams: ProjectTeamRef[];
  expiresAt: number;
}

const teamCache = new Map<string, CachedTeamEntry>();

interface CachedPrEntry {
  pullRequests: ProjectPullRequestRef[];
  expiresAt: number;
}
const prCache = new Map<string, CachedPrEntry>();

export async function loadProjectDrift(
    projectKey: string,
    siteUrl: string | undefined,
    viewerAccountId?: string,
    cloudId?: string,
): Promise<ProjectDriftResponse> {
  const search = await searchStartedIssues(projectKey, 'user');
  const issues = await mapPool(search.issues, ISSUE_BATCH, async (issue) => {
    const pins = await listPinsForIssue(issue.id);
    await Promise.all(pins.map((pin) => writePageIndex(pin.pageId, {
      issueId: issue.id,
      issueKey: issue.key,
      statusCategory: STARTED_STATUS_CATEGORY,
    })));
    const accountIds = [...new Set([
      issue.assigneeAccountId,
      viewerAccountId,
    ].filter((id): id is string => typeof id === 'string' && id.length > 0))];
    const acknowledgements = (await Promise.all(
        pins.flatMap((pin) =>
            accountIds.map((accountId) => readAcknowledgement(issue.id, pin.pageId, accountId))),
    )).filter((record) => record !== null);
    return { ...issue, pins, acknowledgements };
  });

  const pageIds = [...new Set(issues.flatMap((issue) => issue.pins.map((pin) => pin.pageId)))];
  const pages = await mapPool(pageIds, PAGE_BATCH, async (pageId): Promise<ProjectPageRead> => ({
    pageId,
    result: await fetchPageVersion(pageId, 'user'),
  }));

  const origin = siteOrigin(siteUrl);
  const drift = buildProjectDrift({ issues, pages, origin });

  const tenantKey = cloudId || origin || 'default';
  const viewerKey = viewerAccountId || 'anon';
  const graph = new TeamworkGraphService(cloudId ?? '');

  // Enrich drifted rows with Atlassian teams via Teamwork Graph (cached per viewer + assignee).
  const assigneeIds = [...new Set(
      drift.rows
          .map((row) => row.assigneeAccountId)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
  )];

  let graphAvailable = false;
  const teamsByAccount = new Map<string, ProjectTeamRef[]>();

  if (assigneeIds.length > 0) {
    await mapPool(assigneeIds, TEAM_BATCH, async (accountId) => {
      const cacheKey = `${tenantKey}|${viewerKey}|${accountId}`;
      const cached = readTeamCache(cacheKey);
      if (cached) {
        graphAvailable = true;
        teamsByAccount.set(accountId, cached);
        return;
      }

      const { teams, ok } = await graph.getTeamsForUserWithStatus(graph.userId(accountId));
      if (ok) {
        graphAvailable = true;
        const refs: ProjectTeamRef[] = teams.map((team) => ({
          teamId: team.teamId,
          teamName: team.teamName,
        }));
        writeTeamCache(cacheKey, refs);
        teamsByAccount.set(accountId, refs);
      }
    });
  }

  // Enrich drifted rows with pull requests via Teamwork Graph (requires cloudId for issue ARI).
  const issueIds = [...new Set(
      drift.rows
          .map((row) => row.issueId)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
  )];
  const prsByIssueId = new Map<string, ProjectPullRequestRef[]>();

  if (cloudId && issueIds.length > 0) {
    await mapPool(issueIds, TEAM_BATCH, async (issueId) => {
      const cacheKey = `${tenantKey}|${issueId}`;
      const cached = readPrCache(cacheKey);
      if (cached) {
        if (cached.length > 0) {
          graphAvailable = true;
        }
        prsByIssueId.set(issueId, cached);
        return;
      }

      const artifacts = await graph.getDevelopmentArtifacts(graph.workItemAri(issueId));
      const prs: ProjectPullRequestRef[] = artifacts
          .filter((artifact) => artifact.type === 'pull-request')
          .map((artifact) => ({
            id: artifact.id,
            title: artifact.title ?? artifact.name ?? null,
            url: artifact.url ?? null,
            state: artifact.state ?? null,
          }));

      if (prs.length > 0) {
        graphAvailable = true;
        writePrCache(cacheKey, prs);
      }
      prsByIssueId.set(issueId, prs);
    });
  }

  const enrichedRows = drift.rows.map((row) => ({
    ...row,
    teams: row.assigneeAccountId ? (teamsByAccount.get(row.assigneeAccountId) ?? []) : [],
    pullRequests: prsByIssueId.get(row.issueId) ?? row.pullRequests ?? [],
  }));

  const affectedTeamsMap = new Map<string, ProjectTeamRef>();
  for (const row of enrichedRows) {
    for (const team of row.teams) {
      if (!affectedTeamsMap.has(team.teamId)) {
        affectedTeamsMap.set(team.teamId, team);
      }
    }
  }

  return {
    projectKey,
    rows: enrichedRows,
    unpinned: drift.unpinned,
    coverage: drift.coverage,
    pages: drift.pages,
    scannedIssues: search.issues.length,
    truncated: search.truncated,
    unreadablePages: drift.unreadablePages,
    verificationUnavailablePages: drift.verificationUnavailablePages,
    affectedTeams: Array.from(affectedTeamsMap.values()),
    graphAvailable,
  };
}

function readTeamCache(key: string): ProjectTeamRef[] | null {
  const entry = teamCache.get(key);
  if (!entry) {
    return null;
  }
  if (Date.now() > entry.expiresAt) {
    teamCache.delete(key);
    return null;
  }
  return entry.teams;
}

function writeTeamCache(key: string, teams: ProjectTeamRef[]): void {
  const now = Date.now();
  if (teamCache.size >= TEAM_CACHE_MAX_ENTRIES) {
    for (const [entryKey, entry] of teamCache) {
      if (now > entry.expiresAt) {
        teamCache.delete(entryKey);
      }
    }
    if (teamCache.size >= TEAM_CACHE_MAX_ENTRIES) {
      const oldestKey = teamCache.keys().next().value;
      if (oldestKey !== undefined) {
        teamCache.delete(oldestKey);
      }
    }
  }
  teamCache.set(key, { teams, expiresAt: now + TEAM_CACHE_TTL_MS });
}
const PR_CACHE_MAX_ENTRIES = 200;

function readPrCache(key: string): ProjectPullRequestRef[] | null {
  const entry = prCache.get(key);
  if (!entry) {
    return null;
  }
  if (Date.now() > entry.expiresAt) {
    prCache.delete(key);
    return null;
  }
  return entry.pullRequests;
}

function writePrCache(key: string, pullRequests: ProjectPullRequestRef[]): void {
  const now = Date.now();
  if (prCache.size >= PR_CACHE_MAX_ENTRIES) {
    for (const [entryKey, entry] of prCache) {
      if (now > entry.expiresAt) {
        prCache.delete(entryKey);
      }
    }
    if (prCache.size >= PR_CACHE_MAX_ENTRIES) {
      const oldestKey = prCache.keys().next().value;
      if (oldestKey !== undefined) {
        prCache.delete(oldestKey);
      }
    }
  }
  prCache.set(key, { pullRequests, expiresAt: now + TEAM_CACHE_TTL_MS });
}
function siteOrigin(siteUrl: string | undefined): string | null {
  if (!siteUrl) {
    return null;
  }
  try {
    return new URL(siteUrl).origin;
  } catch {
    return null;
  }
}

async function mapPool<T, R>(items: readonly T[], limit: number, mapper: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      const item = items[index];
      if (item !== undefined) {
        results[index] = await mapper(item);
      }
    }
  });
  await Promise.all(workers);
  return results;
}
