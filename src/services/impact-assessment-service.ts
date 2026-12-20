import type {
  ImpactAssessment,
  ImpactFreshnessContext,
  ImpactedWorkItem,
  PullRequestRef,
  TeamMembership,
  PageContributor,
} from '../../shared/contract';

import { versionsBehind } from '../../shared/verdict';
import { TeamworkGraphService } from './teamwork-graph-service';

export interface AssessSpecificationInput {
  pageId: string;
  pageTitle: string;
  pinnedVersion: number;
  currentVersion: number | null;
  changedAt: string | null;
  workItems: readonly ImpactFreshnessContext[];
  siteId: string;
}

/**
 * Combines SpecPin's freshness truth (pins + acknowledgements, owned by SpecPin)
 * with Teamwork Graph relationship context (PRs, teams, contributors, dev artifacts).
 *
 * Degrades gracefully: if the graph is unavailable, returns freshness-only
 * results with graphAvailable = false. SpecPin's KVS records remain the source
 * of truth for freshness at all times.
 */
export class ImpactAssessmentService {
  constructor(private readonly graph: TeamworkGraphService) {}

  async assessSpecification(input: AssessSpecificationInput): Promise<ImpactAssessment> {
    const {
      pageId,
      pageTitle,
      pinnedVersion,
      currentVersion,
      changedAt,
      workItems,
    } = input;

    const versionsBehindCount = versionsBehind(pinnedVersion, currentVersion);

    const impacted: ImpactedWorkItem[] = workItems.map((wi) => ({
      issueId: wi.issueId,
      issueKey: wi.issueKey,
      summary: wi.summary,
      statusName: wi.statusName,
      assigneeAccountId: wi.assigneeAccountId,
      assigneeName: wi.assigneeName,
      pinnedVersion: wi.pinnedVersion,
      currentVersion: wi.currentVersion,
      versionsBehind: versionsBehind(wi.pinnedVersion, wi.currentVersion),
      acknowledged: wi.acknowledged,
      acknowledgedAt: wi.acknowledgedAt,
      developmentArtifacts: [],
      pullRequests: [],
      teams: [],
      contributors: [],
    }));

    const unacknowledged = impacted.filter((i) => i.versionsBehind > 0 && !i.acknowledged);
    let graphAvailable = false;
    const allTeams: TeamMembership[] = [];
    const allContributors: PageContributor[] = [];

    if (unacknowledged.length > 0) {
      const pageAri = this.graph.pageAri(pageId);

      // Page-level context: contributors (one traversal).
      const contributors = await this.graph.getContributorsForPage(pageAri);
      allContributors.push(...contributors);

      // Per work item: development artifacts + assignee teams (parallel).
      const perItem = await Promise.all(
          unacknowledged.map(async (wi) => {
            const workItemAri = this.graph.workItemAri(wi.issueId);
            const [artifacts, teams] = await Promise.all([
              this.graph.getDevelopmentArtifacts(workItemAri),
              wi.assigneeAccountId
                  ? this.graph.getTeamsForUser(this.graph.userId(wi.assigneeAccountId))
                  : Promise.resolve([] as TeamMembership[]),
            ]);
            const pullRequests = artifacts.filter((a) => a.type === 'pull-request') as PullRequestRef[];
            return { wi, artifacts, pullRequests, teams };
          }),
      );

      for (const { wi, artifacts, pullRequests, teams } of perItem) {
        const entry = impacted.find((i) => i.issueId === wi.issueId);
        if (entry) {
          entry.developmentArtifacts = artifacts;
          entry.pullRequests = pullRequests;
          entry.teams = teams;
          for (const team of teams) {
            if (!allTeams.some((existing) => existing.teamId === team.teamId)) {
              allTeams.push(team);
            }
          }
        }
      }

      graphAvailable = this.graph.hasGraphAccess;
    }

    const totalArtifacts = impacted.reduce((s, i) => s + i.developmentArtifacts.length, 0);
    const totalPrs = impacted.reduce((s, i) => s + i.pullRequests.length, 0);

    return {
      specification: {
        pageId,
        pageTitle,
        pinnedVersion,
        currentVersion,
        versionsBehind: versionsBehindCount,
        changedAt,
      },
      impactedWork: impacted,
      affectedTeams: allTeams,
      affectedContributors: allContributors,
      totalDevelopmentArtifacts: totalArtifacts,
      totalPullRequests: totalPrs,
      recommendation: buildRecommendation(impacted),
      graphAvailable,
    };
  }
}

function buildRecommendation(impacted: readonly ImpactedWorkItem[]): string {
  const unacknowledged = impacted.filter((i) => i.versionsBehind > 0 && !i.acknowledged);
  const withPrs = impacted.filter((i) => i.pullRequests.length > 0);
  const teamCount = new Set(impacted.flatMap((i) => i.teams.map((t) => t.teamId))).size;

  if (unacknowledged.length === 0) {
    return 'No unacknowledged specification drift detected for linked work items.';
  }
  const parts: string[] = [`${unacknowledged.length} work item(s) are behind and awaiting review.`];
  if (withPrs.length > 0) {
    parts.push(`${withPrs.length} item(s) have associated pull request(s) — developers should review the latest specification before merging.`);
  }
  if (teamCount > 0) {
    parts.push(`Work spans ${teamCount} team(s); coordinate review across them.`);
  }
  return parts.join(' ');
}
