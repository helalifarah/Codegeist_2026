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
    pullRequestCount: number;
}

export interface ProjectDriftSummaryUnpinnedItem {
    issueKey: string;
    summary: string;
    statusName: string;
    assigneeName: string | null;
}

export interface ProjectDriftSummaryResponse {
    status: 'ok' | 'error';
    projectKey: string;
    summary: string;
    truncated?: boolean;
    inProgressCount: number;
    behindCount: number;
    awaitingReviewCount: number;
    acknowledgedCount: number;
    noBaselineCount: number;
    atRiskPrCount: number;
    affectedTeams?: string[];
    unreviewedItems: ProjectDriftSummaryItem[];
    acknowledgedItems: ProjectDriftSummaryItem[];
    unpinnedItems?: ProjectDriftSummaryUnpinnedItem[];
}

export async function getProjectDriftSummary(payload: unknown): Promise<ProjectDriftSummaryResponse> {
    const { projectKey, siteUrl, accountId, cloudId } = readPayload(payload);
    if (!projectKey) {
        return errorSummary('', 'Provide a valid Jira project key, such as SP.');
    }

    try {
        const drift = await loadProjectDrift(projectKey, siteUrl, accountId, cloudId);
        const summary = formatSummary(drift);

        console.info(
            'SpecPin project-drift-summary items:',
            summary.unreviewedItems.map((item) => ({
                issueKey: item.issueKey,
                pullRequestCount: item.pullRequestCount,
                acknowledged: item.acknowledged,
            })),
        );
        return summary;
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
        pullRequestCount: row.pullRequests?.length ?? 0,
    });

    const unreviewedItems = drift.rows.filter((row) => !row.acknowledged).map(toItem);
    const acknowledgedItems = drift.rows.filter((row) => row.acknowledged).map(toItem);
    const atRiskPrCount = unreviewedItems.reduce((sum, item) => sum + item.pullRequestCount, 0);
    const affectedTeams = Array.from(
        new Set(
            (drift.affectedTeams ?? [])
                .map((team) => team.teamName?.trim())
                .filter((name): name is string => Boolean(name)),
        ),
    );
    const unpinnedItems: ProjectDriftSummaryUnpinnedItem[] = drift.unpinned.slice(0, 15).map((item) => ({
        issueKey: item.issueKey,
        summary: item.summary,
        statusName: item.statusName,
        assigneeName: item.assigneeName,
    }));

    const prNote = atRiskPrCount > 0
        ? ` (${atRiskPrCount} ${atRiskPrCount === 1 ? 'PR' : 'PRs'} at risk)`
        : '';

    const summary = coverage.inProgress === 0
        ? `Project ${drift.projectKey} has no work items currently in progress.`
        : unreviewedItems.length === 0
            ? `All ${coverage.inProgress} in-progress work item(s) in ${drift.projectKey} match their linked specification or have been acknowledged.`
            : `Project ${drift.projectKey} has ${unreviewedItems.length} specification update(s) awaiting human review across ${coverage.behind} behind work item(s)${prNote} (${coverage.acknowledged} already acknowledged, ${coverage.noSpec} missing a baseline).`;

    return {
        status: 'ok',
        projectKey: drift.projectKey,
        summary,
        truncated: drift.truncated,
        inProgressCount: coverage.inProgress,
        behindCount: coverage.behind,
        awaitingReviewCount: coverage.awaitingReview,
        acknowledgedCount: coverage.acknowledged,
        noBaselineCount: coverage.noSpec,
        atRiskPrCount,
        affectedTeams,
        unreviewedItems,
        acknowledgedItems,
        unpinnedItems,
    };
}

function errorSummary(projectKey: string, summary: string): ProjectDriftSummaryResponse {
    return {
        status: 'error',
        projectKey,
        summary,
        truncated: false,
        inProgressCount: 0,
        behindCount: 0,
        awaitingReviewCount: 0,
        acknowledgedCount: 0,
        noBaselineCount: 0,
        atRiskPrCount: 0,
        affectedTeams: [],
        unreviewedItems: [],
        acknowledgedItems: [],
        unpinnedItems: [],
    };
}

function readPayload(payload: unknown): {
    projectKey: string | null;
    siteUrl: string | undefined;
    accountId: string | undefined;
    cloudId: string | undefined;
} {
    if (!payload || typeof payload !== 'object') {
        return { projectKey: null, siteUrl: undefined, accountId: undefined, cloudId: undefined };
    }
    const record = payload as {
        projectKey?: unknown;
        inputs?: { projectKey?: unknown };
        context?: {
            cloudId?: unknown;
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
    const cloudId = typeof record.context?.cloudId === 'string' && record.context.cloudId.trim().length > 0
        ? record.context.cloudId.trim()
        : undefined;

    return { projectKey, siteUrl, accountId, cloudId };
}