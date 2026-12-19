import type { SpecContextResponse, SpecView } from './contract';
import { describeVerdict } from './verdict';

export type AgentVerdict = 'current' | 'stale' | 'blocked' | 'unknown';
export type AgentStatus = 'current' | 'stale' | 'pin_missing' | 'inaccessible' | 'error';
export type RecommendedAction = 'continue' | 'review_spec' | 'ask_human';

export interface SpecCheckItem {
  pageId: string;
  title: string;
  pageUrl: string;
  pinnedVersion: number | null;
  currentVersion: number | null;
  latestSeenVersion: number | null;
  changed: boolean;
  acknowledged: boolean;
  versionsBehind: number;
  editorName: string | null;
  modifiedAt: string | null;
  versionMessage: string | null;
  compareUrl: string | null;
  /** Kept for clients of the first SpecPin action contract. */
  comparisonUrl: string | null;
  recommendation: RecommendedAction;
  /** Kept for clients of the first SpecPin action contract. */
  recommendedAction: RecommendedAction;
}

export interface SpecCheckResponse {
  status: AgentStatus;
  issueKey: string;
  verdict: AgentVerdict;
  summary: string;
  specs: SpecCheckItem[];
}

export function toSpecCheck(context: SpecContextResponse): SpecCheckResponse {
  const status = agentStatus(context);
  const verdict = legacyVerdict(status);
  return {
    status,
    issueKey: context.issueKey,
    verdict,
    summary: agentSummary(status, context),
    specs: context.specs.map(toSpecCheckItem),
  };
}

function agentStatus(context: SpecContextResponse): AgentStatus {
  if (context.specs.some((spec) => spec.unavailableKind === 'inaccessible')) {
    return 'inaccessible';
  }
  if (context.specs.some((spec) => spec.unavailableKind === 'error')) {
    return 'error';
  }
  if (context.specs.some((spec) => spec.versionsBehind > 0 && !spec.acknowledged)) {
    return 'stale';
  }
  if (!context.started || context.verdict === 'empty'
      || context.specs.some((spec) => spec.state === 'not_started')) {
    return 'pin_missing';
  }
  return 'current';
}

export function unknownCheck(issueKey: string, summary: string): SpecCheckResponse {
  return { status: 'error', issueKey, verdict: 'unknown', summary, specs: [] };
}

function legacyVerdict(status: AgentStatus): AgentVerdict {
  switch (status) {
    case 'current':
      return 'current';
    case 'stale':
      return 'stale';
    case 'inaccessible':
    case 'error':
      return 'blocked';
    case 'pin_missing':
      return 'unknown';
    default: {
      const never: never = status;
      return never;
    }
  }
}

function agentSummary(status: AgentStatus, context: SpecContextResponse): string {
  switch (status) {
    case 'current':
      return 'The linked specifications match their starting versions, or the assigned person has acknowledged the newer versions. It is safe to continue.';
    case 'stale': {
      const staleDetails = context.specs
          .filter((spec) => spec.versionsBehind > 0 && !spec.acknowledged)
          .map((spec) => {
            const editor = spec.editorName ? ` by ${spec.editorName}` : '';
            const note = spec.versionMessage ? ` (Note: "${spec.versionMessage}")` : '';
            const diff = spec.comparisonUrl ? ` — Compare diff: ${spec.comparisonUrl}` : '';
            return `"${spec.title}" moved from v${spec.pinnedVersion} to v${spec.currentVersion}${editor}${note}${diff}`;
          })
          .join('; ');
      return staleDetails
          ? `Stop. ${describeVerdict(context)} ${staleDetails}. A human must review the diff and acknowledge the latest version in Jira before work continues.`
          : `Stop. ${describeVerdict(context)} A human must review the specification before any work continues.`;
    }
    case 'inaccessible':
      return 'Stop. A linked specification is inaccessible. Ask a human to verify access before continuing.';
    case 'error':
      return 'Stop. SpecPin could not verify the linked specification. Do not assume it is current.';
    case 'pin_missing':
      return context.verdict === 'empty'
          ? 'No Confluence specification is linked to this work item. Ask a human which specification to use.'
          : 'Work has started but no specification version is pinned. Ask a human to establish the baseline.';
    default: {
      const never: never = status;
      return never;
    }
  }
}

function toSpecCheckItem(spec: SpecView): SpecCheckItem {
  const recommendation = recommendedAction(spec);
  return {
    pageId: spec.pageId,
    title: spec.title,
    pageUrl: spec.url,
    pinnedVersion: spec.pinnedVersion,
    currentVersion: spec.currentVersion,
    latestSeenVersion: spec.latestSeenVersion,
    changed: spec.versionsBehind > 0
        || (spec.pinnedVersion !== null
            && spec.latestSeenVersion !== null
            && spec.latestSeenVersion > spec.pinnedVersion),
    acknowledged: spec.acknowledged,
    versionsBehind: spec.versionsBehind,
    editorName: spec.editorName,
    modifiedAt: spec.modifiedAt,
    versionMessage: spec.versionMessage,
    compareUrl: spec.comparisonUrl,
    comparisonUrl: spec.comparisonUrl,
    recommendation,
    recommendedAction: recommendation,
  };
}

function recommendedAction(spec: SpecView): RecommendedAction {
  if (spec.unavailableKind || spec.state === 'not_started') {
    return 'ask_human';
  }
  if (spec.versionsBehind > 0 && !spec.acknowledged) {
    return 'review_spec';
  }
  return 'continue';
}
