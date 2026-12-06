import { readPageUpdate } from '../../shared/page-update';
import { recordSeenPageVersion } from '../services/spec-context-service';

export async function onPageUpdated(event: unknown): Promise<void> {
  const update = readPageUpdate(event);
  if (!update) {
    return;
  }
  await recordSeenPageVersion(update.pageId, update.version);
}
