import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractTokCanonicalInfo,
  extractTokCanonicalKey,
  findExistingShortlinkForTokUrl,
  normalizeShortenUrlReturn,
} from './shortlinkDedup';

test('extractTokCanonicalKey matches same tok_* across subdomains and unrelated query params', () => {
  const k1 = extractTokCanonicalKey('https://forms.vz.gay/s/tok_abc12345');
  const k2 = extractTokCanonicalKey('https://desk.vz.gay/s/tok_abc12345/');
  const k3 = extractTokCanonicalKey('https://docs.vz.gay/s/tok_abc12345?utm_source=whatsapp&ref=1');

  assert.equal(k1, 'tok:tok_abc12345');
  assert.equal(k2, k1);
  assert.equal(k3, k1);
});

test('extractTokCanonicalKey separates distinct ?pk= personal form keys while matching identical ?pk=', () => {
  const base = extractTokCanonicalInfo('https://forms.vz.gay/s/tok_survey99');
  const pkA1 = extractTokCanonicalInfo('https://forms.vz.gay/s/tok_survey99?pk=invite_alpha');
  const pkA2 = extractTokCanonicalInfo('https://desk.vz.gay/s/tok_survey99?utm=wa&pk=invite_alpha');
  const pkB = extractTokCanonicalInfo('https://forms.vz.gay/s/tok_survey99?pk=invite_beta');

  assert.equal(base?.key, 'tok:tok_survey99');
  assert.equal(pkA1?.key, 'tok:tok_survey99::pk:invite_alpha');
  assert.equal(pkA2?.key, pkA1?.key);
  assert.equal(pkB?.key, 'tok:tok_survey99::pk:invite_beta');
  assert.notEqual(pkA1?.key, base?.key);
  assert.notEqual(pkA1?.key, pkB?.key);
});

test('extractTokCanonicalKey returns null for non-tok URLs and invalid URLs', () => {
  assert.equal(extractTokCanonicalKey('https://view.vz.gay/my-article'), null);
  assert.equal(extractTokCanonicalKey('https://desk.vz.gay/doc/12345'), null);
  assert.equal(extractTokCanonicalKey('not-a-url'), null);
  assert.equal(extractTokCanonicalKey('javascript:alert(1)'), null);
});

test('findExistingShortlinkForTokUrl reuses existing shortlink per tok_* and respects explicit customSlug', () => {
  const userLinks = [
    {
      slug: 'vz-a1b2c3',
      targetUrl: 'https://forms.vz.gay/s/tok_form_2026',
      shortUrl: 'https://imy.li/s/vz-a1b2c3',
    },
    {
      slug: 'vz-pk0001',
      targetUrl: 'https://forms.vz.gay/s/tok_form_2026?pk=vip_01',
      shortUrl: 'https://imy.li/s/vz-pk0001',
    },
  ];

  // Reuses across subdomain without customSlug
  const reused = findExistingShortlinkForTokUrl(userLinks, 'https://desk.vz.gay/s/tok_form_2026');
  assert.equal(reused?.slug, 'vz-a1b2c3');

  // Reuses exact ?pk= link without colliding with base link or different ?pk=
  const reusedPk = findExistingShortlinkForTokUrl(
    userLinks,
    'https://desk.vz.gay/s/tok_form_2026?pk=vip_01'
  );
  assert.equal(reusedPk?.slug, 'vz-pk0001');

  const newPk = findExistingShortlinkForTokUrl(
    userLinks,
    'https://forms.vz.gay/s/tok_form_2026?pk=vip_02'
  );
  assert.equal(newPk, null);

  // Explicit new customSlug bypasses dedup so user can create a custom alias
  const customAllowed = findExistingShortlinkForTokUrl(
    userLinks,
    'https://forms.vz.gay/s/tok_form_2026',
    'daftar-kader-2026'
  );
  assert.equal(customAllowed, null);

  // Explicit same customSlug pointing to same tok_* reuses cleanly
  const sameCustomReused = findExistingShortlinkForTokUrl(
    userLinks,
    'https://forms.vz.gay/s/tok_form_2026',
    'vz-a1b2c3'
  );
  assert.equal(sameCustomReused?.slug, 'vz-a1b2c3');
});

test('normalizeShortenUrlReturn supports both legacy string and detailed result objects', () => {
  assert.deepEqual(normalizeShortenUrlReturn('https://imy.li/s/vz-111111'), {
    shortUrl: 'https://imy.li/s/vz-111111',
    deduplicated: false,
  });
  assert.deepEqual(
    normalizeShortenUrlReturn({
      shortUrl: 'https://imy.li/s/vz-222222',
      slug: 'vz-222222',
      deduplicated: true,
    }),
    {
      shortUrl: 'https://imy.li/s/vz-222222',
      slug: 'vz-222222',
      deduplicated: true,
    }
  );
});
