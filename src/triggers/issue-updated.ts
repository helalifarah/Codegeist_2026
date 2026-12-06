import { enteredStartedStatus, type StatusChange, type StatusSnapshot } from '../../shared/start-transition';
import { pinIssueOnStart, type IssueContext } from '../services/spec-context-service';

interface RawStatus {
  id?: string;
  statusCategory?: {
    key?: string;
  };
}

interface IssueUpdatedEvent {
  selfGenerated?: boolean;
  atlassianId?: string;
  issue?: {
    id?: string;
    key?: string;
    fields?: {
      project?: {
        id?: string;
      };
      status?: RawStatus;
    };
  };
  changelog?: {
    items?: StatusChange[];
  };
  associatedStatuses?: RawStatus[] | {
    associatedStatuses?: RawStatus[];
  };
}

export async function onIssueUpdated(event: unknown): Promise<void> {
  const issue = readStart(event);
  if (!issue) {
    return;
  }
  const pinned = await pinIssueOnStart(issue);
  console.log(`SpecPin start trigger for ${issue.issueKey} pinned ${pinned} page(s)`);
}

function readStart(event: unknown): IssueContext | null {
  if (!isIssueUpdated(event) || event.selfGenerated) {
    return null;
  }
  const issue = event.issue;
  if (!issue?.id || !issue.key) {
    return null;
  }
  const started = enteredStartedStatus({
    changes: event.changelog?.items ?? [],
    currentCategory: issue.fields?.status?.statusCategory?.key,
    statuses: statusSnapshots(event.associatedStatuses),
  });
  if (!started) {
    return null;
  }

  const projectId = issue.fields?.project?.id;
  return {
    issueId: issue.id,
    issueKey: issue.key,
    accountId: event.atlassianId,
    ...(projectId ? { projectId } : {}),
  };
}

function isIssueUpdated(event: unknown): event is IssueUpdatedEvent {
  return Boolean(event) && typeof event === 'object';
}

function statusSnapshots(value: IssueUpdatedEvent['associatedStatuses']): StatusSnapshot[] {
  const list = Array.isArray(value) ? value : value?.associatedStatuses;
  if (!Array.isArray(list)) {
    return [];
  }
  return list.map((status) => ({
    id: status.id,
    category: status.statusCategory?.key,
  }));
}
