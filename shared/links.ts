export interface RemoteLinkInput {
  globalId?: string;
  applicationType?: string;
  url?: string;
  title?: string;
}

export interface LinkedConfluencePage {
  pageId: string;
  title: string;
  url: string;
  origin: string;
}

const PAGE_PATH = /\/pages\/(\d+)(?:\/|$|\?|#)/;
const PAGE_QUERY = /[?&]pageId=(\d+)(?:&|$)/;
const GLOBAL_PAGE_ID = /(?:^|[?&])pageId=(\d+)(?:&|$)/;

export function isConfluenceLink(link: RemoteLinkInput): boolean {
  if (link.applicationType === 'com.atlassian.confluence') {
    return true;
  }
  return (link.url ?? '').includes('/wiki/');
}

export function confluencePageId(link: Pick<RemoteLinkInput, 'url' | 'globalId'>): string | null {
  const url = link.url ?? '';
  const fromPath = PAGE_PATH.exec(url);
  if (fromPath?.[1]) {
    return fromPath[1];
  }
  const fromQuery = PAGE_QUERY.exec(url);
  if (fromQuery?.[1]) {
    return fromQuery[1];
  }
  const fromGlobal = GLOBAL_PAGE_ID.exec(link.globalId ?? '');
  return fromGlobal?.[1] ?? null;
}

export function buildCompareUrl(
  origin: string,
  pageId: string,
  pinnedVersion: number,
  currentVersion: number,
): string {
  const url = new URL('/wiki/pages/diffpagesbyversion.action', origin);
  url.searchParams.append('pageId', pageId);
  url.searchParams.append('selectedPageVersions', String(pinnedVersion));
  url.searchParams.append('selectedPageVersions', String(currentVersion));
  return url.toString();
}

export function extractConfluencePages(links: readonly RemoteLinkInput[]): LinkedConfluencePage[] {
  const pages: LinkedConfluencePage[] = [];
  const seen = new Set<string>();

  for (const link of links) {
    if (!isConfluenceLink(link) || !link.url) {
      continue;
    }
    const pageId = confluencePageId(link);
    if (!pageId || seen.has(pageId)) {
      continue;
    }
    let origin: string;
    try {
      origin = new URL(link.url).origin;
    } catch {
      continue;
    }
    seen.add(pageId);
    const title = link.title?.trim();
    pages.push({
      pageId,
      title: title && title.length > 0 ? title : `Page ${pageId}`,
      url: link.url,
      origin,
    });
  }

  return pages;
}
