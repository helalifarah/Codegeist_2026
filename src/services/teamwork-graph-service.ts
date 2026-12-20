import api from '@forge/api';
import type {
    DevelopmentArtifact,
    GraphObjectAri,
    PageContributor,
    TeamMembership,
} from '../../shared/contract';

interface TeamworkGraphClient {
    requestTeamworkGraph?: (
        query: string,
        variables?: Record<string, unknown>,
    ) => Promise<{
        ok: boolean;
        status: number;
        json: () => Promise<unknown>;
    }>;
}

/**
 * Typed wrapper around Atlassian Teamwork Graph Consumption API (Forge Preview).
 * Every method degrades gracefully to empty results when graph scopes are ungranted
 * or no external artifacts/teams are linked.
 */
export class TeamworkGraphService {
    constructor(private readonly siteId: string) {}

    pageAri(pageId: string): GraphObjectAri {
        return this.siteId ? `ari:cloud:confluence:${this.siteId}:page/${pageId}` : pageId;
    }

    workItemAri(issueId: string): GraphObjectAri {
        return this.siteId ? `ari:cloud:jira:${this.siteId}:issue/${issueId}` : issueId;
    }

    userId(accountId: string): GraphObjectAri {
        return `ari:cloud:identity::user/${accountId}`;
    }

    async getContributorsForPage(pageAri: GraphObjectAri): Promise<PageContributor[]> {
        const data = await this.executeQuery('confluencePageContributors', { id: pageAri, first: 10 });
        if (!data) {
            return [];
        }
        const results: PageContributor[] = [];
        walkGraphNodes(data, (node) => {
            const id = typeof node.id === 'string' ? node.id : null;
            const accountId = typeof node.accountId === 'string'
                ? node.accountId
                : id?.includes(':user/')
                    ? id.split(':user/')[1]
                    : null;
            if (!accountId) {
                return;
            }
            const displayName = typeof node.displayName === 'string'
                ? node.displayName
                : typeof node.name === 'string'
                    ? node.name
                    : null;
            if (!results.some((item) => item.accountId === accountId)) {
                results.push({ accountId, displayName, role: 'contributor' });
            }
        });
        return results;
    }

    async getDevelopmentArtifacts(workItemAri: GraphObjectAri): Promise<DevelopmentArtifact[]> {
        const data = await this.executeQuery('jiraWorkItemDevelopmentArtifacts', { id: workItemAri, first: 10 });
        if (!data) {
            return [];
        }
        const results: DevelopmentArtifact[] = [];
        walkGraphNodes(data, (node) => {
            const id = typeof node.id === 'string' ? node.id : null;
            if (!id) {
                return;
            }
            const type = classifyArtifactType(id, node.__typename);
            if (!type) {
                return;
            }
            const title = typeof node.title === 'string' ? node.title : null;
            const name = typeof node.name === 'string' ? node.name : title;
            const url = typeof node.url === 'string' ? node.url : null;
            const containerId = typeof node.containerId === 'string' ? node.containerId : null;
            if (!results.some((item) => item.id === id)) {
                results.push({ id, type, title, name, containerId, url, workItemAri });
            }
        });
        return results;
    }

    async getTeamsForUser(userAri: GraphObjectAri): Promise<TeamMembership[]> {
        const memberAccountId = userAri.includes(':user/') ? userAri.split(':user/')[1] : userAri;
        const data = await this.executeQuery('atlassianUserInTeams', { id: userAri, first: 10 });
        if (!data) {
            return [];
        }
        const results: TeamMembership[] = [];
        walkGraphNodes(data, (node) => {
            const id = typeof node.id === 'string' ? node.id : null;
            if (!id || !id.includes(':team/')) {
                return;
            }
            const teamName = typeof node.displayName === 'string'
                ? node.displayName
                : typeof node.name === 'string'
                    ? node.name
                    : null;
            if (!results.some((item) => item.teamId === id)) {
                results.push({ teamId: id, teamName, memberAccountId });
            }
        });
        return results;
    }

    private async executeQuery(
        query: string,
        variables: Record<string, unknown>,
    ): Promise<Record<string, unknown> | null> {
        const userApi = api.asUser() as unknown as TeamworkGraphClient;
        if (typeof userApi.requestTeamworkGraph !== 'function') {
            return null;
        }
        try {
            const response = await userApi.requestTeamworkGraph(query, variables);
            if (!response.ok) {
                console.log(`SpecPin Teamwork Graph query ${query} returned HTTP ${response.status}`);
                return null;
            }
            return (await response.json()) as Record<string, unknown>;
        } catch (error) {
            console.log(
                `SpecPin Teamwork Graph query ${query} skipped: ${error instanceof Error ? error.message : 'unknown'}`,
            );
            return null;
        }
    }
}

function classifyArtifactType(
    id: string,
    typename: unknown,
): DevelopmentArtifact['type'] | null {
    const hint = `${id} ${typeof typename === 'string' ? typename : ''}`.toLowerCase();
    if (hint.includes('pull-request') || hint.includes('pullrequest')) {
        return 'pull-request';
    }
    if (hint.includes('branch')) {
        return 'branch';
    }
    if (hint.includes('commit')) {
        return 'commit';
    }
    if (hint.includes('deployment')) {
        return 'deployment';
    }
    if (hint.includes('build')) {
        return 'build';
    }
    if (hint.includes('repository')) {
        return 'repository';
    }
    return null;
}

function walkGraphNodes(root: unknown, visitor: (node: Record<string, unknown>) => void): void {
    if (!root || typeof root !== 'object') {
        return;
    }
    if (Array.isArray(root)) {
        root.forEach((item) => walkGraphNodes(item, visitor));
        return;
    }
    const record = root as Record<string, unknown>;
    visitor(record);
    Object.values(record).forEach((value) => walkGraphNodes(value, visitor));
}
