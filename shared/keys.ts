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
