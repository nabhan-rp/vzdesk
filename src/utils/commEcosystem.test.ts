import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import type { ContactEntry, DeskDocument, TeamGroup } from '../types/desk';
import {
  buildAllGroupsZipArchive,
  buildChatChannelShareUrl,
  buildSingleGroupVzPackage,
  filterChatDocForCaller,
  findChannelByShareToken,
  mergeChannelScopedChatUpdate,
  normalizeChannelShares,
  parseBulkGroupEmails,
  resolveChatAccessForCaller,
  resolveUnlistedRole,
  summarizeContactBook,
  summarizeGroupDirectory,
} from './commChannelAccess';
import { createDefaultPayloadForType, createSeedDocuments } from '../data/seedDocuments';
import { exportContactsToVcf, parseVcfContacts } from './quantEngine';
import {
  protectCommDocumentForStorage,
  unprotectCommDocumentFromStorage,
} from './securityPolicy';
import {
  prepareDocumentForTieredStorage,
  rehydrateDocumentFromTieredStorage,
} from './storageTiering';
import { parseVzEcosystemFile } from './vzFileEcosystem';
import { createDefaultSharePolicy } from './hybridRouter';

function makeBaseDoc(type: DeskDocument['type'], overrides: Partial<DeskDocument> = {}): DeskDocument {
  const now = '2026-11-29T10:00:00.000Z';
  return {
    id: `${type}-test-01`,
    type,
    title: `Test ${type}`,
    folder: 'Workspace',
    starred: false,
    version: 1,
    ownerSub: 'auth0|owner-1',
    ownerName: 'Owner VZ',
    ownerEmail: 'owner@vz.gay',
    createdAt: now,
    updatedAt: now,
    sharing: createDefaultSharePolicy('tok_room_secret_001'),
    ...overrides,
  };
}

test('vCard 3.0/4.0 round-trip preserves full contact fields and blocks javascript: URLs', () => {
  const entries: ContactEntry[] = [
    {
      id: 'c-1',
      name: 'Nadia Putri',
      nickname: 'Nad',
      ssoEmail: 'nadia@vz.gay',
      imyMail: 'nadia@imy.li',
      personalEmail: 'nadia.personal@example.com',
      phone: '+62 812-9999-8888',
      workPhone: '+62 21-555-0199',
      role: 'Principal Product Architect',
      org: 'Galbay Ecosystem',
      department: 'Core Platform',
      groupTag: 'product',
      birthday: '1998-04-17',
      gender: 'female',
      addressStreet: 'Jl. Merdeka Selatan No. 42',
      addressCity: 'Jakarta Pusat',
      addressRegion: 'DKI Jakarta',
      addressPostalCode: '10110',
      addressCountry: 'Indonesia',
      website: 'https://nadia.vz.gay',
      notes: 'Lead Reviewer\nAvailable Mon-Fri',
    },
    {
      id: 'c-2',
      name: 'Untrusted Link Contact',
      ssoEmail: 'xss@vz.gay',
      role: 'Tester',
      org: 'QA',
      groupTag: 'qa',
      website: 'javascript:alert(1)',
    },
  ];

  const vcf = exportContactsToVcf(entries);
  assert.ok(vcf.includes('BEGIN:VCARD'));
  assert.ok(vcf.includes('+62 812-9999-8888'));
  assert.ok(vcf.includes('BDAY:1998-04-17'));
  assert.ok(vcf.includes('URL:https://nadia.vz.gay'));
  assert.ok(!vcf.includes('javascript:alert(1)'));

  const parsed = parseVcfContacts(vcf);
  assert.equal(parsed.length, 2);
  const first = parsed[0];
  assert.equal(first.name, 'Nadia Putri');
  assert.equal(first.nickname, 'Nad');
  assert.equal(first.ssoEmail, 'nadia@vz.gay');
  assert.equal(first.imyMail, 'nadia@imy.li');
  assert.equal(first.personalEmail, 'nadia.personal@example.com');
  assert.equal(first.phone, '+62 812-9999-8888');
  assert.equal(first.workPhone, '+62 21-555-0199');
  assert.equal(first.org, 'Galbay Ecosystem');
  assert.equal(first.department, 'Core Platform');
  assert.equal(first.groupTag, 'product');
  assert.equal(first.birthday, '1998-04-17');
  assert.equal(first.gender, 'female');
  assert.equal(first.addressStreet, 'Jl. Merdeka Selatan No. 42');
  assert.equal(first.addressCity, 'Jakarta Pusat');
  assert.equal(first.addressRegion, 'DKI Jakarta');
  assert.equal(first.addressPostalCode, '10110');
  assert.equal(first.addressCountry, 'Indonesia');
  assert.equal(first.website, 'https://nadia.vz.gay');
  assert.equal(first.notes, 'Lead Reviewer\nAvailable Mon-Fri');

  // Unsafe URL must be stripped during export & parse
  assert.equal(parsed[1].website, undefined);
});

test('Full vCard PII fields are AES-256-GCM encrypted at rest before tiered storage', async () => {
  const secret = 'test-comm-aes-secret-key-2026-vzdesk';
  const contactDoc = makeBaseDoc('contacts', {
    contactsData: {
      viewMode: 'full_vcard',
      contacts: [
        {
          id: 'pii-1',
          name: 'Rahasia Kontak',
          ssoEmail: 'rahasia@vz.gay',
          phone: '+62-811-7777-6666',
          birthday: '1995-11-23',
          gender: 'male',
          addressStreet: 'Jl. Kriptografi Rahasia 99',
          role: 'Security Lead',
          org: 'VZ Security',
          groupTag: 'security',
          notes: 'Secret executive note',
        },
      ],
    },
  });

  const protectedDoc = await protectCommDocumentForStorage(contactDoc, secret);
  const rawProtectedJson = JSON.stringify(protectedDoc);
  assert.equal(protectedDoc.commEncrypted, true);
  assert.ok(!rawProtectedJson.includes('+62-811-7777-6666'));
  assert.ok(!rawProtectedJson.includes('1995-11-23'));
  assert.ok(!rawProtectedJson.includes('Jl. Kriptografi Rahasia 99'));
  assert.ok(!rawProtectedJson.includes('Secret executive note'));

  const decrypted = await unprotectCommDocumentFromStorage(protectedDoc, secret);
  assert.equal(decrypted.contactsData?.viewMode, 'full_vcard');
  assert.equal(decrypted.contactsData?.contacts[0].phone, '+62-811-7777-6666');
  assert.equal(decrypted.contactsData?.contacts[0].birthday, '1995-11-23');
  assert.equal(decrypted.contactsData?.contacts[0].addressStreet, 'Jl. Kriptografi Rahasia 99');

  // Verify tiered storage wrapper preserves full encryption & lossless rehydration
  const plan = await prepareDocumentForTieredStorage(contactDoc, {
    commSecret: secret,
    hasR2: false,
  });
  assert.ok(!plan.d1PayloadJson.includes('+62-811-7777-6666'));
  assert.ok(!plan.d1PayloadJson.includes('Jl. Kriptografi Rahasia 99'));

  const rehydrated = await rehydrateDocumentFromTieredStorage(plan.d1PayloadJson, {
    commSecret: secret,
    loadChunks: async () => plan.chunks,
    loadR2Object: async () => plan.r2Bytes,
  });
  assert.equal(rehydrated.contactsData?.viewMode, 'full_vcard');
  assert.equal(rehydrated.contactsData?.contacts[0].phone, '+62-811-7777-6666');
  assert.equal(rehydrated.contactsData?.contacts[0].notes, 'Secret executive note');
});

test('VZ Chat per-channel sharing strictly hides other channels and blocks unauthorized mutations', () => {
  const chatDoc = makeBaseDoc('chat', {
    title: 'Ruang Proyek Internal',
    sharing: {
      ...createDefaultSharePolicy('tok_room_main_12345'),
      visibility: 'restricted',
      channelShares: normalizeChannelShares({
        'ch-pub': {
          channelId: 'ch-pub',
          shareToken: 'ch_pub_tok_987654',
          linkEnabled: true,
          linkRole: 'post',
          allowedEmails: [
            {
              email: 'guest-poster@vz.gay',
              role: 'post',
              addedAt: '2026-11-29T10:00:00.000Z',
              canShareChannel: true,
            },
            {
              email: 'guest-reader@vz.gay',
              role: 'read',
              addedAt: '2026-11-29T10:00:00.000Z',
              canShareChannel: false,
            },
          ],
        },
        'ch-secret': {
          channelId: 'ch-secret',
          shareToken: 'ch_secret_tok_999999',
          linkEnabled: false,
          linkRole: 'read',
          allowedEmails: [],
        },
      }),
    },
    chatData: {
      channels: [
        {
          id: 'ch-pub',
          name: 'koordinasi-publik',
          topic: 'Kanal bersama',
          messages: [
            {
              id: 'm1',
              senderName: 'Owner',
              senderEmail: 'owner@vz.gay',
              text: 'Halo tim!',
              sentAt: '2026-11-29T10:00:00.000Z',
            },
          ],
        },
        {
          id: 'ch-secret',
          name: 'rahasia-direksi',
          topic: 'Khusus owner',
          messages: [
            {
              id: 'm2',
              senderName: 'Owner',
              senderEmail: 'owner@vz.gay',
              text: 'Rencana anggaran rahasia Rp 5M',
              sentAt: '2026-11-29T10:01:00.000Z',
            },
          ],
        },
      ],
    },
  });

  // 1. Channel-only SSO collaborator (post + delegated canShareChannel)
  const posterAccess = resolveChatAccessForCaller(chatDoc, {
    isOwner: false,
    callerEmail: 'guest-poster@vz.gay',
  });
  assert.equal(posterAccess.hasRoomAccess, true);
  assert.equal(posterAccess.isFullRoomAccess, false);
  assert.equal(posterAccess.canShareChannels, true);
  assert.deepEqual(posterAccess.allowedChannelIds, ['ch-pub']);

  const filteredForPoster = filterChatDocForCaller(chatDoc, posterAccess);
  assert.equal(filteredForPoster.chatData?.channels.length, 1);
  assert.equal(filteredForPoster.chatData?.channels[0].id, 'ch-pub');
  assert.ok(!JSON.stringify(filteredForPoster).includes('Rencana anggaran rahasia'));
  assert.ok(!filteredForPoster.sharing.channelShares?.['ch-secret']);

  // 2. Malicious update trying to delete/overwrite hidden #rahasia-direksi must be rejected by merge
  const mergedAfterPoster = mergeChannelScopedChatUpdate(
    chatDoc.chatData,
    {
      channels: [
        {
          id: 'ch-pub',
          name: 'koordinasi-publik',
          topic: 'Kanal bersama',
          messages: [
            ...chatDoc.chatData!.channels[0].messages,
            {
              id: 'm3',
              senderName: 'Guest',
              senderEmail: 'guest-poster@vz.gay',
              text: 'Pesan sah di kanal publik',
              sentAt: '2026-11-29T10:05:00.000Z',
            },
          ],
        },
        {
          id: 'ch-secret',
          name: 'rahasia-direksi',
          topic: 'HACKED',
          messages: [],
        },
      ],
    },
    posterAccess
  );
  assert.equal(mergedAfterPoster.channels.length, 2);
  assert.equal(mergedAfterPoster.channels[0].messages.length, 2);
  assert.equal(mergedAfterPoster.channels[1].messages.length, 1);
  assert.equal(mergedAfterPoster.channels[1].messages[0].text, 'Rencana anggaran rahasia Rp 5M');

  // 3. Read-only channel collaborator cannot inject messages
  const readerAccess = resolveChatAccessForCaller(chatDoc, {
    isOwner: false,
    callerEmail: 'guest-reader@vz.gay',
  });
  assert.equal(readerAccess.channelRoles['ch-pub'], 'read');
  const mergedAfterReader = mergeChannelScopedChatUpdate(
    chatDoc.chatData,
    {
      channels: [
        {
          id: 'ch-pub',
          name: 'koordinasi-publik',
          topic: 'Kanal bersama',
          messages: [
            {
              id: 'm-forged',
              senderName: 'Forged',
              senderEmail: 'guest-reader@vz.gay',
              text: 'Tidak boleh masuk',
              sentAt: '2026-11-29T10:06:00.000Z',
            },
          ],
        },
      ],
    },
    readerAccess
  );
  assert.equal(mergedAfterReader.channels[0].messages.length, 1);
  assert.equal(mergedAfterReader.channels[0].messages[0].id, 'm1');

  // 4. Direct channel share token lookup
  const tokenMatch = findChannelByShareToken(chatDoc, 'ch_pub_tok_987654');
  assert.ok(tokenMatch);
  assert.equal(tokenMatch.channelId, 'ch-pub');
  assert.equal(findChannelByShareToken(chatDoc, 'ch_secret_tok_999999'), null); // linkEnabled is false
  assert.equal(
    buildChatChannelShareUrl('ch_pub_tok_987654'),
    'https://chat.vz.gay/s/ch_pub_tok_987654'
  );
});

test('resolveUnlistedRole handles explicit 3-role values and legacy unlistedCanEdit boolean', () => {
  const base = createDefaultSharePolicy('tok_12345678');
  assert.equal(resolveUnlistedRole({ ...base, unlistedCanEdit: false }), 'viewer');
  assert.equal(resolveUnlistedRole({ ...base, unlistedCanEdit: true }), 'editor');
  assert.equal(resolveUnlistedRole({ ...base, unlistedRole: 'commenter', unlistedCanEdit: false }), 'commenter');
  assert.equal(resolveUnlistedRole({ ...base, unlistedRole: 'editor', unlistedCanEdit: true }), 'editor');
  assert.equal(resolveUnlistedRole({ ...base, unlistedRole: 'viewer', unlistedCanEdit: true }), 'viewer');
});

test('VZ Groups bulk email parser and single-group .vzgroup + all-groups .zip packaging', async () => {
  const parsed = parseBulkGroupEmails(
    [
      'Raka Pratama <raka@vz.gay>',
      'siti@vz.gay, Siti Aminah, Engineering Manager',
      'budi@vz.gay; budi@vz.gay; invalid-email-token',
    ].join('\n')
  );
  assert.equal(parsed.valid.length, 3);
  assert.equal(parsed.valid[0].email, 'raka@vz.gay');
  assert.equal(parsed.valid[0].name, 'Raka Pratama');
  assert.equal(parsed.valid[1].customTitle, 'Engineering Manager');
  assert.equal(parsed.invalid.length, 1);

  const groups: TeamGroup[] = [
    {
      id: 'grp-1',
      name: 'Tim Redaksi',
      handle: 'redaksi',
      description: 'Editorial team',
      defaultRole: 'editor',
      department: 'Editorial',
      status: 'active',
      maxMembers: 10,
      rules: 'Review wajib sebelum terbit.',
      members: [
        { email: 'nadia@vz.gay', name: 'Nadia', role: 'editor', customTitle: 'Chief Editor' },
      ],
    },
    {
      id: 'grp-2',
      name: 'Tim Riset',
      handle: 'riset',
      description: 'Research team',
      defaultRole: 'viewer',
      department: 'R&D',
      status: 'archived',
      maxMembers: 25,
      members: [
        { email: 'raka@vz.gay', name: 'Raka', role: 'commenter', customTitle: 'Data Scientist' },
      ],
    },
  ];

  const multiGroupDoc = makeBaseDoc('groups', {
    title: 'Direktori Tim VZ',
    groupsData: { groups },
  });

  // 1. Single group download MUST only contain that 1 selected group
  const singlePkg = await buildSingleGroupVzPackage(multiGroupDoc, groups[0]);
  assert.ok(singlePkg.fileName.endsWith('.vzgroup'));
  const singleParsed = await parseVzEcosystemFile(singlePkg.bytes, singlePkg.fileName);
  assert.equal(singleParsed.kind, 'package');
  if (singleParsed.kind !== 'package') throw new Error('Expected package');
  assert.equal(singleParsed.restoredDoc.patch.groupsData?.groups.length, 1);
  assert.equal(singleParsed.restoredDoc.patch.groupsData?.groups[0].id, 'grp-1');
  assert.equal(singleParsed.restoredDoc.patch.groupsData?.groups[0].department, 'Editorial');

  // 2. All groups ZIP MUST contain 1 separate .vzgroup file per group
  const allZip = await buildAllGroupsZipArchive(multiGroupDoc, groups, 'semua-grup-saya');
  assert.ok(allZip.fileName.endsWith('.zip'));
  assert.equal(allZip.groupFileNames.length, 2);

  const zip = await JSZip.loadAsync(allZip.bytes);
  const entryNames = Object.keys(zip.files);
  assert.equal(entryNames.length, 2);
  for (let i = 0; i < entryNames.length; i++) {
    const entryName = entryNames[i];
    assert.ok(entryName.endsWith('.vzgroup'));
    const innerBytes = await zip.files[entryName].async('uint8array');
    const inner = await parseVzEcosystemFile(innerBytes, entryName);
    assert.equal(inner.kind, 'package');
    if (inner.kind !== 'package') throw new Error('Expected package');
    assert.equal(inner.restoredDoc.patch.groupsData?.groups.length, 1);
    assert.equal(inner.restoredDoc.patch.groupsData?.groups[0].id, groups[i].id);
  }
});

test('New VZ Groups directory starts empty while Tim VZ Desk seed retains starter groups and summarizeGroupDirectory computes counts accurately', () => {
  // 1. Newly created VZ Groups file must start completely empty (0 demo groups)
  const freshPayload = createDefaultPayloadForType('groups', 'Direktori Grup Baru');
  assert.ok(freshPayload.groupsData);
  assert.equal(freshPayload.groupsData.groups.length, 0);

  const emptySummary = summarizeGroupDirectory(freshPayload, 2);
  assert.equal(emptySummary.groupCount, 0);
  assert.equal(emptySummary.uniqueMemberCount, 0);
  assert.deepEqual(emptySummary.previewNames, []);
  assert.equal(emptySummary.extraGroupCount, 0);

  // 2. Seed document authored by Tim VZ Desk keeps the 2 starter demo groups
  const seeds = createSeedDocuments();
  const seedGroupsDoc = seeds.find((d) => d.id === 'groups-sso-acl');
  assert.ok(seedGroupsDoc);
  assert.equal(seedGroupsDoc.ownerName, 'Tim VZ Desk');
  assert.equal(seedGroupsDoc.groupsData?.groups.length, 2);

  // 3. summarizeGroupDirectory deduplicates unique member emails across groups & caps preview names
  const populatedSummary = summarizeGroupDirectory(
    {
      groupsData: {
        groups: [
          {
            id: 'g-1',
            name: 'Konservasi Lahan',
            handle: 'konservasi-lahan',
            description: '',
            department: 'Kehutanan',
            status: 'active',
            defaultRole: 'editor',
            members: [
              { email: 'ani@vz.gay', name: 'Ani', role: 'editor' },
              { email: 'budi@vz.gay', name: 'Budi', role: 'viewer' },
            ],
          },
          {
            id: 'g-2',
            name: 'Pecinta Kucing',
            handle: 'pecinta-kucing',
            description: '',
            department: 'Umum',
            status: 'active',
            defaultRole: 'viewer',
            members: [
              { email: 'ANI@vz.gay', name: 'Ani', role: 'viewer' }, // duplicate across groups
              { email: 'citra@vz.gay', name: 'Citra', role: 'commenter' },
            ],
          },
          {
            id: 'g-3',
            name: 'Arsip 2025',
            handle: 'arsip-2025',
            description: '',
            department: 'Umum',
            status: 'archived',
            defaultRole: 'viewer',
            members: [],
          },
        ],
      },
    },
    2
  );
  assert.equal(populatedSummary.groupCount, 3);
  assert.equal(populatedSummary.activeGroupCount, 2);
  assert.equal(populatedSummary.archivedGroupCount, 1);
  assert.equal(populatedSummary.totalMemberSlots, 4);
  assert.equal(populatedSummary.uniqueMemberCount, 3);
  assert.deepEqual(populatedSummary.previewNames, ['Konservasi Lahan', 'Pecinta Kucing']);
  assert.equal(populatedSummary.extraGroupCount, 1);
});

test('New VZ Contacts address book starts empty while Tim VZ Desk seed retains starter contacts and summarizeContactBook computes counts accurately', () => {
  // 1. Newly created VZ Contacts file must start completely empty (0 demo contacts)
  const freshPayload = createDefaultPayloadForType('contacts', 'Buku Alamat Baru');
  assert.ok(freshPayload.contactsData);
  assert.equal(freshPayload.contactsData.viewMode, 'compact_vz');
  assert.equal(freshPayload.contactsData.contacts.length, 0);

  const emptySummary = summarizeContactBook(freshPayload, 2);
  assert.equal(emptySummary.contactCount, 0);
  assert.equal(emptySummary.ssoEmailCount, 0);
  assert.equal(emptySummary.phoneCount, 0);
  assert.deepEqual(emptySummary.previewNames, []);
  assert.equal(emptySummary.extraContactCount, 0);

  // 2. Seed document authored by Tim VZ Desk keeps the 3 starter demo contacts
  const seeds = createSeedDocuments();
  const seedContactsDoc = seeds.find((d) => d.id === 'contacts-team-directory');
  assert.ok(seedContactsDoc);
  assert.equal(seedContactsDoc.ownerName, 'Tim VZ Desk');
  assert.equal(seedContactsDoc.contactsData?.contacts.length, 3);

  // 3. summarizeContactBook computes contact count, SSO emails, phone numbers, and capped preview names
  const populatedSummary = summarizeContactBook(
    {
      contactsData: {
        viewMode: 'full_vcard',
        contacts: [
          {
            id: 'c-1',
            name: 'Ayu Lestari',
            ssoEmail: 'ayu@vz.gay',
            phone: '+62 812-0001-0002',
            org: 'VZ Editorial',
            role: 'Editor',
            groupTag: 'SSO Verified',
          },
          {
            id: 'c-2',
            name: 'Dimas Saputra',
            ssoEmail: '',
            workPhone: '+62 21-555-0188',
            org: 'Partner Studio',
            role: 'Vendor',
            groupTag: 'vCard',
          },
          {
            id: 'c-3',
            name: 'Sinta Wijaya',
            ssoEmail: 'sinta@vz.gay',
            org: 'VZ Research',
            role: 'Analyst',
            groupTag: 'SSO Verified',
          },
        ],
      },
    },
    2
  );
  assert.equal(populatedSummary.contactCount, 3);
  assert.equal(populatedSummary.ssoEmailCount, 2);
  assert.equal(populatedSummary.phoneCount, 2);
  assert.deepEqual(populatedSummary.previewNames, ['Ayu Lestari', 'Dimas Saputra']);
  assert.equal(populatedSummary.extraContactCount, 1);
});


