import type { ProjectDriftResponse } from '../../shared/contract';
import { loadProjectDrift } from '../services/project-drift-service';
import { readProjectKey, type ForgeRequest } from './request';

export async function getProjectDrift(request: ForgeRequest): Promise<ProjectDriftResponse> {
  const cloudId = request.context?.cloudId?.trim() || undefined;
  return loadProjectDrift(
      readProjectKey(request),
      request.context?.siteUrl,
      request.context?.accountId,
      cloudId,
  );
}