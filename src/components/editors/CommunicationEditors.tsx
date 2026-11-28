import { useState } from 'react';
import { Download, Hash, LayoutTemplate, Plus, Send, Trash2, Upload, UserPlus } from 'lucide-react';
import type {
  AuthUser,
  ChatChannel,
  ChatData,
  ContactEntry,
  ContactsData,
  DeskDocument,
  GroupsData,
  Language,
  ShareRole,
  TeamGroup,
} from '../../types/desk';
import { downloadTextFile, slugifyFilename } from '../../utils/download';
import { markdownToOdtXml, sanitizeCsvCell, sheetToOdsXml } from '../../utils/exportFormats';
import { isValidEmailFormat, normalizeSsoEmail } from '../../utils/hybridRouter';
import { exportContactsToVcf, parseVcfContacts } from '../../utils/quantEngine';
import { PrintExportButtons } from '../PrintExportButtons';
import { TemplatesModal } from '../TemplatesModal';
import type { PrintExportOptions } from '../../utils/pdfPrintEngine';

// ============================================================================
// 1. VZ CHAT (chat.vz.gay) — Real-Time Team Channels
// ============================================================================
export function ChatEditor({
  doc,
  lang,
  user,
  onChangeChat,
  onOpenPrintPreview,
}: {
  doc: DeskDocument;
  lang: Language;
  user: AuthUser;
  onChangeChat: (data: ChatData) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}) {
  const data: ChatData = doc.chatData ?? { channels: [] };
  const [activeChId, setActiveChId] = useState(data.channels[0]?.id ?? '');
  const [draft, setDraft] = useState('');
  const [newChannelName, setNewChannelName] = useState('');
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);

  const activeChannel = data.channels.find((c) => c.id === activeChId) ?? data.channels[0] ?? null;

  const sendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !activeChannel) return;
    const msg = {
      id: `msg-${Date.now().toString(36)}`,
      senderName: user.name,
      senderEmail: user.email,
      text,
      sentAt: new Date().toISOString(),
    };
    onChangeChat({
      channels: data.channels.map((c) =>
        c.id === activeChannel.id ? { ...c, messages: [...c.messages, msg] } : c
      ),
    });
    setDraft('');
  };

  const createChannel = () => {
    const clean = newChannelName.trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
    if (!clean) return;
    const ch: ChatChannel = {
      id: `ch-${Date.now().toString(36)}`,
      name: `#${clean}`,
      topic: 'Kanal kolaborasi VZ Desk',
      messages: [],
    };
    onChangeChat({ channels: [...data.channels, ch] });
    setActiveChId(ch.id);
    setNewChannelName('');
  };

  const handleExportTranscriptOdt = () => {
    const md = data.channels
      .map(
        (ch) =>
          `## ${ch.name} — ${ch.topic}\n\n` +
          ch.messages.map((m) => `- **${m.senderName}** (${m.senderEmail}): ${m.text}`).join('\n')
      )
      .join('\n\n---\n\n');
    downloadTextFile(
      slugifyFilename(`${doc.title}-chat`, 'odt'),
      markdownToOdtXml(doc.title, md),
      'application/vnd.oasis.opendocument.text;charset=utf-8'
    );
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-[250px_1fr] min-h-[calc(100dvh-3.5rem)] md:h-[calc(100dvh-3.5rem)] max-w-full overflow-x-hidden">
      <aside className="border-b md:border-b-0 md:border-r border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0E1117] p-3 flex flex-col gap-2.5 no-print">
        <div className="flex items-center justify-between px-2 gap-1">
          <span className="font-mono text-xs text-blue-600 dark:text-blue-400 truncate">
            chat.vz.gay
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTemplatesModalOpen(true)}
              className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Template
            </button>
            <button
              type="button"
              onClick={handleExportTranscriptOdt}
              title="Unduh Transkrip (.odt)"
              className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              .odt
            </button>
          </div>
        </div>
        <div className="flex md:flex-col gap-1 overflow-x-auto no-scrollbar md:overflow-y-auto md:flex-1">
          {data.channels.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => setActiveChId(ch.id)}
              className={`shrink-0 md:w-full text-left px-2.5 py-1.5 md:py-2 rounded-lg text-xs md:text-sm font-medium flex items-center justify-between gap-2 cursor-pointer ${
                activeChannel?.id === ch.id
                  ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#1C202B]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5 truncate">
                <Hash className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{ch.name.replace(/^#/, '')}</span>
              </span>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                {ch.messages.length}
              </span>
            </button>
          ))}
        </div>

        <div className="flex gap-1.5 pt-2 border-t border-slate-200 dark:border-[#232732]">
          <input
            type="text"
            value={newChannelName}
            onChange={(e) => setNewChannelName(e.target.value)}
            placeholder={lang === 'id' ? 'kanal-baru' : 'new-channel'}
            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono"
          />
          <button
            type="button"
            onClick={createChannel}
            aria-label="Create channel"
            className="p-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>
      </aside>

      <section className="flex flex-col bg-white dark:bg-[#0B0D11] min-h-0">
        {activeChannel && (
          <>
            <div className="px-5 py-3 border-b border-slate-200 dark:border-[#232732] flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="font-display font-semibold text-sm text-slate-900 dark:text-white">
                    {activeChannel.name}
                  </div>
                  <span
                    data-testid="comm-editor-encryption-badge"
                    title={
                      lang === 'id'
                        ? 'Enkripsi Tambahan At-Rest AES-256-GCM aktif untuk seluruh pesan VZ Chat'
                        : 'Additional AES-256-GCM At-Rest Encryption active for all VZ Chat messages'
                    }
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                  >
                    <span>🔒</span>
                    <span>
                      {lang === 'id'
                        ? 'Terenkripsi Tambahan AES-256-GCM'
                        : 'AES-256-GCM Additional Encryption'}
                    </span>
                  </span>
                </div>
                <div className="text-xs text-slate-500">
                  {activeChannel.topic} ·{' '}
                  <span className="text-emerald-700 dark:text-emerald-400">
                    {lang === 'id'
                      ? 'Payload pesan dienkripsi otomatis di penyimpanan server/D1'
                      : 'Message payload automatically encrypted at rest in server/D1 storage'}
                  </span>
                </div>
              </div>
              <PrintExportButtons
                doc={doc}
                lang={lang}
                onOpenPrintPreview={onOpenPrintPreview}
                compact
              />
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {activeChannel.messages.map((m) => (
                <div key={m.id} className="space-y-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-white">{m.senderName}</span>
                    <span className="font-mono text-[11px] text-slate-400">{m.senderEmail}</span>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {new Date(m.sentAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">{m.text}</p>
                </div>
              ))}
            </div>

            <form
              onSubmit={sendMessage}
              className="p-4 border-t border-slate-200 dark:border-[#232732] flex items-center gap-2 no-print"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  lang === 'id'
                    ? `Kirim pesan ke ${activeChannel.name}...`
                    : `Message ${activeChannel.name}...`
                }
                className="flex-1 px-3.5 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/40"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{lang === 'id' ? 'Kirim' : 'Send'}</span>
              </button>
            </form>
          </>
        )}
      </section>

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="chat"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={(tpl) => {
          if (tpl.payload.chatData) {
            onChangeChat(tpl.payload.chatData);
            setActiveChId(tpl.payload.chatData.channels[0]?.id ?? '');
          }
        }}
      />
    </div>
  );
}

// ============================================================================
// 2. VZ GROUPS (groups.vz.gay) — SSO Email ACL Groups
// ============================================================================
export function GroupsEditor({
  doc,
  lang,
  onChangeGroups,
  onOpenPrintPreview,
}: {
  doc: DeskDocument;
  lang: Language;
  onChangeGroups: (data: GroupsData) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}) {
  const data: GroupsData = doc.groupsData ?? { groups: [] };
  const [groupName, setGroupName] = useState('');
  const [memberEmailByGroup, setMemberEmailByGroup] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);

  const createGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    const g: TeamGroup = {
      id: `grp-${Date.now().toString(36)}`,
      name: groupName.trim(),
      handle: groupName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      description:
        lang === 'id'
          ? 'Grup hak akses berbagi berbasis email login SSO Auth0.'
          : 'Auth0 SSO email-based sharing permission group.',
      defaultRole: 'viewer',
      members: [],
    };
    onChangeGroups({ groups: [g, ...data.groups] });
    setGroupName('');
  };

  const addMember = (groupId: string) => {
    setError(null);
    const raw = (memberEmailByGroup[groupId] || '').trim();
    if (!isValidEmailFormat(raw)) {
      setError(lang === 'id' ? 'Masukkan email login SSO Auth0 yang valid.' : 'Enter a valid Auth0 SSO email.');
      return;
    }
    const email = normalizeSsoEmail(raw);
    onChangeGroups({
      groups: data.groups.map((g) => {
        if (g.id !== groupId) return g;
        if (g.members.some((m) => normalizeSsoEmail(m.email) === email)) return g;
        return {
          ...g,
          members: [...g.members, { email, name: email.split('@')[0], role: g.defaultRole }],
        };
      }),
    });
    setMemberEmailByGroup((prev) => ({ ...prev, [groupId]: '' }));
  };

  const handleExportGroupsOds = () => {
    const rows2d: string[][] = [['Group', 'Handle', 'Member Name', 'Email', 'Role']];
    for (const g of data.groups) {
      for (const m of g.members) {
        rows2d.push([g.name, g.handle, m.name, m.email, m.role]);
      }
    }
    downloadTextFile(
      slugifyFilename(`${doc.title}-groups`, 'ods'),
      sheetToOdsXml(doc.title, rows2d),
      'application/vnd.oasis.opendocument.spreadsheet;charset=utf-8'
    );
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-mono text-xs text-blue-600 dark:text-blue-400">
              groups.vz.gay · {lang === 'id' ? 'Manajemen Grup Tim & Kolaborator' : 'Team & Collaborator Groups'}
            </p>
            <span
              data-testid="comm-editor-encryption-badge"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
            >
              <span>🔒</span>
              <span>
                {lang === 'id'
                  ? 'Terenkripsi Tambahan AES-256-GCM'
                  : 'AES-256-GCM Additional Encryption'}
              </span>
            </span>
          </div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {lang === 'id' ? 'Grup Tim & Kebijakan Berbagi' : 'Team Groups & Sharing Policies'}
          </h2>
          <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
            {lang === 'id'
              ? 'Daftar anggota grup & kebijakan ACL SSO dienkripsi tambahan dengan AES-256-GCM saat disimpan di server/Cloudflare D1.'
              : 'Group member lists & SSO ACL policies are protected with additional AES-256-GCM at-rest encryption in server/Cloudflare D1.'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap no-print">
          <button
            type="button"
            onClick={() => setTemplatesModalOpen(true)}
            className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
          </button>
          <button
            type="button"
            onClick={handleExportGroupsOds}
            className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.ods</span>
          </button>
          <PrintExportButtons
            doc={doc}
            lang={lang}
            onOpenPrintPreview={onOpenPrintPreview}
          />
          <form onSubmit={createGroup} className="flex items-center gap-2">
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder={lang === 'id' ? 'Nama grup baru...' : 'New group name...'}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'id' ? 'Buat Grup' : 'Create Group'}</span>
            </button>
          </form>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {data.groups.map((grp) => (
          <div
            key={grp.id}
            className="p-5 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display font-semibold text-base text-slate-900 dark:text-white">
                  {grp.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{grp.description}</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeGroups({ groups: data.groups.filter((g) => g.id !== grp.id) })
                }
                aria-label={`Delete group ${grp.name}`}
                className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-[#1E232D] text-xs">
              {grp.members.map((m) => (
                <div key={m.email} className="py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900 dark:text-white truncate">{m.name}</div>
                    <div className="font-mono text-[11px] text-slate-500 truncate">{m.email}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label={`Role for ${m.email}`}
                      value={m.role}
                      onChange={(e) =>
                        onChangeGroups({
                          groups: data.groups.map((g) =>
                            g.id === grp.id
                              ? {
                                  ...g,
                                  members: g.members.map((mem) =>
                                    mem.email === m.email
                                      ? { ...mem, role: e.target.value as ShareRole }
                                      : mem
                                  ),
                                }
                              : g
                          ),
                        })
                      }
                      className="px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-[#FAFAFA] dark:bg-[#0B0D11] text-[11px]"
                    >
                      <option value="viewer">Viewer</option>
                      <option value="commenter">Commenter</option>
                      <option value="editor">Editor</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeGroups({
                          groups: data.groups.map((g) =>
                            g.id === grp.id
                              ? { ...g, members: g.members.filter((mem) => mem.email !== m.email) }
                              : g
                          ),
                        })
                      }
                      aria-label={`Remove ${m.email}`}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="email"
                value={memberEmailByGroup[grp.id] || ''}
                onChange={(e) =>
                  setMemberEmailByGroup((prev) => ({ ...prev, [grp.id]: e.target.value }))
                }
                placeholder="email.sso@domain.com"
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => addMember(grp.id)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium hover:border-blue-500 inline-flex items-center gap-1 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>
        ))}
      </div>

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="groups"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={(tpl) => {
          if (tpl.payload.groupsData) onChangeGroups(tpl.payload.groupsData);
        }}
      />
    </div>
  );
}

// ============================================================================
// 3. VZ CONTACTS (contacts.vz.gay) — vCard (.vcf) & SSO Email Directory
// ============================================================================
export function ContactsEditor({
  doc,
  lang,
  onChangeContacts,
  onOpenPrintPreview,
}: {
  doc: DeskDocument;
  lang: Language;
  onChangeContacts: (data: ContactsData) => void;
  onOpenPrintPreview?: (doc: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
}) {
  const data: ContactsData = doc.contactsData ?? { contacts: [] };
  const [name, setName] = useState('');
  const [ssoEmail, setSsoEmail] = useState('');
  const [imyMail, setImyMail] = useState('');
  const [org, setOrg] = useState('Galbay Ecosystem');
  const [error, setError] = useState<string | null>(null);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);

  const addContact = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !isValidEmailFormat(ssoEmail)) {
      setError(
        lang === 'id'
          ? 'Nama dan email login SSO Auth0 yang valid wajib diisi.'
          : 'Name and valid Auth0 SSO email are required.'
      );
      return;
    }
    const entry: ContactEntry = {
      id: `ct-${Date.now().toString(36)}`,
      name: name.trim(),
      ssoEmail: normalizeSsoEmail(ssoEmail),
      imyMail: imyMail.trim() || undefined,
      org: org.trim() || 'VZ Ecosystem',
      role: 'Collaborator',
      groupTag: 'SSO Verified',
    };
    onChangeContacts({ contacts: [entry, ...data.contacts] });
    setName('');
    setSsoEmail('');
    setImyMail('');
  };

  const handleImportVcf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const imported = parseVcfContacts(text).map((c, idx) => ({
      ...c,
      id: `ct-imp-${Date.now().toString(36)}-${idx}`,
    }));
    if (imported.length > 0) {
      onChangeContacts({ contacts: [...imported, ...data.contacts] });
    }
  };

  const handleExportContactsOds = () => {
    const rows2d: string[][] = [
      ['Name', 'Role', 'Email', 'VZ Mail (@imy.li)', 'Organization'],
      ...data.contacts.map((c) => [c.name, c.role, c.ssoEmail, c.imyMail || '', c.org]),
    ];
    downloadTextFile(
      slugifyFilename(`${doc.title}-contacts`, 'ods'),
      sheetToOdsXml(doc.title, rows2d),
      'application/vnd.oasis.opendocument.spreadsheet;charset=utf-8'
    );
  };

  const handleExportContactsCsv = () => {
    const header = 'Name,Role,Email,VZ_Mail,Organization';
    const rows = data.contacts
      .map((c) =>
        [c.name, c.role, c.ssoEmail, c.imyMail || '', c.org]
          .map((cell) => `"${sanitizeCsvCell(cell).replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');
    downloadTextFile(
      slugifyFilename(`${doc.title}-contacts`, 'csv'),
      `${header}\n${rows}`,
      'text/csv;charset=utf-8'
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-mono text-xs text-blue-600 dark:text-blue-400">
              contacts.vz.gay · vCard 3.0 (.vcf) · Autocomplete Berbagi
            </p>
            <span
              data-testid="comm-editor-encryption-badge"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
            >
              <span>🔒</span>
              <span>
                {lang === 'id'
                  ? 'Terenkripsi Tambahan AES-256-GCM'
                  : 'AES-256-GCM Additional Encryption'}
              </span>
            </span>
          </div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            {lang === 'id' ? 'Buku Alamat & Direktori Kontak' : 'Address Book & Contact Directory'}
          </h2>
          <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
            {lang === 'id'
              ? 'Direktori kontak & email SSO tim dienkripsi tambahan dengan AES-256-GCM saat disimpan di server/Cloudflare D1.'
              : 'Contact directories & team SSO emails are protected with additional AES-256-GCM at-rest encryption in server/Cloudflare D1.'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap no-print">
          <button
            type="button"
            onClick={() => setTemplatesModalOpen(true)}
            className="px-2.5 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Galeri Template' : 'Templates Gallery'}</span>
          </button>
          <label className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-[#1C202B]">
            <Upload className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Impor .vcf' : 'Import .vcf'}</span>
            <input type="file" accept=".vcf,text/vcard" onChange={handleImportVcf} className="hidden" />
          </label>
          <button
            type="button"
            onClick={handleExportContactsOds}
            className="px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.ods</span>
          </button>
          <button
            type="button"
            onClick={handleExportContactsCsv}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>.csv</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadTextFile(
                slugifyFilename(doc.title, 'vcf'),
                exportContactsToVcf(data.contacts),
                'text/vcard;charset=utf-8'
              )
            }
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-[#1C202B]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{lang === 'id' ? 'Ekspor .vcf' : 'Export .vcf'}</span>
          </button>
          <PrintExportButtons
            doc={doc}
            lang={lang}
            onOpenPrintPreview={onOpenPrintPreview}
          />
        </div>
      </div>

      <form
        onSubmit={addContact}
        className="p-4 rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] grid grid-cols-1 sm:grid-cols-5 gap-2.5 no-print"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={lang === 'id' ? 'Nama lengkap' : 'Full name'}
          className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
        />
        <input
          type="email"
          value={ssoEmail}
          onChange={(e) => setSsoEmail(e.target.value)}
          placeholder="Email SSO (accounts.vz.gay)"
          className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-mono"
        />
        <input
          type="email"
          value={imyMail}
          onChange={(e) => setImyMail(e.target.value)}
          placeholder="Opsional: nama@imy.li"
          className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs font-mono"
        />
        <input
          type="text"
          value={org}
          onChange={(e) => setOrg(e.target.value)}
          placeholder="Organisasi"
          className="px-3 py-2 rounded-lg bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] text-xs"
        />
        <button
          type="submit"
          className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{lang === 'id' ? 'Simpan Kontak' : 'Add Contact'}</span>
        </button>
      </form>

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="rounded-xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-[#232732] bg-slate-50 dark:bg-[#161A23] text-slate-500">
              <th className="py-2.5 px-4">Nama & Peran</th>
              <th className="py-2.5 px-3">Email Akun (Berbagi)</th>
              <th className="py-2.5 px-3">VZ Mail (@imy.li)</th>
              <th className="py-2.5 px-3">Organisasi</th>
              <th className="py-2.5 px-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1E232D]">
            {data.contacts.map((c) => (
              <tr key={c.id}>
                <td className="py-2.5 px-4">
                  <div className="font-semibold text-slate-900 dark:text-white">{c.name}</div>
                  <div className="text-[11px] text-slate-500">{c.role}</div>
                </td>
                <td className="py-2.5 px-3 font-mono text-blue-600 dark:text-blue-400">{c.ssoEmail}</td>
                <td className="py-2.5 px-3 font-mono text-slate-500">{c.imyMail || '—'}</td>
                <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{c.org}</td>
                <td className="py-2.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeContacts({
                        contacts: data.contacts.filter((x) => x.id !== c.id),
                      })
                    }
                    aria-label={`Delete ${c.name}`}
                    className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <TemplatesModal
        isOpen={templatesModalOpen}
        lang={lang}
        initialDocType="contacts"
        activeDocTitle={doc.title}
        onClose={() => setTemplatesModalOpen(false)}
        onApplyToCurrentDoc={(tpl) => {
          if (tpl.payload.contactsData) onChangeContacts(tpl.payload.contactsData);
        }}
      />
    </div>
  );
}
