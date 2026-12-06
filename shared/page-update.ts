import type { PinRecord } from './contract';

export interface PageUpdate {
  pageId: string;
  version: number;
}

interface PageContent {
  id?: string | number;
  type?: string;
  version?: {
    number?: number;
  };
}

/**
 * Reads a Confluence page-updated event. Returns null for anything that is not a real page save.
 * The version is the new page version. Callers must not move the pin to it.
 */
export function readPageUpdate(event: unknown): PageUpdate | null {
  if (!event || typeof event !== 'object') {
    return null;
  }
  const record = event as { selfGenerated?: boolean; content?: PageContent };
  if (record.selfGenerated || record.content?.type !== 'page') {
    return null;
  }
  const pageId = record.content.id === undefined ? '' : String(record.content.id);
  const version = record.content.version?.number;
  if (!/^\d+$/.test(pageId) || typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return null;
  }
  return { pageId, version };
}

/** Returns the pin with the seen version recorded, or null when this event is not newer. */
export function withSeenVersion(pin: PinRecord, version: number, seenAt: string): PinRecord | null {
  if (pin.latestSeenVersion !== undefined && version <= pin.latestSeenVersion) {
    return null;
  }
  return {
    ...pin,
    latestSeenVersion: version,
    latestSeenAt: seenAt,
  };
}
