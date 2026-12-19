import type { ProjectDriftResponse } from '../../shared/contract';
import { buildProjectDrift, type ProjectPageRead } from '../../shared/project-drift';
import { STARTED_STATUS_CATEGORY } from '../../shared/verdict';
import { fetchPageVersion } from '../confluence/client';
import { searchStartedIssues } from '../jira/client';
import { listPinsForIssue, readAcknowledgement, writePageIndex } from '../storage/pin-store';

const ISSUE_BATCH = 8;
const PAGE_BATCH = 5;

export async function loadProjectDrift(
    projectKey: string,
    siteUrl: string | undefined,
    viewerAccountId?: string,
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
  const drift = buildProjectDrift({
    issues,
    pages,
    origin: siteOrigin(siteUrl),
  });

  return {
    projectKey,
    rows: drift.rows,
    unpinned: drift.unpinned,
    coverage: drift.coverage,
    pages: drift.pages,
    scannedIssues: search.issues.length,
    truncated: search.truncated,
    unreadablePages: drift.unreadablePages,
    verificationUnavailablePages: drift.verificationUnavailablePages,
  };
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
