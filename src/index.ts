import Resolver from '@forge/resolver';
import { checkSpecCurrent } from './actions/check-spec-current';
import { bylineProperties, getPageDrift, nudgePageDrift } from './resolvers/page-drift';
import { getProjectDrift } from './resolvers/project-drift';
import { acknowledgeLatest, getSpecContext, pinBaseline } from './resolvers/spec-context';
import { onIssueUpdated } from './triggers/issue-updated';
import { onPageUpdated } from './triggers/page-updated';
import { getProjectDriftSummary } from './actions/get-project-drift-summary';

const resolver = new Resolver();

resolver.define('getSpecContext', getSpecContext);
resolver.define('acknowledgeLatest', acknowledgeLatest);
resolver.define('getPageDrift', getPageDrift);
resolver.define('nudgePageDrift', nudgePageDrift);
resolver.define('getProjectDrift', getProjectDrift);
resolver.define('pinBaseline', pinBaseline);
export const handler = resolver.getDefinitions();
export { bylineProperties, checkSpecCurrent, getProjectDriftSummary, onIssueUpdated, onPageUpdated };
