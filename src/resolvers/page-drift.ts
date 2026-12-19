import type { NudgeResponse, PageDriftResponse } from '../../shared/contract';
import { loadPageDrift, nudgeAffected } from '../services/page-drift-service';
import { readContentId, type ForgeRequest } from './request';

export async function getPageDrift(request: ForgeRequest): Promise<PageDriftResponse> {
  return loadPageDrift(readContentId(request), request.context?.accountId);
}

export async function nudgePageDrift(request: ForgeRequest): Promise<NudgeResponse> {
  return nudgeAffected(readContentId(request));
}

export async function bylineProperties(request: ForgeRequest): Promise<{ title: string; tooltip: string }> {
  try {
    const drift = await loadPageDrift(readContentId(request), request.context?.accountId);
    const affected = drift.affectedCount;
    const awaitingReview = drift.awaitingReviewCount;
    if (drift.unavailableIssues > 0 || drift.indexScanTruncated) {
      return {
        title: affected > 0 ? `${affected} behind · verification incomplete` : 'Verification incomplete',
        tooltip: drift.indexScanTruncated
            ? 'SpecPin reached its bounded page index scan. Some affected work may not be shown; refresh the Jira project page and reload this page.'
            : `${drift.unavailableIssues} linked work item(s) could not be verified. Do not assume they are current.`,
      };
    }
    if (affected === 0) {
      return {
        title: 'Spec drift',
        tooltip: 'No unfinished, tracked work is affected by a newer version of this specification.',
      };
    }
    if (awaitingReview === 0) {
      return {
        title: 'All reviewed',
        tooltip: `All ${affected} work item(s) on an older starting version have been acknowledged.`,
      };
    }
    return {
      title: `${awaitingReview} awaiting review`,
      tooltip: `${affected} work item(s) started on an older version: ${awaitingReview} awaiting review, ${drift.acknowledgedCount} acknowledged.`,
    };
  } catch (error) {
    console.log(`SpecPin byline label failed: ${error instanceof Error ? error.message : 'unknown'}`);
    return { title: 'SpecPin unavailable', tooltip: 'Could not verify which work items are affected. Refresh or ask an administrator to check access.' };
  }
}
