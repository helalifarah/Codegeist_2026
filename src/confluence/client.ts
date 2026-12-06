import api, { route } from '@forge/api';
import type { PageReadResult } from '../../shared/verdict';
import type { ProductAuth } from '../auth';

function confluence(auth: ProductAuth) {
  return auth === 'app' ? api.asApp() : api.asUser();
}

interface ConfluencePageBody {
  title?: string;
  version?: {
    number?: number;
  };
}

export async function fetchPageVersion(pageId: string, auth: ProductAuth = 'user'): Promise<PageReadResult> {
  try {
    const response = await confluence(auth).requestConfluence(
      route`/wiki/api/v2/pages/${pageId}`,
      { headers: { Accept: 'application/json' } },
    );

    if (response.status === 403) {
      return { ok: false, reason: 'Confluence denied access to this page.', blocked: true };
    }
    if (response.status === 404) {
      return { ok: false, reason: 'This page is no longer available.', blocked: true };
    }
    if (!response.ok) {
      return { ok: false, reason: `Confluence returned ${response.status}.` };
    }

    const body = (await response.json()) as ConfluencePageBody;
    if (typeof body.version?.number !== 'number') {
      return { ok: false, reason: 'Confluence did not return a version number.' };
    }

    const title = body.title?.trim();
    return {
      ok: true,
      version: body.version.number,
      title: title && title.length > 0 ? title : `Page ${pageId}`,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not read this page.';
    return { ok: false, reason: message };
  }
}
