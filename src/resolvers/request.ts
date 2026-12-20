import type { AcknowledgePayload } from '../../shared/contract';
import { SpecPinError } from '../errors';
import type { IssueContext } from '../services/spec-context-service';

export interface ForgeRequest {
  payload?: unknown;
  context?: {
    cloudId?: string;
    accountId?: string;
    siteUrl?: string;
    extension?: {
      issue?: {
        id?: string;
        key?: string;
      };
      project?: {
        id?: string;
        key?: string;
      };
      content?: {
        id?: string | number;
      };
    };
  };
}

export function readIssueContext(request: ForgeRequest): IssueContext {
  const issue = request.context?.extension?.issue;
  if (!issue?.id || !issue.key) {
    throw new SpecPinError('SpecPin could not read this work item.');
  }

  const projectId = request.context?.extension?.project?.id;
  return {
    issueId: issue.id,
    issueKey: issue.key,
    accountId: request.context?.accountId,
    ...(projectId ? { projectId } : {}),
  };
}

export function readProjectKey(request: ForgeRequest): string {
  const projectKey = request.context?.extension?.project?.key?.trim().toUpperCase();
  if (!projectKey) {
    throw new SpecPinError('SpecPin could not read this project.');
  }
  return projectKey;
}

export function readContentId(request: ForgeRequest): string {
  const direct = request as ForgeRequest & {
    extension?: { content?: { id?: string | number } };
  };
  const raw = request.context?.extension?.content?.id ?? direct.extension?.content?.id;
  const pageId = raw === undefined ? '' : String(raw);
  if (!/^\d+$/.test(pageId)) {
    throw new SpecPinError('SpecPin could not read this page.');
  }
  return pageId;
}

export function readAcknowledgePayload(payload: unknown): AcknowledgePayload {
  if (!payload || typeof payload !== 'object' || !('pageId' in payload)) {
    throw new SpecPinError('Choose a specification to acknowledge.');
  }
  const pageId = (payload as { pageId?: unknown }).pageId;
  if (typeof pageId !== 'string') {
    throw new SpecPinError('Choose a specification to acknowledge.');
  }
  return { pageId };
}
