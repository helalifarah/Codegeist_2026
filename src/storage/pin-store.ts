import { kvs, WhereConditions } from '@forge/kvs';
import type { PageIndexRecord, PinRecord } from '../../shared/contract';
import { pageIndexKey, pageIndexPrefix, pinIssuePrefix, pinKey } from '../../shared/keys';

function isPinRecord(value: unknown): value is PinRecord {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const record = value as Partial<PinRecord>;
  return typeof record.issueId === 'string'
    && typeof record.issueKey === 'string'
    && typeof record.pageId === 'string'
    && typeof record.pinnedVersion === 'number'
    && typeof record.pinnedAt === 'string'
    && typeof record.pinnedBy === 'string'
    && (record.reason === 'started' || record.reason === 'linked_late' || record.reason === 'acknowledged');
}

/** Drop undefined optionals. The Key-Value Store rejects them. */
function storedPin(pin: PinRecord): PinRecord {
  const stored: PinRecord = {
    issueId: pin.issueId,
    issueKey: pin.issueKey,
    pageId: pin.pageId,
    pinnedVersion: pin.pinnedVersion,
    pinnedAt: pin.pinnedAt,
    pinnedBy: pin.pinnedBy,
    reason: pin.reason,
  };
  if (pin.acknowledgedBy) {
    stored.acknowledgedBy = pin.acknowledgedBy;
  }
  if (pin.acknowledgedAt) {
    stored.acknowledgedAt = pin.acknowledgedAt;
  }
  if (typeof pin.latestSeenVersion === 'number') {
    stored.latestSeenVersion = pin.latestSeenVersion;
  }
  if (pin.latestSeenAt) {
    stored.latestSeenAt = pin.latestSeenAt;
  }
  return stored;
}

function storedIndex(index: PageIndexRecord): PageIndexRecord {
  const stored: PageIndexRecord = {
    issueId: index.issueId,
    issueKey: index.issueKey,
    statusCategory: index.statusCategory,
  };
  if (index.projectId) {
    stored.projectId = index.projectId;
  }
  return stored;
}

export async function readPin(issueId: string, pageId: string): Promise<PinRecord | null> {
  const value = await kvs.get(pinKey(issueId, pageId));
  return isPinRecord(value) ? value : null;
}

export async function writePin(pin: PinRecord, index: PageIndexRecord): Promise<void> {
  await kvs.set(pinKey(pin.issueId, pin.pageId), storedPin(pin));
  await kvs.set(pageIndexKey(pin.pageId, pin.issueId), storedIndex(index));
}

export interface IndexedPin {
  pin: PinRecord;
  index: PageIndexRecord;
}

const PAGE_QUERY_LIMIT = 20;
const MAX_INDEXED_PINS = 100;

function isPageIndex(value: unknown): value is PageIndexRecord {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const record = value as Partial<PageIndexRecord>;
  return typeof record.issueId === 'string'
    && typeof record.issueKey === 'string'
    && (record.statusCategory === 'new'
      || record.statusCategory === 'indeterminate'
      || record.statusCategory === 'done'
      || record.statusCategory === 'unknown');
}

/** Pins stored for one work item. An item has one pin per linked page. */
export async function listPinsForIssue(issueId: string): Promise<PinRecord[]> {
  const pins: PinRecord[] = [];
  let cursor: string | undefined;

  do {
    const query = kvs.query()
      .where('key', WhereConditions.beginsWith(pinIssuePrefix(issueId)))
      .limit(PAGE_QUERY_LIMIT);
    const page = await (cursor ? query.cursor(cursor) : query).getMany();
    for (const result of page.results) {
      if (isPinRecord(result.value)) {
        pins.push(result.value);
      }
    }
    cursor = page.nextCursor;
  } while (cursor);

  return pins;
}

/** Pins for one page, found through the reverse index. Stops at 100. */
export async function listPinsForPage(pageId: string): Promise<IndexedPin[]> {
  const pins: IndexedPin[] = [];
  let cursor: string | undefined;

  do {
    const query = kvs.query()
      .where('key', WhereConditions.beginsWith(pageIndexPrefix(pageId)))
      .limit(PAGE_QUERY_LIMIT);
    const page = await (cursor ? query.cursor(cursor) : query).getMany();

    for (const result of page.results) {
      if (!isPageIndex(result.value)) {
        continue;
      }
      const pin = await readPin(result.value.issueId, pageId);
      if (pin) {
        pins.push({ pin, index: result.value });
      }
      if (pins.length >= MAX_INDEXED_PINS) {
        return pins;
      }
    }
    cursor = page.nextCursor;
  } while (cursor);

  return pins;
}
