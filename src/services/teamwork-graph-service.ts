import api from '@forge/api';
import type {
    DevelopmentArtifact,
    GraphObjectAri,
    PageContributor,
    TeamMembership,
} from '../../shared/contract';

interface GraphQlError {
    message?: string;
    extensions?: { request_id?: string };
}

interface TeamworkGraphResponse {
    data?: Record<string, unknown>;
    errors?: GraphQlError[];
    extensions?: { request_id?: string };
}

interface TeamworkGraphClient {
    requestTeamworkGraph?: (
        query: string,
        variables?: Record<string, unknown>,
        operationName?: string,
    ) => Promise<{
        ok: boolean;
        status: number;
        json: () => Promise<unknown>;
    }>;
}

const OPERATION_NAME_REGEX = /^[a-z0-9]{3,}_[a-zA-Z0-9]{4,}$/;

export class TeamworkGraphService {
    constructor(private readonly siteId: string) {}
    private successfulQueries = 0;

    get hasGraphAccess(): boolean {
        return this.successfulQueries > 0;
    }

    async getTeamsForUser(userAri: GraphObjectAri): Promise<TeamMembership[]> {
        const { teams } = await this.getTeamsForUserWithStatus(userAri);
        return teams;
    }

    async getTeamsForUserWithStatus(
        userAri: GraphObjectAri,
    ): Promise<{ teams: TeamMembership[]; ok: boolean }> {
        const memberAccountId = userAri.includes(':user/') ? userAri.split(':user/')[1] : userAri;
        const operationName = 'specpin_userTeams';
        const query = `
    query ${operationName}($userId: ID!, $first: Int) {
      atlassianUserInTeams(userId: $userId, first: $first) {
        edges {
          node {
            __typename
            ... on AtlassianTeam {
              id
              displayName
            }
          }
        }
      }
    }
  `;

        const payload = await this.executeQuery(
            'atlassianUserInTeams',
            operationName,
            query,
            { userId: userAri, first: 10 },
        );
        if (!payload?.data) {
            return { teams: [], ok: false };
        }

        const results: TeamMembership[] = [];
        walkGraphNodes(payload.data, (node) => {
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
        return { teams: results, ok: true };
    }
    pageAri(pageId: string): GraphObjectAri {
        return this.siteId ? `ari:cloud:confluence:${this.siteId}:page/${pageId}` : pageId;
    }

    workItemAri(issueId: string): GraphObjectAri {
        return this.siteId ? `ari:cloud:jira:${this.siteId}:issue/${issueId}` : issueId;
    }

    userId(accountId: string): GraphObjectAri {
        return `ari:cloud:identity::user/${accountId}`;
    }

    async getContributorsForPage(_pageAri: GraphObjectAri): Promise<PageContributor[]> {
        // Avoid __type introspection against requestTeamworkGraph (triggers 500s in preview).
        // Replace this with a real Teamwork Graph query once you confirm the schema/scopes.
        return [];
    }

    async getDevelopmentArtifacts(_workItemAri: GraphObjectAri): Promise<DevelopmentArtifact[]> {
        // Same as above: avoid __type introspection against requestTeamworkGraph.
        return [];
    }

    private async executeQuery(
        label: string,
        operationName: string,
        query: string,
        variables: Record<string, unknown>,
    ): Promise<TeamworkGraphResponse | null> {
        if (!OPERATION_NAME_REGEX.test(operationName) || operationName.length > 100) {
            console.log(`SpecPin Teamwork Graph invalid operationName: ${operationName}`);
            return null;
        }

        const userApi = api.asUser() as unknown as TeamworkGraphClient;
        if (typeof userApi.requestTeamworkGraph !== 'function') {
            return null;
        }

        try {
            const response = await userApi.requestTeamworkGraph(query, variables, operationName);
            if (!response.ok) {
                console.log(`SpecPin Teamwork Graph query ${label} returned HTTP ${response.status}`);
                return null;
            }

            const body = (await response.json()) as TeamworkGraphResponse;
            const requestId = body?.extensions?.request_id ?? 'unknown';

            if (Array.isArray(body?.errors) && body.errors.length > 0) {
                console.log(
                    `SpecPin Teamwork Graph ${label} GraphQL errors (req=${requestId}): ${JSON.stringify(body.errors).slice(0, 300)}`,
                );
                return null;
            }

            console.log(
                `SpecPin Teamwork Graph ${label} ok (req=${requestId}): ${JSON.stringify(body?.data ?? {}).slice(0, 300)}`,
            );
            this.successfulQueries += 1;
            return body;
        } catch (error) {
            console.log(
                `SpecPin Teamwork Graph query ${label} skipped: ${error instanceof Error ? error.message : 'unknown'}`,
            );
            return null;
        }
    }
}

export function classifyArtifactType(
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