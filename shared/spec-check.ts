import type { OverallVerdict, SpecContextResponse, SpecState, SpecView } from './contract';
import { describeVerdict } from './verdict';

export type AgentVerdict = 'current' | 'stale' | 'blocked' | 'unknown';

export type RecommendedAction = 'continue' | 'review_spec' | 'ask_human' | 'acknowledge_latest';

export interface SpecCheckItem {
  pageId: string;
  title: string;
  pinnedVersion: number | null;
  currentVersion: number | null;
  versionsBehind: number;
  comparisonUrl: string | null;
  recommendedAction: RecommendedAction;
}

export interface SpecCheckResponse {
  issueKey: string;
  verdict: AgentVerdict;
  summary: string;
  specs: SpecCheckItem[];
}

export function toSpecCheck(context: SpecContextResponse): SpecCheckResponse {
  const verdict = agentVerdict(context.verdict);
  return {
    issueKey: context.issueKey,
    verdict,
    summary: agentSummary(verdict, context),
    specs: context.specs.map(toSpecCheckItem),
  };
}

export function unknownCheck(issueKey: string, summary: string): SpecCheckResponse {
  return { issueKey, verdict: 'unknown', summary, specs: [] };
}

function agentVerdict(verdict: OverallVerdict): AgentVerdict {
  switch (verdict) {
    case 'current':
      return 'current';
    case 'stale':
      return 'stale';
    case 'unavailable':
      return 'blocked';
    case 'empty':
    case 'not_started':
      return 'unknown';
    default: {
      const never: never = verdict;
      return never;
    }
  }
}

function agentSummary(verdict: AgentVerdict, context: SpecContextResponse): string {
  switch (verdict) {
    case 'current':
      return 'The linked specifications match the pinned versions. It is safe to continue.';
    case 'stale':
      return `Stop. ${describeVerdict(context)} A human must review the specification before any work continues.`;
    case 'blocked':
      return 'Stop. A linked specification could not be read. Ask a human before continuing.';
    case 'unknown':
      return context.verdict === 'not_started'
        ? 'This work has not started, so SpecPin has not pinned a specification version yet.'
        : 'No Confluence specification is linked to this work item. Ask a human which specification to use.';
    default: {
      const never: never = verdict;
      return never;
    }
  }
}

function toSpecCheckItem(spec: SpecView): SpecCheckItem {
  return {
    pageId: spec.pageId,
    title: spec.title,
    pinnedVersion: spec.pinnedVersion,
    currentVersion: spec.currentVersion,
    versionsBehind: spec.versionsBehind,
    comparisonUrl: spec.comparisonUrl,
    recommendedAction: recommendedAction(spec.state),
  };
}

function recommendedAction(state: SpecState): RecommendedAction {
  switch (state) {
    case 'current':
      return 'continue';
    case 'stale':
      return 'review_spec';
    case 'unavailable':
    case 'not_started':
      return 'ask_human';
    default: {
      const never: never = state;
      return never;
    }
  }
}
