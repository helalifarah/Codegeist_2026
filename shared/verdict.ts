import type {
  OverallVerdict,
  PinRecord,
  SpecContextResponse,
  SpecState,
  SpecView,
  StatusCategoryKey,
} from './contract';
import { buildCompareUrl, type LinkedConfluencePage } from './links';

export const STARTED_STATUS_CATEGORY: StatusCategoryKey = 'indeterminate';

export interface PageRead {
  ok: true;
  version: number;
  title: string;
  editorAccountId?: string | null;
  editorName?: string | null;
  modifiedAt?: string | null;
  versionMessage?: string | null;
}

export interface PageReadFailure {
  ok: false;
  reason: string;
  /** Permission or missing page. Do not fall back to a stored version. */
  blocked?: boolean;
}

export type PageReadResult = PageRead | PageReadFailure;

export function normalizeStatusCategory(key: string | undefined): StatusCategoryKey {
  if (key === 'new' || key === 'indeterminate' || key === 'done') {
    return key;
  }
  return 'unknown';
}

export function isStartedStatus(category: StatusCategoryKey): boolean {
  return category === STARTED_STATUS_CATEGORY;
}

export function isUnfinishedTrackedStatus(category: StatusCategoryKey): boolean {
  return category === 'new' || category === STARTED_STATUS_CATEGORY;
}

export function versionsBehind(pinnedVersion: number | null, currentVersion: number | null): number {
  if (pinnedVersion === null || currentVersion === null) {
    return 0;
  }
  return Math.max(0, currentVersion - pinnedVersion);
}

export function specState(input: {
  started: boolean;
  pinnedVersion: number | null;
  currentVersion: number | null;
}): SpecState {
  if (input.currentVersion === null && input.pinnedVersion !== null) {
    return 'unavailable';
  }
  if (!input.started && input.pinnedVersion === null) {
    return 'not_started';
  }
  if (input.currentVersion === null) {
    return 'unavailable';
  }
  if (input.pinnedVersion === null) {
    return 'not_started';
  }
  if (input.currentVersion > input.pinnedVersion) {
    return 'stale';
  }
  return 'current';
}

export function countsAsStoredDrift(input: {
  pinnedVersion: number;
  latestSeenVersion?: number;
  statusCategory: StatusCategoryKey;
}): boolean {
  return input.statusCategory !== 'done'
    && input.latestSeenVersion !== undefined
    && input.latestSeenVersion > input.pinnedVersion;
}

export function shouldPinOnView(input: {
  started: boolean;
  pin: PinRecord | null;
  currentVersion: number | null;
}): boolean {
  return input.started && input.pin === null && input.currentVersion !== null;
}

export function observedVersion(current: PageReadResult): number | null {
  if (current.ok) {
    return current.version;
  }
  return null;
}

export function toSpecView(input: {
  page: LinkedConfluencePage;
  pin: PinRecord | null;
  current: PageReadResult;
  started: boolean;
  acknowledgement?: { acknowledgedVersion: number; acknowledgedAt: string } | null;
}): SpecView {
  const currentVersion = observedVersion(input.current);
  const pinnedVersion = input.pin?.pinnedVersion ?? null;
  const baselineState = specState({
    started: input.started,
    pinnedVersion,
    currentVersion,
  });
  const behind = versionsBehind(pinnedVersion, currentVersion);
  const acknowledged = behind > 0
    && input.acknowledgement !== null
    && input.acknowledgement !== undefined
    && currentVersion !== null
    && input.acknowledgement.acknowledgedVersion >= currentVersion;
  const state = baselineState === 'stale' && acknowledged ? 'current' : baselineState;
  const title = input.current.ok && input.current.title.trim().length > 0
    ? input.current.title
    : input.page.title;

  return {
    pageId: input.page.pageId,
    title,
    url: input.page.url,
    state,
    pinnedVersion,
    currentVersion,
    latestSeenVersion: input.pin?.latestSeenVersion ?? null,
    versionsBehind: behind,
    acknowledgedVersion: input.acknowledgement?.acknowledgedVersion ?? null,
    acknowledged,
    comparisonUrl: behind > 0
      ? buildCompareUrl(input.page.origin, input.page.pageId, pinnedVersion as number, currentVersion as number)
      : null,
    editorAccountId: input.current.ok ? input.current.editorAccountId ?? null : null,
    editorName: input.current.ok ? input.current.editorName ?? null : null,
    modifiedAt: input.current.ok ? input.current.modifiedAt ?? null : null,
    versionMessage: input.current.ok ? input.current.versionMessage ?? null : null,
    unavailableKind: currentVersion === null && !input.current.ok
      ? input.current.blocked ? 'inaccessible' : 'error'
      : null,
    unavailableReason: currentVersion === null && !input.current.ok ? input.current.reason : null,
    acknowledgedAt: acknowledged ? input.acknowledgement?.acknowledgedAt ?? null : null,
  };
}

export function overallVerdict(states: readonly SpecState[]): OverallVerdict {
  if (states.length === 0) {
    return 'empty';
  }
  if (states.some((state) => state === 'unavailable')) {
    return 'unavailable';
  }
  if (states.some((state) => state === 'stale')) {
    return 'stale';
  }
  if (states.every((state) => state === 'not_started')) {
    return 'not_started';
  }
  return 'current';
}

export function describeVerdict(response: Pick<SpecContextResponse, 'verdict' | 'specs'>): string {
  switch (response.verdict) {
    case 'empty':
      return 'Link a Confluence page to this work item. SpecPin pins that version when work starts.';
    case 'not_started':
      return 'Versions are pinned when this work item moves to In Progress.';
    case 'current':
      {
        const acknowledgedChanges = response.specs.filter((spec) =>
          spec.versionsBehind > 0 && spec.acknowledged);
        if (acknowledgedChanges.length > 0) {
          const label = acknowledgedChanges.length === 1 ? 'specification' : 'specifications';
          return `${acknowledgedChanges.length} changed ${label} acknowledged by you. The original starting versions are retained.`;
        }
      }
      return 'Linked specifications match the versions this work started from.';
    case 'unavailable': {
      const inaccessible = response.specs.some((spec) => spec.unavailableKind === 'inaccessible');
      return inaccessible
        ? 'A linked specification is inaccessible. Ask a human to verify it before continuing.'
        : 'SpecPin could not verify a linked specification. Do not assume it is current.';
    }
    case 'stale': {
      const stale = response.specs.filter((spec) => spec.state === 'stale');
      const behind = stale.reduce((sum, spec) => sum + spec.versionsBehind, 0);
      const pageLabel = stale.length === 1 ? 'specification' : 'specifications';
      const versionLabel = behind === 1 ? 'version' : 'versions';
      return `${stale.length} ${pageLabel} changed · ${behind} ${versionLabel} behind.`;
    }
    default: {
      const never: never = response.verdict;
      return never;
    }
  }
}

export function versionLabel(spec: SpecView): string {
  if (spec.pinnedVersion === null && spec.currentVersion === null) {
    return 'Version unavailable';
  }
  if (spec.pinnedVersion === null && spec.currentVersion !== null) {
    return `Current v${spec.currentVersion}`;
  }
  if (spec.pinnedVersion !== null && spec.currentVersion === null) {
    return `Pinned v${spec.pinnedVersion}`;
  }
  return `Pinned v${spec.pinnedVersion} · Now v${spec.currentVersion}`;
}
