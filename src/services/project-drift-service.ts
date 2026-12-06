import type { ProjectDriftResponse } from '../../shared/contract';
import { buildProjectDrift, type ProjectPageRead } from '../../shared/project-drift';
import { fetchPageVersion } from '../confluence/client';
import { searchStartedIssues } from '../jira/client';
import { listPinsForIssue } from '../storage/pin-store';

const ISSUE_BATCH = 8;
const PAGE_BATCH = 5;

export async function loadProjectDrift(projectKey: string, siteUrl: string | undefined): Promise<ProjectDriftResponse> {
  const search = await searchStartedIssues(projectKey, 'user');
  const issues = await mapPool(search.issues, ISSUE_BATCH, async (issue) => ({
    ...issue,
    pins: await listPinsForIssue(issue.id),
  }));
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
