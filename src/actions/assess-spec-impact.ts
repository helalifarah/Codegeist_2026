import type { ImpactAssessment } from '../../shared/contract';
import { ImpactAssessmentService } from '../services/impact-assessment-service';
import { loadPageDrift } from '../services/page-drift-service';
import { TeamworkGraphService } from '../services/teamwork-graph-service';

const PAGE_ID = /^\d+$/;

export async function assessSpecImpact(payload: unknown): Promise<ImpactAssessment> {
    const { pageId, siteId, viewerAccountId } = readPayload(payload);
    if (!pageId) {
        return emptyAssessment('', 'Provide a valid numeric Confluence pageId.');
    }

    try {
        const drift = await loadPageDrift(pageId, viewerAccountId);
        const workItems = drift.affected.map((item) => ({
            issueId: item.issueId,
            issueKey: item.issueKey,
            summary: item.summary,
            statusName: item.statusName,
            assigneeAccountId: item.assigneeAccountId,
            assigneeName: item.assigneeName,
            pinnedVersion: item.pinnedVersion,
            currentVersion: item.currentVersion,
            acknowledged: item.acknowledged,
            acknowledgedAt: item.acknowledgedAt ?? null,
        }));

        const pinnedVersions = workItems.map((item) => item.pinnedVersion);
        const specPinnedVersion = pinnedVersions.length > 0
            ? Math.min(...pinnedVersions)
            : drift.currentVersion;

        const graph = new TeamworkGraphService(siteId);
        return await new ImpactAssessmentService(graph).assessSpecification({
            pageId,
            pageTitle: drift.pageTitle,
            pinnedVersion: specPinnedVersion,
            currentVersion: drift.currentVersion,
            changedAt: drift.modifiedAt ?? null,
            workItems,
            siteId,
        });
    } catch (error) {
        const message = error instanceof Error ? error.message : 'SpecPin could not assess specification impact.';
        return emptyAssessment(pageId, message);
    }
}

function emptyAssessment(pageId: string, recommendation: string): ImpactAssessment {
    return {
        specification: {
            pageId,
            pageTitle: 'Unknown page',
            pinnedVersion: 0,
            currentVersion: null,
            versionsBehind: 0,
            changedAt: null,
        },
        impactedWork: [],
        affectedTeams: [],
        affectedContributors: [],
        totalDevelopmentArtifacts: 0,
        totalPullRequests: 0,
        recommendation,
        graphAvailable: false,
    };
}

function readPayload(payload: unknown): {
    pageId: string | null;
    siteId: string;
    viewerAccountId: string | undefined;
} {
    if (!payload || typeof payload !== 'object') {
        return { pageId: null, siteId: '', viewerAccountId: undefined };
    }

    const record = payload as {
        pageId?: unknown;
        inputs?: { pageId?: unknown };
        context?: {
            cloudId?: unknown;
            siteUrl?: unknown;
            accountId?: unknown;
            confluence?: { contentId?: unknown };
            extension?: { content?: { id?: unknown } };
        };
    };

    const rawId = record.pageId
        ?? record.inputs?.pageId
        ?? record.context?.confluence?.contentId
        ?? record.context?.extension?.content?.id;

    const pageId = typeof rawId === 'string' && PAGE_ID.test(rawId.trim())
        ? rawId.trim()
        : typeof rawId === 'number' && Number.isInteger(rawId) && rawId > 0
            ? String(rawId)
            : null;
    const siteId = typeof record.context?.cloudId === 'string' && record.context.cloudId.length > 0
        ? record.context.cloudId
        : siteIdFromUrl(typeof record.context?.siteUrl === 'string' ? record.context.siteUrl : undefined);
    const viewerAccountId = typeof record.context?.accountId === 'string'
        ? record.context.accountId
        : undefined;

    return { pageId, siteId, viewerAccountId };
}

function siteIdFromUrl(siteUrl: string | undefined): string {
    if (!siteUrl) {
        return '';
    }
    try {
        return new URL(siteUrl).hostname.replace('.atlassian.net', '');
    } catch {
        return '';
    }
}
