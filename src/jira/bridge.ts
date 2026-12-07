import api, { route } from '@forge/api';
import type { PinRecord, SpecAcknowledgement } from '../../shared/contract';
import type { ProductAuth } from '../auth';

export const BRIDGE_PROPERTY = 'specpin';

export interface BridgeAck {
  version: number;
  at: string;
}

export interface BridgePage {
  pinnedVersion: number;
  acks: Record<string, BridgeAck>;
}

export interface BridgeValue {
  pageIds: string[];
  pages: Record<string, BridgePage>;
}

export interface BridgeIssue {
  issueId: string;
  issueKey: string;
  summary: string;
  statusName: string;
  statusCategory: string;
  assigneeAccountId: string | null;
  assigneeName: string | null;
  page: BridgePage;
}

function jira(auth: ProductAuth) {
  return auth === 'app' ? api.asApp() : api.asUser();
}

function emptyValue(): BridgeValue {
  return { pageIds: [], pages: {} };
}

function parseValue(raw: unknown): BridgeValue {
  const value = emptyValue();
  if (!raw || typeof raw !== 'object') {
    return value;
  }
  const pages = (raw as { pages?: unknown }).pages;
  if (!pages || typeof pages !== 'object') {
    return value;
  }
  for (const [pageId, entry] of Object.entries(pages as Record<string, unknown>)) {
    const record = entry as Partial<BridgePage> | null;
    if (!record || typeof record.pinnedVersion !== 'number') {
      continue;
    }
    value.pages[pageId] = {
      pinnedVersion: record.pinnedVersion,
      acks: record.acks && typeof record.acks === 'object' ? record.acks : {},
    };
    value.pageIds.push(pageId);
  }
  return value;
}

async function readValue(issueKey: string, auth: ProductAuth): Promise<BridgeValue | null> {
  const response = await jira(auth).requestJira(
    route`/rest/api/3/issue/${issueKey}/properties/${BRIDGE_PROPERTY}`,
    { headers: { Accept: 'application/json' } },
  );
  if (response.status === 404) {
    return emptyValue();
  }
  if (!response.ok) {
    return null;
  }
  const body = (await response.json()) as { value?: unknown };
  return parseValue(body.value);
}

async function writeValue(issueKey: string, value: BridgeValue, auth: ProductAuth): Promise<boolean> {
  const response = await jira(auth).requestJira(
    route`/rest/api/3/issue/${issueKey}/properties/${BRIDGE_PROPERTY}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(value),
    },
  );
  return response.ok;
}

/**
 * Jira and Confluence are separate installations with separate storage.
 * The pin lives in Jira, so a copy is written to an issue property that the Confluence side can query.
 */
export async function mirrorPin(
  pin: Pick<PinRecord, 'issueKey' | 'pageId' | 'pinnedVersion'>,
  acknowledgement?: Pick<SpecAcknowledgement, 'accountId' | 'acknowledgedVersion' | 'acknowledgedAt'> | null,
  auth: ProductAuth = 'app',
): Promise<void> {
  try {
    const current = await readValue(pin.issueKey, auth);
    if (!current) {
      console.log(`SpecPin bridge could not read property for ${pin.issueKey}`);
      return;
    }
    const existing = current.pages[pin.pageId];
    const acks = { ...(existing?.acks ?? {}) };
    if (acknowledgement) {
      acks[acknowledgement.accountId] = {
        version: acknowledgement.acknowledgedVersion,
        at: acknowledgement.acknowledgedAt,
      };
    }
    const next: BridgePage = { pinnedVersion: pin.pinnedVersion, acks };
    if (existing
      && existing.pinnedVersion === next.pinnedVersion
      && JSON.stringify(existing.acks) === JSON.stringify(next.acks)) {
      return;
    }
    const pages = { ...current.pages, [pin.pageId]: next };
    const written = await writeValue(pin.issueKey, { pageIds: Object.keys(pages), pages }, auth);
    console.log(`SpecPin bridge ${written ? 'wrote' : 'failed to write'} ${pin.issueKey} page ${pin.pageId}`);
  } catch (error) {
    console.log(`SpecPin bridge error for ${pin.issueKey}: ${error instanceof Error ? error.message : 'unknown'}`);
  }
}

interface SearchIssue {
  id?: string;
  key?: string;
  fields?: {
    summary?: string;
    assignee?: { accountId?: string; displayName?: string } | null;
    status?: { name?: string; statusCategory?: { key?: string } };
  };
  properties?: Record<string, unknown>;
}

const SEARCH_LIMIT = 100;

/** Work items pinned to a page, read from Jira so the Confluence installation can see them. */
export async function findPinnedIssues(
  pageId: string,
  auth: ProductAuth = 'user',
): Promise<{ issues: BridgeIssue[]; truncated: boolean }> {
  if (!/^\d+$/.test(pageId)) {
    return { issues: [], truncated: false };
  }
  const response = await jira(auth).requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jql: `issue.property[${BRIDGE_PROPERTY}].pageIds = "${pageId}" ORDER BY key ASC`,
      maxResults: SEARCH_LIMIT,
      fields: ['summary', 'assignee', 'status'],
      properties: [BRIDGE_PROPERTY],
    }),
  });
  if (!response.ok) {
    throw new Error(`Jira search returned ${response.status}`);
  }
  const body = (await response.json()) as { issues?: SearchIssue[]; nextPageToken?: string };
  const issues: BridgeIssue[] = [];
  for (const issue of body.issues ?? []) {
    if (!issue.id || !issue.key) {
      continue;
    }
    const raw = issue.properties?.[BRIDGE_PROPERTY];
    const value = parseValue(raw && typeof raw === 'object' && 'value' in raw ? (raw as { value: unknown }).value : raw);
    const page = value.pages[pageId];
    if (!page) {
      continue;
    }
    issues.push({
      issueId: issue.id,
      issueKey: issue.key,
      summary: issue.fields?.summary?.trim() || issue.key,
      statusName: issue.fields?.status?.name ?? 'Unknown',
      statusCategory: issue.fields?.status?.statusCategory?.key ?? 'unknown',
      assigneeAccountId: issue.fields?.assignee?.accountId ?? null,
      assigneeName: issue.fields?.assignee?.displayName?.trim() || null,
      page,
    });
  }
  return { issues, truncated: Boolean(body.nextPageToken) };
}
