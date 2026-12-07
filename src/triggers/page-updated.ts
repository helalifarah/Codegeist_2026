import { readPageUpdate } from '../../shared/page-update';
import { recordSeenPageVersion } from '../services/spec-context-service';

export async function onPageUpdated(event: unknown): Promise<void> {
  const update = readPageUpdate(event);
  if (!update) {
    const record = (event ?? {}) as { eventType?: string; selfGenerated?: boolean; content?: { id?: unknown; type?: string } };
    console.log(`SpecPin ignored page event ${record.eventType ?? 'unknown'} selfGenerated=${String(record.selfGenerated)} type=${record.content?.type ?? 'none'} id=${String(record.content?.id)}`);
    return;
  }
  const recorded = await recordSeenPageVersion(update.pageId, update.version);
  console.log(`SpecPin page event page ${update.pageId} v${update.version} updated ${recorded} pin(s)`);
}
