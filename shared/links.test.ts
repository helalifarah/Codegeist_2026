import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildCompareUrl, confluencePageId, extractConfluencePages } from './links';

describe('confluence page links', () => {
  it('reads the page id from a space URL', () => {
    const pageId = confluencePageId({
      url: 'https://acme.atlassian.net/wiki/spaces/SPEC/pages/838205441/Closed-issue+CSV',
    });
    assert.equal(pageId, '838205441');
  });

  it('reads the page id from viewpage.action and the remote-link global id', () => {
    assert.equal(
      confluencePageId({ url: 'https://acme.atlassian.net/wiki/pages/viewpage.action?pageId=99' }),
      '99',
    );
    assert.equal(
      confluencePageId({ globalId: 'appId=abc&pageId=12345' }),
      '12345',
    );
  });

  it('keeps Confluence pages and drops other remote links', () => {
    const pages = extractConfluencePages([
      {
        applicationType: 'com.atlassian.confluence',
        url: 'https://acme.atlassian.net/wiki/spaces/SPEC/pages/10/Spec',
        title: 'CSV spec',
      },
      {
        applicationType: 'com.other',
        url: 'https://example.com/spec',
        title: 'External',
      },
      {
        url: 'https://acme.atlassian.net/wiki/spaces/SPEC/pages/10/Spec+again',
        title: 'Duplicate',
      },
    ]);

    assert.deepEqual(pages.map((page) => page.pageId), ['10']);
    assert.equal(pages[0]?.title, 'CSV spec');
    assert.equal(pages[0]?.origin, 'https://acme.atlassian.net');
  });

  it('builds a Confluence version comparison URL', () => {
    const url = new URL(buildCompareUrl('https://acme.atlassian.net', '10', 3, 4));
    assert.equal(url.pathname, '/wiki/pages/diffpagesbyversion.action');
    assert.deepEqual(url.searchParams.getAll('selectedPageVersions'), ['3', '4']);
    assert.equal(url.searchParams.get('pageId'), '10');
  });
});
