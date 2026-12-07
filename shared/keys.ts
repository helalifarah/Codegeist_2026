export function pinKey(issueId: string, pageId: string): string {
  return `pin:${issueId}:${pageId}`;
}

export function pinIssuePrefix(issueId: string): string {
  return `pin:${issueId}:`;
}

export function pageIndexPrefix(pageId: string): string {
  return `page:${pageId}:`;
}

export function pageIndexKey(pageId: string, issueId: string): string {
  return `${pageIndexPrefix(pageId)}${issueId}`;
}

export function pagePinDirectoryKey(pageId: string): string {
  return `page-directory:${pageId}`;
}

export function pagePinsKey(pageId: string): string {
  return `page-pins:${pageId}`;
}

export function acknowledgementKey(issueId: string, pageId: string, accountId: string): string {
  return `ack:${issueId}:${pageId}:${encodeKeySegment(accountId)}`;
}

export function nudgeKey(pageId: string, issueId: string, version: number, accountId: string): string {
  return `nudge:${pageId}:${issueId}:${version}:${encodeKeySegment(accountId)}`;
}

function encodeKeySegment(value: string): string {
  return encodeURIComponent(value)
    .replace(/[!'()*~]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%/g, '#');
}
