import type { NudgeResponse, PageDriftResponse } from '../../shared/contract';
import { storedDriftCount, loadPageDrift, nudgeAffected } from '../services/page-drift-service';
import { readContentId, type ForgeRequest } from './request';

export async function getPageDrift(request: ForgeRequest): Promise<PageDriftResponse> {
  return loadPageDrift(readContentId(request));
}

export async function nudgePageDrift(request: ForgeRequest): Promise<NudgeResponse> {
  return nudgeAffected(readContentId(request));
}

export async function bylineProperties(request: ForgeRequest): Promise<{ title: string; tooltip: string }> {
  try {
    const behind = await storedDriftCount(readContentId(request));
    if (behind === 0) {
      return {
        title: 'Spec drift',
        tooltip: 'No in-progress work is behind this page.',
      };
    }
    return {
      title: behind === 1 ? '1 behind' : `${behind} behind`,
      tooltip: 'Work items still pinned to an older version of this page.',
    };
  } catch (error) {
    console.log(`SpecPin byline label failed: ${error instanceof Error ? error.message : 'unknown'}`);
    return { title: 'Spec drift', tooltip: 'Work still on an older version of this page.' };
  }
}
