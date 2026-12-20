import api, { route } from '@forge/api';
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

interface ConfluenceVersionsResponse {
    results?: Array<{
        number?: number;
        authorId?: string;
        by?: {
            accountId?: string;
            displayName?: string;
            publicName?: string;
        };
    }>;
}

const OPERATION_NAME_REGEX = /^[a-z0-9]{3,}_[a-zA-Z0-9]{4,}$/;
const CACHE_TTL_MS = 5 * 60 * 1000;

interface CacheEntry<T> {
    expiresAt: number;
    value: T;
}

export class TeamworkGraphService {
    constructor(private readonly siteId: string) {}
    private successfulQueries = 0;
    private readonly teamsCache = new Map<string, CacheEntry<{ teams: TeamMembership[]; ok: boolean }>>();
    private readonly contributorsCache = new Map<string, CacheEntry<PageContributor[]>>();
    private readonly artifactsCache = new Map<string, CacheEntry<DevelopmentArtifact[]>>();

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
        const cached = this.getCached(this.teamsCache, userAri);
        if (cached) {
            return cached;
        }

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
            { countTowardsAccess: true },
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

        const result = { teams: results, ok: true };
        this.setCached(this.teamsCache, userAri, result);
        return result;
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

    async getContributorsForPage(pageAri: GraphObjectAri): Promise<PageContributor[]> {
        const cached = this.getCached(this.contributorsCache, pageAri);
        if (cached) {
            return cached;
        }

        const operationName = 'specpin_pageContributors';
        const query = `
  query ${operationName}($id: ID!, $first: Int) {
    confluencePageContributors(id: $id, first: $first) {
      edges {
        node {
          __typename
          ... on AtlassianUser {
            id
            accountId
            name
          }
        }
      }
    }
  }
`;

        const payload = await this.executeQuery(
            'confluencePageContributors',
            operationName,
            query,
            { id: pageAri, first: 25 },
            { countTowardsAccess: false },
        );

        const contributors: PageContributor[] = [];
        const seen = new Set<string>();

        if (payload?.data) {
            walkGraphNodes(payload.data, (node) => {
                const accountId =
                    typeof node.accountId === 'string'
                        ? node.accountId
                        : typeof node.id === 'string' && node.id.includes(':user/')
                            ? node.id.split(':user/')[1]
                            : null;

                if (!accountId || seen.has(accountId)) {
                    return;
                }
                seen.add(accountId);

                const displayName = typeof node.name === 'string' ? node.name : undefined;
                contributors.push(
                    this.toPageContributor({
                        accountId,
                        displayName,
                        source: 'teamwork-graph',
                    }),
                );
            });
        }

        if (contributors.length > 0) {
            this.setCached(this.contributorsCache, pageAri, contributors);
            return contributors;
        }

        const pageId = this.extractConfluencePageId(pageAri);
        if (!pageId) {
            return [];
        }

        const fallback = await this.getContributorsFromConfluenceVersions(pageId);
        this.setCached(this.contributorsCache, pageAri, fallback);
        return fallback;
    }

    async getDevelopmentArtifacts(workItemAri: GraphObjectAri): Promise<DevelopmentArtifact[]> {
        const cached = this.getCached(this.artifactsCache, workItemAri);
        if (cached) {
            return cached;
        }

        const operationName = 'specpin_devArtifacts';
        const query = `
            query ${operationName}($id: ID!, $first: Int) {
              jiraWorkItemDevelopmentArtifacts(id: $id, first: $first) {
                edges {
                  node {
                    __typename
                    ... on Node {
                      id
                    }
                    ... on ExternalPullRequest {
                      title
                      url
                      state
                    }
                  }
                }
              }
            }
            `;

        const payload = await this.executeQuery(
            'jiraWorkItemDevelopmentArtifacts',
            operationName,
            query,
            { id: workItemAri, first: 20 },
            { countTowardsAccess: false },
        );
        if (!payload?.data) {
            return [];
        }

        const artifacts: DevelopmentArtifact[] = [];
        const seenIds = new Set<string>();

        walkGraphNodes(payload.data, (node) => {
            const id = typeof node.id === 'string' ? node.id : null;
            if (!id || seenIds.has(id)) {
                return;
            }
            const type = classifyArtifactType(id, node.__typename);
            if (!type) {
                return;
            }
            seenIds.add(id);

            const title = typeof node.title === 'string'
                ? node.title
                : typeof node.name === 'string'
                    ? node.name
                    : id;
            const url = typeof node.url === 'string' ? node.url : undefined;
            const state = typeof node.state === 'string' ? node.state : undefined;

            artifacts.push(
                this.toDevelopmentArtifact({
                    type,
                    id,
                    title,
                    url,
                    state,
                    workItemAri,
                }),
                );
        });
        if (artifacts.length > 0) {
            this.setCached(this.artifactsCache, workItemAri, artifacts);
        }
        return artifacts;
    }
    private extractConfluencePageId(pageAri: GraphObjectAri): string | null {
        const match = pageAri.match(/:page\/([^/?#]+)$/);
        if (match?.[1]) {
            return match[1];
        }
        return /^\d+$/.test(pageAri) ? pageAri : null;
    }

    private async getContributorsFromConfluenceVersions(
        pageId: string,
    ): Promise<PageContributor[]> {
        try {
            const response = await api.asUser().requestConfluence(
                route`/wiki/api/v2/pages/${pageId}/versions?limit=25`,
            );
            if (!response.ok) {
                console.log(
                    `SpecPin Confluence versions fallback for page ${pageId} returned HTTP ${response.status}`,
                );
                return [];
            }

            const body = (await response.json()) as ConfluenceVersionsResponse;
            const results = Array.isArray(body?.results) ? body.results : [];
            const contributors: PageContributor[] = [];
            const seen = new Set<string>();

            for (const version of results) {
                const accountId =
                    typeof version.authorId === 'string'
                        ? version.authorId
                        : typeof version.by?.accountId === 'string'
                            ? version.by.accountId
                            : null;
                if (!accountId || seen.has(accountId)) {
                    continue;
                }
                seen.add(accountId);

                const displayName =
                    typeof version.by?.displayName === 'string'
                        ? version.by.displayName
                        : typeof version.by?.publicName === 'string'
                            ? version.by.publicName
                            : undefined;

                contributors.push(
                    this.toPageContributor({
                        accountId,
                        displayName,
                        source: 'confluence-versions',
                    }),
                );
            }

            return contributors;
        } catch (error) {
            console.log(
                `SpecPin Confluence versions fallback skipped for page ${pageId}: ${error instanceof Error ? error.message : 'unknown'}`,
            );
            return [];
        }
    }

    private toPageContributor(input: {
        accountId: string;
        displayName?: string;
        source: 'teamwork-graph' | 'confluence-versions';
    }): PageContributor {
        return {
            accountId: input.accountId,
            displayName: input.displayName ?? null,
            source: input.source,
        };
    }

    private toDevelopmentArtifact(input: {
        type: DevelopmentArtifact['type'];
        id: string;
        title: string;
        url?: string;
        state?: string;
        workItemAri: GraphObjectAri;
    }): DevelopmentArtifact {
        return {
            type: input.type,
            id: input.id,
            title: input.title,
            name: input.title,
            url: input.url ?? null,
            state: input.state ?? null,
            workItemAri: input.workItemAri,
        };
    }

    private getCached<T>(cache: Map<string, CacheEntry<T>>, key: string): T | null {
        const entry = cache.get(key);
        if (!entry) {
            return null;
        }
        if (Date.now() > entry.expiresAt) {
            cache.delete(key);
            return null;
        }
        return entry.value;
    }

    private setCached<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T): void {
        cache.set(key, {
            expiresAt: Date.now() + CACHE_TTL_MS,
            value,
        });
    }

    private async executeQuery(
        label: string,
        operationName: string,
        query: string,
        variables: Record<string, unknown>,
        options: { countTowardsAccess?: boolean } = {},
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
                // Keep partial data for optional enrichment queries so a single bad edge doesn't drop valid nodes.
                if (!body?.data) {
                    return null;
                }
            }

            console.log(
                `SpecPin Teamwork Graph ${label} ok (req=${requestId}): ${JSON.stringify(body?.data ?? {}).slice(0, 300)}`,
            );
            if (options.countTowardsAccess) {
                this.successfulQueries += 1;
            }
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