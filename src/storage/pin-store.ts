import { kvs, WhereConditions } from '@forge/kvs';
import type { PageIndexRecord, PinRecord, SpecAcknowledgement } from '../../shared/contract';
import {
  acknowledgementKey,
  nudgeKey,
  pageIndexKey,
  pagePinDirectoryKey,
  pageIndexPrefix,
  pagePinsKey,
  pinIssuePrefix,
  pinKey,
} from '../../shared/keys';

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
  if (!isPinRecord(value)) {
    return null;
  }
  const [directory, existingIndex]: unknown[] = await Promise.all([
    kvs.get(pagePinsKey(pageId)),
    kvs.get(pageIndexKey(pageId, issueId)),
  ]);
  const listed = isPageDirectory(directory) && directory.issueIds.includes(issueId);
  if (!listed || !isPageIndex(existingIndex)) {
    await writePageIndex(pageId, isPageIndex(existingIndex)
      ? existingIndex
      : { issueId, issueKey: value.issueKey, statusCategory: 'unknown' });
  }
  return value;
}

export async function readAcknowledgement(
  issueId: string,
  pageId: string,
  accountId: string | undefined,
): Promise<SpecAcknowledgement | null> {
  if (!accountId) {
    return null;
  }
  const value = await kvs.get<SpecAcknowledgement>(acknowledgementKey(issueId, pageId, accountId));
  if (!value
    || typeof value !== 'object'
    || value.issueId !== issueId
    || value.pageId !== pageId
    || value.accountId !== accountId
    || typeof value.acknowledgedVersion !== 'number'
    || typeof value.acknowledgedAt !== 'string') {
    return null;
  }
  return value;
}

export async function writeAcknowledgement(acknowledgement: SpecAcknowledgement): Promise<void> {
  await kvs.set(
    acknowledgementKey(acknowledgement.issueId, acknowledgement.pageId, acknowledgement.accountId),
    acknowledgement,
  );
}

export async function claimNudge(
  pageId: string,
  issueId: string,
  version: number,
  accountId: string,
): Promise<boolean> {
  const key = nudgeKey(pageId, issueId, version, accountId);
  try {
    await kvs.set(key, { claimedAt: new Date().toISOString() }, {
      keyPolicy: 'FAIL_IF_EXISTS',
    });
    return true;
  } catch (error) {
    if (await kvs.get(key) !== undefined) {
      return false;
    }
    throw error;
  }
}

export async function releaseNudgeClaim(
  pageId: string,
  issueId: string,
  version: number,
  accountId: string,
): Promise<void> {
  await kvs.delete(nudgeKey(pageId, issueId, version, accountId));
}

export async function writePin(pin: PinRecord, index: PageIndexRecord): Promise<void> {
  await kvs.set(pinKey(pin.issueId, pin.pageId), storedPin(pin));
  await writePageIndex(pin.pageId, index);
}

export async function writePinIfMissing(pin: PinRecord, index: PageIndexRecord): Promise<boolean> {
  const key = pinKey(pin.issueId, pin.pageId);
  let created = false;
  try {
    await kvs.set(key, storedPin(pin), { keyPolicy: 'FAIL_IF_EXISTS' });
    created = true;
  } catch (error) {
    if (!await readPin(pin.issueId, pin.pageId)) {
      throw error;
    }
  }
  await writePageIndex(pin.pageId, index);
  return created;
}

export async function writePageIndex(pageId: string, index: PageIndexRecord): Promise<void> {
  const indexKey = pageIndexKey(pageId, index.issueId);
  await kvs.set(indexKey, storedIndex(index));
  // Verify the write persisted; Forge KVS key-prefix queries may not be reliable.
  const written = await kvs.get(indexKey);
  if (!isPageIndex(written)) {
    console.log(`SpecPin writePageIndex verification failed for key ${indexKey}`);
  }

  // Write to the dedicated page-pins index (direct key lookup, no prefix queries needed).
  await writePagePinsIndex(pageId, index.issueId);

  const directoryKey = pagePinDirectoryKey(pageId);
  const value: unknown = await kvs.get(directoryKey);
  const issueIds = isPageDirectory(value) ? value.issueIds : [];
  if (!issueIds.includes(index.issueId)) {
    await kvs.set(directoryKey, { issueIds: [...issueIds, index.issueId] });
    const dirWritten = await kvs.get(directoryKey);
    if (!isPageDirectory(dirWritten) || !dirWritten.issueIds.includes(index.issueId)) {
      console.log(`SpecPin writePageIndex directory verification failed for key ${directoryKey}`);
    }
  }
}

/** Writes the page→issue mapping to a dedicated key that supports direct kvs.get lookups. */
export async function writePagePinsIndex(pageId: string, issueId: string): Promise<void> {
  const key = pagePinsKey(pageId);
  const value: unknown = await kvs.get(key);
  const issueIds = isPageDirectory(value) ? value.issueIds : [];
  if (!issueIds.includes(issueId)) {
    await kvs.set(key, { issueIds: [...issueIds, issueId] });
    const written: unknown = await kvs.get(key);
    console.log(`SpecPin writePagePinsIndex wrote key=${key} issueId=${issueId} written=${JSON.stringify(written)}`);
    if (!isPageDirectory(written) || !written.issueIds.includes(issueId)) {
      console.log(`SpecPin writePagePinsIndex verification failed for key ${key}`);
    }
  } else {
    console.log(`SpecPin writePagePinsIndex key=${key} already contains issueId=${issueId}`);
  }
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

function isPageDirectory(value: unknown): value is { issueIds: string[] } {
  return !!value
    && typeof value === 'object'
    && 'issueIds' in value
    && Array.isArray(value.issueIds)
    && value.issueIds.every((issueId) => typeof issueId === 'string');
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

/** Pins for one page, found through the page-pins index. Optionally recovers missing indexes. */
export async function listPinsForPage(
  pageId: string,
  options: { recoverMissingIndex?: boolean } = {},
): Promise<{ pins: IndexedPin[]; indexScanTruncated: boolean }> {
  const pins: IndexedPin[] = [];
  const issueIds = new Set<string>();
  let indexScanTruncated = false;

  // Path 1: Read from the dedicated page-pins index (direct kvs.get lookup).
  const pinsIndex: unknown = await kvs.get(pagePinsKey(pageId));
  console.log(`SpecPin byline page ${pageId} page-pins-key=${pagePinsKey(pageId)} value=${JSON.stringify(pinsIndex)}`);
  if (isPageDirectory(pinsIndex)) {
    for (let offset = 0; offset < pinsIndex.issueIds.length; offset += PAGE_QUERY_LIMIT) {
      const batch = pinsIndex.issueIds.slice(offset, offset + PAGE_QUERY_LIMIT);
      const records = await Promise.all(batch.map(async (issueId) => {
        const [pin, indexValue] = await Promise.all([
          readPin(issueId, pageId),
          kvs.get(pageIndexKey(pageId, issueId)),
        ]);
        return pin && isPageIndex(indexValue)
          ? { pin, index: indexValue, issueId }
          : null;
      }));
      for (const record of records) {
        if (record) {
          pins.push({ pin: record.pin, index: record.index });
          issueIds.add(record.issueId);
        }
      }
      if (pins.length >= MAX_INDEXED_PINS) {
        indexScanTruncated = pinsIndex.issueIds.length > pins.length;
        console.log(`SpecPin byline page ${pageId} page-pins-path found ${pins.length} pin(s) (truncated=${indexScanTruncated})`);
        return { pins, indexScanTruncated };
      }
    }
  }

  // Path 2: Fall back to the legacy directory index.
  const directory: unknown = await kvs.get(pagePinDirectoryKey(pageId));
  let directoryIssueCount = 0;
  if (isPageDirectory(directory)) {
    directoryIssueCount = directory.issueIds.length;
    for (let offset = 0; offset < directory.issueIds.length; offset += PAGE_QUERY_LIMIT) {
      const batch = directory.issueIds.slice(offset, offset + PAGE_QUERY_LIMIT);
      const records = await Promise.all(batch.map(async (issueId) => {
        if (issueIds.has(issueId)) {
          return null;
        }
        const [pin, indexValue] = await Promise.all([
          readPin(issueId, pageId),
          kvs.get(pageIndexKey(pageId, issueId)),
        ]);
        return pin && isPageIndex(indexValue)
          ? { pin, index: indexValue, issueId }
          : null;
      }));
      for (const record of records) {
        if (record) {
          pins.push({ pin: record.pin, index: record.index });
          issueIds.add(record.issueId);
        }
      }
      if (pins.length >= MAX_INDEXED_PINS) {
        indexScanTruncated = directory.issueIds.length > pins.length;
        console.log(`SpecPin byline page ${pageId} directory-path found ${pins.length} pin(s) (truncated=${indexScanTruncated})`);
        return { pins, indexScanTruncated };
      }
    }
  }

  if (pins.length > 0) {
    console.log(`SpecPin byline page ${pageId} reverse-index found ${pins.length} pin(s) (pagePins=${pinsIndex ? 'set' : 'empty'}, directory=${directoryIssueCount})`);
    return { pins, indexScanTruncated: false };
  }

  if (!options.recoverMissingIndex) {
    console.log(`SpecPin byline page ${pageId} reverse-index empty (pagePins=${pinsIndex ? 'set' : 'empty'}, directory=${directoryIssueCount}, recovery skipped)`);
    return { pins, indexScanTruncated: false };
  }

  try {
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
      }
      cursor = page.nextCursor;
    } while (cursor && pins.length < MAX_INDEXED_PINS);
  } catch (error) {
    console.log(`SpecPin byline page ${pageId} legacy index scan failed: ${error instanceof Error ? error.message : 'unknown'}`);
    return { pins, indexScanTruncated: true };
  }

  console.log(`SpecPin byline page ${pageId} legacy index scan found ${pins.length} pin(s)`);
  return { pins, indexScanTruncated: false };
}
export async function deletePin(issueId: string, pageId: string): Promise<void> {
  await Promise.all([
    kvs.delete(pinKey(issueId, pageId)),
    kvs.delete(pageIndexKey(pageId, issueId)),
  ]);

  for (const dirKey of [pagePinsKey(pageId), pagePinDirectoryKey(pageId)]) {
    const current: unknown = await kvs.get(dirKey);
    if (isPageDirectory(current) && current.issueIds.includes(issueId)) {
      const nextIds = current.issueIds.filter((id) => id !== issueId);
      await kvs.set(dirKey, { issueIds: nextIds });
    }
  }
}