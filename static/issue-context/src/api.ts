import { invoke } from '@forge/bridge';
import type {
  AcknowledgePayload,
  ImpactAssessment,
  NudgeResponse,
  PageDriftResponse,
  ProjectDriftResponse,
  SpecContextResponse,
} from '@shared/contract';


function isSpecContext(value: unknown): value is SpecContextResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const record = value as Partial<SpecContextResponse>;
  return typeof record.issueKey === 'string'
    && typeof record.verdict === 'string'
    && Array.isArray(record.specs);
}

function readPayload<T>(response: unknown, guard: (value: unknown) => value is T, fallback: string): T {
  if (guard(response)) {
    return response;
  }
  if (response && typeof response === 'object' && 'body' in response && guard(response.body)) {
    return response.body;
  }
  throw new Error(fallback);
}

function readSpecContext(response: unknown): SpecContextResponse {
  return readPayload(response, isSpecContext, 'SpecPin returned an unexpected response.');
}

function isPageDrift(value: unknown): value is PageDriftResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const record = value as Partial<PageDriftResponse>;
  return typeof record.pageId === 'string'
    && typeof record.currentVersion === 'number'
    && (record.editorName === null || typeof record.editorName === 'string')
    && (record.editorAccountId === null || typeof record.editorAccountId === 'string')
    && (record.modifiedAt === null || typeof record.modifiedAt === 'string')
    && (record.versionMessage === null || typeof record.versionMessage === 'string')
    && Array.isArray(record.affected)
    && typeof record.affectedCount === 'number'
    && typeof record.awaitingReviewCount === 'number'
    && typeof record.acknowledgedCount === 'number'
    && typeof record.indexScanTruncated === 'boolean'
    && typeof record.unavailableIssues === 'number';
}

function isNudge(value: unknown): value is NudgeResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const record = value as Partial<NudgeResponse>;
  return Array.isArray(record.notified)
    && Array.isArray(record.skipped)
    && Array.isArray(record.alreadyHandled)
    && Array.isArray(record.failures);
}

export async function getSpecContext(): Promise<SpecContextResponse> {
  return readSpecContext(await invoke<SpecContextResponse>('getSpecContext'));
}

export async function acknowledgeLatest(payload: AcknowledgePayload): Promise<SpecContextResponse> {
  return readSpecContext(await invoke<SpecContextResponse>('acknowledgeLatest', payload));
}

export async function getPageDrift(): Promise<PageDriftResponse> {
  return readPayload(
    await invoke<PageDriftResponse>('getPageDrift'),
    isPageDrift,
    'SpecPin returned an unexpected drift response.',
  );
}

function isImpactAssessment(value: unknown): value is ImpactAssessment {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const record = value as Partial<ImpactAssessment>;
  return typeof record.graphAvailable === 'boolean'
      && typeof record.recommendation === 'string'
      && Array.isArray(record.impactedWork)
      && Array.isArray(record.affectedTeams)
      && Array.isArray(record.affectedContributors);
}

export async function getImpactAssessment(): Promise<ImpactAssessment | null> {
  try {
    return readPayload(
        await invoke<ImpactAssessment>('getImpactAssessment'),
        isImpactAssessment,
        'SpecPin returned an unexpected impact assessment.',
    );
  } catch {
    return null;
  }
}

function isProjectDrift(value: unknown): value is ProjectDriftResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const record = value as Partial<ProjectDriftResponse>;
  const coverage = record.coverage;
  return typeof record.projectKey === 'string'
    && Array.isArray(record.rows)
    && Array.isArray(record.unpinned)
    && Array.isArray(record.pages)
    && typeof record.scannedIssues === 'number'
    && typeof record.verificationUnavailablePages === 'number'
    && !!coverage
    && typeof coverage.inProgress === 'number'
    && typeof coverage.synced === 'number'
    && typeof coverage.behind === 'number'
    && typeof coverage.acknowledged === 'number'
    && typeof coverage.awaitingReview === 'number'
    && typeof coverage.noSpec === 'number'
    && typeof coverage.blocked === 'number';
}

export async function getProjectDrift(): Promise<ProjectDriftResponse> {
  return readPayload(
    await invoke<ProjectDriftResponse>('getProjectDrift'),
    isProjectDrift,
    'SpecPin returned an unexpected project response.',
  );
}

export async function nudgePageDrift(): Promise<NudgeResponse> {
  return readPayload(
    await invoke<NudgeResponse>('nudgePageDrift'),
    isNudge,
    'SpecPin returned an unexpected nudge response.',
  );
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.length > 0) {
      return message;
    }
  }
  return 'SpecPin could not load specification status.';
}
export async function pinBaseline(payload: AcknowledgePayload): Promise<SpecContextResponse> {
  return readSpecContext(await invoke<SpecContextResponse>('pinBaseline', payload));
}
