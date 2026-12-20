import type { ImpactAssessment } from '../../shared/contract';
import { readContentId, type ForgeRequest } from './request';
import { loadPageDrift } from '../services/page-drift-service';
import { ImpactAssessmentService } from '../services/impact-assessment-service';
import { TeamworkGraphService } from '../services/teamwork-graph-service';

/** Best-effort cloud site id from the Forge site URL. CONFIRM against your test
 *  site — Teamwork Graph ARIs may use a different segment than the URL hostname. */
function siteIdFromUrl(siteUrl: string | undefined): string {
  if (!siteUrl) return '';
  try {
    return new URL(siteUrl).hostname.replace('.atlassian.net', '');
  } catch {
    return '';
  }
}

export async function getImpactAssessment(request: ForgeRequest): Promise<ImpactAssessment> {
  const pageId = readContentId(request);
  const siteUrl = request.context?.siteUrl;
  const siteId = typeof request.context?.cloudId === 'string' && request.context.cloudId.length > 0
      ? request.context.cloudId
      : siteIdFromUrl(siteUrl);
  const viewerAccountId = request.context?.accountId;

  // 1. SpecPin freshness truth (pins + acknowledgements, read-only).
  const drift = await loadPageDrift(pageId, viewerAccountId);

  const workItems = drift.affected.map((item) => ({
    issueId: item.issueId,
    issueKey: item.issueKey,
    summary: item.summary,
    statusName: item.statusName,
    assigneeAccountId: item.assigneeAccountId,
    assigneeName: item.assigneeName,
    pinnedVersion: item.pinnedVersion,
    currentVersion: item.currentVersion,
    acknowledged: item.acknowledged,
    acknowledgedAt: item.acknowledgedAt ?? null,
  }));

  // Page-level baseline = earliest pinned version across affected work items.
  const pinnedVersions = workItems.map((w) => w.pinnedVersion);
  const specPinnedVersion =
    pinnedVersions.length > 0 ? Math.min(...pinnedVersions) : (drift.currentVersion ?? 0);

  // 2. Combine freshness truth with Teamwork Graph context.
  const graph = new TeamworkGraphService(siteId);
  return new ImpactAssessmentService(graph).assessSpecification({
    pageId,
    pageTitle: drift.pageTitle,
    pinnedVersion: specPinnedVersion,
    currentVersion: drift.currentVersion,
    changedAt: drift.modifiedAt ?? null,
    workItems,
    siteId,
  });
}