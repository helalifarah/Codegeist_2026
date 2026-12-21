import api, { route } from '@forge/api';
import type { StatusCategoryKey } from '../../shared/contract';
import type { RemoteLinkInput } from '../../shared/links';
import { MAX_PROJECT_ISSUES, parseStartedSearch, type StartedIssue } from '../../shared/project-drift';
import { normalizeStatusCategory } from '../../shared/verdict';
import type { ProductAuth } from '../auth';
import { ProductRequestError } from '../errors';

function jira(auth: ProductAuth) {
  return auth === 'app' ? api.asApp() : api.asUser();
}

export interface IssueStatus {
  name: string;
  category: StatusCategoryKey;
}

interface JiraStatusBody {
  id?: string;
  key?: string;
  fields?: {
    project?: {
      id?: string;
    };
    assignee?: {
      accountId?: string;
    } | null;
    status?: {
      name?: string;
      statusCategory?: {
        key?: string;
      };
    };
  };
}

interface JiraRemoteLinkBody {
  globalId?: string;
  application?: {
    type?: string;
  };
  object?: {
    url?: string;
    title?: string;
  };
}

export interface IssueIdentity {
  id: string;
  key: string;
  projectId?: string;
  assigneeAccountId?: string;
}

export async function fetchIssueIdentity(issueIdOrKey: string, auth: ProductAuth = 'user'): Promise<IssueIdentity> {
  const response = await jira(auth).requestJira(
    route`/rest/api/3/issue/${issueIdOrKey}?fields=project,assignee`,
    { headers: { Accept: 'application/json' } },
  );
  if (!response.ok) {
    throw new ProductRequestError(response.status, 'jira');
  }
  const body = (await response.json()) as JiraStatusBody;
  if (!body.id || !body.key) {
    throw new ProductRequestError(response.status, 'jira', 'Jira did not return an id for that work item.');
  }
  return {
    id: body.id,
    key: body.key,
    ...(body.fields?.project?.id ? { projectId: body.fields.project.id } : {}),
    ...(body.fields?.assignee?.accountId ? { assigneeAccountId: body.fields.assignee.accountId } : {}),
  };
}

export async function fetchIssueStatus(issueIdOrKey: string, auth: ProductAuth = 'user'): Promise<IssueStatus> {
  const response = await jira(auth).requestJira(
    route`/rest/api/3/issue/${issueIdOrKey}?fields=status`,
    { headers: { Accept: 'application/json' } },
  );
  if (!response.ok) {
    throw new ProductRequestError(response.status, 'jira');
  }

  const body = (await response.json()) as JiraStatusBody;
  return {
    name: body.fields?.status?.name ?? 'Unknown',
    category: normalizeStatusCategory(body.fields?.status?.statusCategory?.key),
  };
}

const PROJECT_KEY = /^[A-Z][A-Z0-9_]+$/;

/** In-progress work in one project, most recently updated first. Runs as the user. */
export async function searchStartedIssues(projectKey: string, auth: ProductAuth = 'user'): Promise<{
  issues: StartedIssue[];
  truncated: boolean;
}> {
  if (!PROJECT_KEY.test(projectKey)) {
    throw new ProductRequestError(400, 'jira', 'SpecPin could not read this project.');
  }
  const response = await jira(auth).requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      jql: `project = "${projectKey}" AND statusCategory = "In Progress" ORDER BY updated DESC`,
      maxResults: MAX_PROJECT_ISSUES,
      fields: ['summary', 'assignee', 'status'],
    }),
  });
  if (!response.ok) {
    throw new ProductRequestError(response.status, 'jira');
  }
  return parseStartedSearch(await response.json());
}

export async function fetchRemoteLinks(issueIdOrKey: string, auth: ProductAuth = 'user'): Promise<RemoteLinkInput[]> {
  const response = await jira(auth).requestJira(
    route`/rest/api/3/issue/${issueIdOrKey}/remotelink`,
    { headers: { Accept: 'application/json' } },
  );
  if (!response.ok) {
    throw new ProductRequestError(response.status, 'jira');
  }

  const body = (await response.json()) as JiraRemoteLinkBody[];
  if (!Array.isArray(body)) {
    return [];
  }

  return body.map((link) => ({
    globalId: link.globalId,
    applicationType: link.application?.type,
    url: link.object?.url,
    title: link.object?.title,
  }));
}

export interface IssueBrief {
  key: string;
  summary: string;
  statusName: string;
  category: StatusCategoryKey;
  assigneeAccountId: string | null;
  assigneeName: string | null;
}

interface JiraIssueBriefBody {
  key?: string;
  fields?: {
    summary?: string;
    assignee?: {
      accountId?: string;
      displayName?: string;
    } | null;
    status?: {
      name?: string;
      statusCategory?: {
        key?: string;
      };
    };
  };
}

export async function fetchIssueBrief(issueIdOrKey: string, auth: ProductAuth = 'user'): Promise<IssueBrief | null> {
  const response = await jira(auth).requestJira(
    route`/rest/api/3/issue/${issueIdOrKey}?fields=summary,assignee,status`,
    { headers: { Accept: 'application/json' } },
  );
  if (response.status === 403 || response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new ProductRequestError(response.status, 'jira');
  }

  const body = (await response.json()) as JiraIssueBriefBody;
  const assignee = body.fields?.assignee;
  return {
    key: body.key ?? issueIdOrKey,
    summary: body.fields?.summary?.trim() || issueIdOrKey,
    statusName: body.fields?.status?.name ?? 'Unknown',
    category: normalizeStatusCategory(body.fields?.status?.statusCategory?.key),
    assigneeAccountId: assignee?.accountId ?? null,
    assigneeName: assignee?.displayName?.trim() || null,
  };
}

export async function notifyAccount(issueKey: string, accountId: string, message: string): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);

  try {
    const response = await api.asApp().requestJira(
        route`/rest/api/3/issue/${issueKey}/comment`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            body: {
              type: 'doc',
              version: 1,
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'mention', attrs: { id: accountId } },
                    { type: 'text', text: ` ${message}` },
                  ],
                },
              ],
            },
          }),
        },
    );
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 300);
      console.log(`SpecPin nudge comment on ${issueKey} failed ${response.status}: ${detail}`);
      throw new ProductRequestError(
          response.status,
          'jira',
          `Jira returned ${response.status} while notifying ${issueKey}.`,
      );
    }
  } finally {
    clearTimeout(timer);
  }
}