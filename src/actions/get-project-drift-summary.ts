import type { ProjectDriftResponse } from '../../shared/contract';
import { loadProjectDrift } from '../services/project-drift-service';

const PROJECT_KEY = /^[A-Za-z][A-Za-z0-9_]{0,19}$/;

export interface ProjectDriftSummaryItem {
    issueKey: string;
    summary: string;
    assigneeName: string | null;
    pageTitle: string;
    pinnedVersion: number;
    currentVersion: number;
    versionsBehind: number;
    acknowledged: boolean;
    compareUrl: string | null;
}

export interface ProjectDriftSummaryResponse {
    status: 'ok' | 'error';
    projectKey: string;
    summary: string;
    inProgressCount: number;
    behindCount: number;
    awaitingReviewCount: number;
    acknowledgedCount: number;
    noBaselineCount: number;
    unreviewedItems: ProjectDriftSummaryItem[];
    acknowledgedItems: ProjectDriftSummaryItem[];
}

export async function getProjectDriftSummary(payload: unknown): Promise<ProjectDriftSummaryResponse> {
    const { projectKey, siteUrl, accountId } = readPayload(payload);
    if (!projectKey) {
        return errorSummary('', 'Provide a valid Jira project key, such as SP.');
    }

    try {
        const drift = await loadProjectDrift(projectKey, siteUrl, accountId);
        return formatSummary(drift);
    } catch (error) {
        const message = error instanceof Error ? error.message : 'SpecPin could not check this project.';
        return errorSummary(projectKey, message);
    }
}

function formatSummary(drift: ProjectDriftResponse): ProjectDriftSummaryResponse {
    const { coverage } = drift;
    const toItem = (row: ProjectDriftResponse['rows'][number]): ProjectDriftSummaryItem => ({
        issueKey: row.issueKey,
        summary: row.summary,
        assigneeName: row.assigneeName,
        pageTitle: row.pageTitle,
        pinnedVersion: row.pinnedVersion,
        currentVersion: row.currentVersion,
        versionsBehind: row.versionsBehind,
        acknowledged: row.acknowledged,
        compareUrl: row.comparisonUrl,
    });

    const unreviewedItems = drift.rows.filter((row) => !row.acknowledged).map(toItem);
    const acknowledgedItems = drift.rows.filter((row) => row.acknowledged).map(toItem);

    const summary = coverage.inProgress === 0
        ? `Project ${drift.projectKey} has no work items currently in progress.`
        : unreviewedItems.length === 0
            ? `All ${coverage.inProgress} in-progress work item(s) in ${drift.projectKey} match their linked specification or have been acknowledged.`
            : `Project ${drift.projectKey} has ${unreviewedItems.length} specification update(s) awaiting human review across ${coverage.behind} behind work item(s) (${coverage.acknowledged} already acknowledged, ${coverage.noSpec} missing a baseline).`;

    return {
        status: 'ok',
        projectKey: drift.projectKey,
        summary,
        inProgressCount: coverage.inProgress,
        behindCount: coverage.behind,
        awaitingReviewCount: coverage.awaitingReview,
        acknowledgedCount: coverage.acknowledged,
        noBaselineCount: coverage.noSpec,
        unreviewedItems,
        acknowledgedItems,
    };
}

function errorSummary(projectKey: string, summary: string): ProjectDriftSummaryResponse {
    return {
        status: 'error',
        projectKey,
        summary,
        inProgressCount: 0,
        behindCount: 0,
        awaitingReviewCount: 0,
        acknowledgedCount: 0,
        noBaselineCount: 0,
        unreviewedItems: [],
        acknowledgedItems: [],
    };
}

function readPayload(payload: unknown): {
    projectKey: string | null;
    siteUrl: string | undefined;
    accountId: string | undefined;
} {
    if (!payload || typeof payload !== 'object') {
        return { projectKey: null, siteUrl: undefined, accountId: undefined };
    }
    const record = payload as {
        projectKey?: unknown;
        inputs?: { projectKey?: unknown };
        context?: {
            siteUrl?: unknown;
            accountId?: unknown;
            jira?: { projectKey?: unknown };
            extension?: { project?: { key?: unknown } };
        };
    };
    const rawKey = record.projectKey
        ?? record.inputs?.projectKey
        ?? record.context?.jira?.projectKey
        ?? record.context?.extension?.project?.key;

    const projectKey = typeof rawKey === 'string' && PROJECT_KEY.test(rawKey.trim().toUpperCase())
        ? rawKey.trim().toUpperCase()
        : null;

    const siteUrl = typeof record.context?.siteUrl === 'string' ? record.context.siteUrl : undefined;
    const accountId = typeof record.context?.accountId === 'string' ? record.context.accountId : undefined;

    return { projectKey, siteUrl, accountId };
}
