import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { acknowledgementKey, nudgeKey, pagePinsKey } from './keys';

const forgeKeyPattern = /^(?!\s+$)[a-zA-Z0-9:._\s\-#]+$/;

describe('Forge KVS keys', () => {
  it('preserves existing acknowledgement keys for safe account ids', () => {
    assert.equal(acknowledgementKey('123', '456', 'ada-account'), 'ack:123:456:ada-account');
  });

  it('encodes account ids into Forge-safe acknowledgement and nudge keys', () => {
    const accountId = "712020:abc/def!~*'()";
    const acknowledgement = acknowledgementKey('123', '456', accountId);
    const nudge = nudgeKey('456', '123', 4, accountId);

    assert.match(acknowledgement, forgeKeyPattern);
    assert.match(nudge, forgeKeyPattern);
    assert.ok(acknowledgement.includes('#3A'));
    assert.ok(acknowledgement.includes('#2F'));
    assert.ok(acknowledgement.includes('#21'));
  });

  it('keeps differently encoded account ids distinct', () => {
    assert.notEqual(
      acknowledgementKey('123', '456', 'account:part'),
      acknowledgementKey('123', '456', 'account#3Apart'),
    );
  });

  it('builds a page-pins key from a page id', () => {
    assert.equal(pagePinsKey('208502793'), 'page-pins:208502793');
    assert.match(pagePinsKey('208502793'), forgeKeyPattern);
  });
});
