import { unknownCheck, type SpecCheckResponse } from '../../shared/spec-check';
import { checkIssueSpec } from '../services/spec-context-service';

const ISSUE_KEY = /^[A-Za-z][A-Za-z0-9_]*-\d+$/;

export async function checkSpecCurrent(payload: unknown): Promise<SpecCheckResponse> {
  const issueKey = readIssueKey(payload);
  if (!issueKey) {
    return unknownCheck('', 'Provide a Jira work item key, such as SP-4701.');
  }
  try {
    return await checkIssueSpec(issueKey);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'SpecPin could not check this work item.';
    return unknownCheck(issueKey, message);
  }
}

function readIssueKey(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') {
    return null;
  }
  const record = payload as {
    issueKey?: unknown;
    inputs?: { issueKey?: unknown };
    context?: {
      jira?: { issueKey?: unknown };
      extension?: { issue?: { key?: unknown } };
    };
  };
  const raw = record.issueKey
    ?? record.inputs?.issueKey
    ?? record.context?.jira?.issueKey
    ?? record.context?.extension?.issue?.key;
  if (typeof raw !== 'string') {
    return null;
  }
  const issueKey = raw.trim().toUpperCase();
  return ISSUE_KEY.test(issueKey) ? issueKey : null;
}
