import Resolver from '@forge/resolver';
import { assessSpecImpact } from './actions/assess-spec-impact';
import { checkSpecCurrent } from './actions/check-spec-current';
import { getProjectDriftSummary } from './actions/get-project-drift-summary';
import { getImpactAssessment } from './resolvers/impact-assessment';
import { bylineProperties, getPageDrift, nudgePageDrift } from './resolvers/page-drift';
import { getProjectDrift } from './resolvers/project-drift';
import { acknowledgeLatest, getSpecContext, pinBaseline } from './resolvers/spec-context';
import { onIssueUpdated } from './triggers/issue-updated';
import { onPageUpdated } from './triggers/page-updated';

const resolver = new Resolver();

resolver.define('getSpecContext', getSpecContext);
resolver.define('acknowledgeLatest', acknowledgeLatest);
resolver.define('pinBaseline', pinBaseline);
resolver.define('getPageDrift', getPageDrift);
resolver.define('nudgePageDrift', nudgePageDrift);
resolver.define('getProjectDrift', getProjectDrift);
resolver.define('getImpactAssessment', getImpactAssessment);

export const handler = resolver.getDefinitions();
export {
    assessSpecImpact,
    bylineProperties,
    checkSpecCurrent,
    getImpactAssessment,
    getProjectDriftSummary,
    onIssueUpdated,
    onPageUpdated,
};
