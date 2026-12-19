import type { ProjectDriftResponse } from '../../shared/contract';
import { loadProjectDrift } from '../services/project-drift-service';
import { readProjectKey, type ForgeRequest } from './request';

export async function getProjectDrift(request: ForgeRequest): Promise<ProjectDriftResponse> {
  return loadProjectDrift(
      readProjectKey(request),
      request.context?.siteUrl,
      request.context?.accountId,
  );
}
