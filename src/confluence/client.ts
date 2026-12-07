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
    authorId?: string;
    createdAt?: string;
    message?: string;
  };
}

interface ConfluenceUserBody {
  results?: Array<{ accountId?: string; displayName?: string }>;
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
      editorAccountId: body.version.authorId ?? null,
      editorName: null,
      modifiedAt: body.version.createdAt ?? null,
      versionMessage: body.version.message?.trim() || null,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not read this page.';
    return { ok: false, reason: message };
  }
}

export async function fetchPageDetails(pageId: string, auth: ProductAuth = 'user'): Promise<PageReadResult> {
  const page = await fetchPageVersion(pageId, auth);
  if (!page.ok || !page.editorAccountId) {
    return page;
  }

  try {
    const response = await confluence(auth).requestConfluence(
      route`/wiki/api/v2/users-bulk`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ accountIds: [page.editorAccountId] }),
      },
    );
    if (!response.ok) {
      console.warn(`SpecPin could not resolve Confluence editor profile (${response.status}).`);
      return page;
    }

    const body = (await response.json()) as ConfluenceUserBody;
    const user = body.results?.find((result) => result.accountId === page.editorAccountId);
    return {
      ...page,
      editorName: user?.displayName?.trim() || null,
    };
  } catch (error) {
    console.warn(
      `SpecPin could not resolve Confluence editor profile: ${error instanceof Error ? error.message : 'unknown error'}`,
    );
    return page;
  }
}
