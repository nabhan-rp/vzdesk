import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Globe,
  Link2,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { DESK_COPY } from '../data/i18n';
import { copyTextToClipboard } from '../utils/browserCompat';
import type {
  AuthUser,
  ContactEntry,
  DeskDocument,
  Language,
  ShareEmailGrant,
  SharePermissionsMatrix,
  SharePolicy,
  ShareRole,
  ShareVisibility,
  TeamGroup,
  TransferOwnershipPayload,
} from '../types/desk';
import {
  DEFAULT_SHARE_PERMISSIONS,
  normalizeSharePermissions,
} from '../utils/securityPolicy';
import {
  APP_SUBDOMAIN_MAP,
  buildUnlistedShareUrl,
  isValidEmailFormat,
  normalizeSsoEmail,
  sanitizeSlug,
  UGC_ALIAS_HOST,
  UGC_CANONICAL_HOST,
} from '../utils/hybridRouter';
import { resolveUnlistedRole } from '../utils/commChannelAccess';
import { describeSavedSharingSummary } from '../utils/unlistedCollabPolicy';
import {
  normalizeShortenUrlReturn,
  type ShortenUrlReturn,
} from '../utils/shortlinkDedup';
import { TransferOwnershipPanel } from './TransferOwnershipPanel';

interface SharePublishModalProps {
  isOpen: boolean;
  doc: DeskDocument | null;
  lang: Language;
  contacts: ContactEntry[];
  groups: TeamGroup[];
  currentUser?: AuthUser | null;
  isAdmin?: boolean;
  onClose: () => void;
  onSaveSharing: (docId: string, policy: SharePolicy) => Promise<DeskDocument>;
  onTransferOwnership?: (
    docId: string,
    payload: TransferOwnershipPayload
  ) => Promise<DeskDocument>;
  onShortenUrl: (targetUrl: string, title: string) => Promise<ShortenUrlReturn>;
  onPreviewUnlisted: (token: string) => void;
  onPreviewUgc: (slug: string, asAlias?: boolean) => void;
  onSavedNotice?: (message: string) => void;
}

export function SharePublishModal({
  isOpen,
  doc,
  lang,
  contacts,
  groups,
  currentUser = null,
  isAdmin = false,
  onClose,
  onSaveSharing,
  onTransferOwnership,
  onShortenUrl,
  onPreviewUnlisted,
  onPreviewUgc,
  onSavedNotice,
}: SharePublishModalProps) {
  const t = DESK_COPY[lang].sharing;
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  const [visibility, setVisibility] = useState<ShareVisibility>('private');
  const [allowedEmails, setAllowedEmails] = useState<ShareEmailGrant[]>([]);
  const [allowedGroupIds, setAllowedGroupIds] = useState<string[]>([]);
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<ShareRole>('viewer');
  const [unlistedToken, setUnlistedToken] = useState('');
  const [unlistedRole, setUnlistedRole] = useState<ShareRole>('viewer');
  const [permissions, setPermissions] = useState<SharePermissionsMatrix>({
    ...DEFAULT_SHARE_PERMISSIONS,
  });

  const [slug, setSlug] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [category, setCategory] = useState('');
  const [shortlinkUrl, setShortlinkUrl] = useState<string | undefined>(undefined);

  const [saving, setSaving] = useState(false);
  const [shortening, setShortening] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!doc || !isOpen) return;
    setVisibility(doc.sharing.visibility);
    setAllowedEmails(doc.sharing.allowedEmails || []);
    setAllowedGroupIds(doc.sharing.allowedGroupIds || []);
    setUnlistedToken(doc.sharing.unlistedToken || '');
    setUnlistedRole(resolveUnlistedRole(doc.sharing));
    setPermissions(normalizeSharePermissions(doc.sharing.permissions));
    setSlug(doc.sharing.publish?.slug || sanitizeSlug(doc.title) || doc.id);
    setSeoTitle(doc.sharing.publish?.seoTitle || doc.title);
    setSeoDescription(
      doc.sharing.publish?.seoDescription ||
        `Publikasi ${doc.type} oleh ${doc.ownerName} melalui ekosistem VZ Desk di ${UGC_CANONICAL_HOST}.`
    );
    setCategory(doc.sharing.publish?.category || doc.folder);
    setShortlinkUrl(doc.sharing.publish?.shortlinkUrl);
    setError(null);
    setNotice(null);
  }, [doc, isOpen]);

  if (!isOpen || !doc) return null;

  const cleanSlug = sanitizeSlug(slug) || doc.id;
  const appSubdomain = APP_SUBDOMAIN_MAP[doc.type] || 'desk.vz.gay';
  const workspaceDocUrl = `https://desk.vz.gay/?doc=${encodeURIComponent(doc.id)}`;
  const unlistedFullUrl = buildUnlistedShareUrl(doc.type, unlistedToken);
  const canonicalUgcUrl = `https://${UGC_CANONICAL_HOST}/${cleanSlug}`;
  const aliasUgcUrl = `https://${UGC_ALIAS_HOST}/${cleanSlug}`;
  const activeShareTargetUrl =
    visibility === 'published'
      ? canonicalUgcUrl
      : visibility === 'unlisted'
      ? unlistedFullUrl
      : workspaceDocUrl;

  const copyText = (key: string, value: string) => {
    void copyTextToClipboard(value).then((ok) => {
      if (ok) {
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey(null), 1800);
      }
    });
  };

  const handleAddEmail = (emailInput?: string) => {
    setError(null);
    const candidate = normalizeSsoEmail(emailInput ?? newEmail);
    if (!isValidEmailFormat(candidate)) {
      setError(
        lang === 'id'
          ? 'Masukkan alamat email SSO Auth0 yang valid.'
          : 'Please enter a valid Auth0 SSO email address.'
      );
      return;
    }
    if (allowedEmails.some((g) => normalizeSsoEmail(g.email) === candidate)) {
      setNewEmail('');
      return;
    }
    setAllowedEmails((prev) => [
      ...prev,
      { email: candidate, role: newRole, addedAt: new Date().toISOString() },
    ]);
    setNewEmail('');
  };

  const toggleGroup = (gid: string) => {
    setAllowedGroupIds((prev) =>
      prev.includes(gid) ? prev.filter((x) => x !== gid) : [...prev, gid]
    );
  };

  const setAllPermissions = (allowed: boolean) => {
    setPermissions({
      allowDownload: allowed,
      allowCopy: allowed,
      allowShortcut: allowed,
    });
  };

  const buildPolicyPayload = (): SharePolicy => ({
    visibility,
    allowedEmails,
    allowedGroupIds,
    unlistedToken,
    unlistedRole,
    unlistedCanEdit: unlistedRole === 'editor',
    channelShares: doc.sharing.channelShares,
    permissions,
    publish:
      visibility === 'published' || doc.sharing.publish
        ? {
            slug: cleanSlug,
            seoTitle: seoTitle.trim() || doc.title,
            seoDescription: seoDescription.trim(),
            category: category.trim() || doc.folder,
            canonicalHost: UGC_CANONICAL_HOST,
            aliasHost: UGC_ALIAS_HOST,
            publishedAt: doc.sharing.publish?.publishedAt || new Date().toISOString(),
            viewCount: doc.sharing.publish?.viewCount ?? 1,
            shortlinkUrl,
          }
        : undefined,
  });

  const handleSave = async (options?: { closeAfterSave?: boolean }): Promise<DeskDocument | null> => {
    const closeAfterSave = options?.closeAfterSave ?? true;
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const payload = buildPolicyPayload();
      const savedDoc = await onSaveSharing(doc.id, payload);
      const summary = describeSavedSharingSummary(savedDoc.sharing, lang);
      onSavedNotice?.(summary);
      if (closeAfterSave) {
        onClose();
      } else {
        setNotice(summary);
      }
      return savedDoc;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update sharing settings');
      scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleShorten = async (target: string) => {
    setShortening(true);
    setError(null);
    setNotice(null);
    try {
      const rawResult = await onShortenUrl(target, doc.title);
      const { shortUrl: short, deduplicated } = normalizeShortenUrlReturn(rawResult);
      setShortlinkUrl(short);
      copyText('shortlink', short);
      setNotice(
        deduplicated
          ? lang === 'id'
            ? `Shortlink imy.li sudah ada & langsung disalin: ${short}`
            : `Existing imy.li shortlink reused & copied: ${short}`
          : lang === 'id'
            ? `Shortlink imy.li siap & disalin: ${short}`
            : `imy.li shortlink ready & copied: ${short}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to shorten URL');
    } finally {
      setShortening(false);
    }
  };

  const tiers: {
    id: ShareVisibility;
    title: string;
    desc: string;
    icon: typeof Lock;
  }[] = [
    { id: 'private', title: t.privateTitle, desc: t.privateDesc, icon: Lock },
    { id: 'restricted', title: t.restrictedTitle, desc: t.restrictedDesc, icon: Users },
    { id: 'unlisted', title: t.unlistedTitle, desc: t.unlistedDesc, icon: EyeOff },
    { id: 'published', title: t.publishedTitle, desc: t.publishedDesc, icon: Globe },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-modal-title"
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#232732] flex items-center justify-between shrink-0">
          <div className="min-w-0">
            <h2 id="share-modal-title" className="font-display text-base font-semibold text-slate-900 dark:text-white truncate">
              {t.title} — {doc.title}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{t.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div ref={scrollBodyRef} className="flex-1 overflow-y-auto p-5 space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300">
              {notice}
            </div>
          )}

          {/* 4-Tier Visibility Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {tiers.map(({ id, title, desc, icon: Icon }) => {
              const active = visibility === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setVisibility(id)}
                  className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-blue-50/70 dark:bg-blue-500/10 border-blue-600'
                      : 'bg-[#FAFAFA] dark:bg-[#0B0D11] border-slate-200 dark:border-[#232732] hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500'}`} />
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">{title}</span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                    {desc}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Tier 2: Restricted by Auth0 SSO Email */}
          {visibility === 'restricted' && (
            <div className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-4">
              <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                <span>{t.ssoEmailNote}</span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  aria-label="Collaborator SSO email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder={t.addEmailPlaceholder}
                  className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs font-mono"
                />
                <select
                  aria-label="Collaborator role"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as ShareRole)}
                  className="px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs"
                >
                  <option value="viewer">{t.roles.viewer}</option>
                  <option value="commenter">{t.roles.commenter}</option>
                  <option value="editor">{t.roles.editor}</option>
                </select>
                <button
                  type="button"
                  onClick={() => handleAddEmail()}
                  className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.addEmailBtn}</span>
                </button>
              </div>

              {/* Quick pick from VZ Contacts */}
              {contacts.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-500">{t.contactsPickLabel}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {contacts.slice(0, 6).map((ct) => (
                      <button
                        key={ct.id}
                        type="button"
                        onClick={() => handleAddEmail(ct.ssoEmail)}
                        className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] hover:border-blue-500 text-[11px] font-mono text-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        + {ct.name} ({ct.ssoEmail})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Current SSO Email Grants */}
              {allowedEmails.length > 0 && (
                <div className="divide-y divide-slate-200/70 dark:divide-[#1E232D] border-t border-slate-200 dark:border-[#232732] pt-2">
                  {allowedEmails.map((g) => (
                    <div key={g.email} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-slate-900 dark:text-white truncate">{g.email}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label={`Role for ${g.email}`}
                          value={g.role}
                          onChange={(e) =>
                            setAllowedEmails((prev) =>
                              prev.map((x) =>
                                x.email === g.email ? { ...x, role: e.target.value as ShareRole } : x
                              )
                            )
                          }
                          className="px-2 py-1 rounded border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-[11px]"
                        >
                          <option value="viewer">{t.roles.viewer}</option>
                          <option value="commenter">{t.roles.commenter}</option>
                          <option value="editor">{t.roles.editor}</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setAllowedEmails((prev) => prev.filter((x) => x.email !== g.email))
                          }
                          aria-label={`Remove ${g.email}`}
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* VZ Groups ACL Picker */}
              {groups.length > 0 && (
                <div className="pt-2 border-t border-slate-200 dark:border-[#232732] space-y-2">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.groupsHeading}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {groups.map((grp) => (
                      <label
                        key={grp.id}
                        className="flex items-center gap-2 p-2.5 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] text-xs cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={allowedGroupIds.includes(grp.id)}
                          onChange={() => toggleGroup(grp.id)}
                        />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-white truncate">{grp.name}</div>
                          <div className="font-mono text-[10px] text-slate-500">
                            {grp.members.length} SSO emails
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tier 3: Public Unlisted Link (STRICTLY NO-INDEX, PER-APP SUBDOMAIN) */}
          {visibility === 'unlisted' && (
            <div className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-3">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-mono text-blue-600 dark:text-blue-400 font-medium">
                  {lang === 'id'
                    ? `Subdomain Identitas Layanan: ${appSubdomain} (desk.vz.gay khusus portal penyuntingan)`
                    : `Service Identity Subdomain: ${appSubdomain} (desk.vz.gay reserved for workspace editing)`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono text-slate-800 dark:text-slate-200 truncate">
                  {unlistedFullUrl}
                </span>
                <button
                  type="button"
                  onClick={() => copyText('unlisted', unlistedFullUrl)}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copiedKey === 'unlisted' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{t.unlistedCopyLink}</span>
                </button>
              </div>
              <p className="text-[11px] font-mono text-amber-700 dark:text-amber-400">
                {t.unlistedNoIndexNote}
              </p>
              <div className="space-y-2 pt-1">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {lang === 'id'
                    ? 'Peran Akses Non-Akun / Publik No-Index'
                    : 'Non-Account / Public No-Index Link Role'}
                </div>
                <div
                  data-testid="unlisted-role-selector"
                  className="grid grid-cols-1 sm:grid-cols-3 gap-2"
                >
                  {(
                    [
                      {
                        id: 'viewer' as ShareRole,
                        label: lang === 'id' ? 'Viewer (Hanya Baca)' : 'Viewer (Read Only)',
                        desc:
                          lang === 'id'
                            ? 'Pengunjung hanya dapat membaca tanpa mengubah isi.'
                            : 'Visitors can view only without modifying content.',
                      },
                      {
                        id: 'commenter' as ShareRole,
                        label: lang === 'id' ? 'Commenter (Komentar)' : 'Commenter',
                        desc:
                          lang === 'id'
                            ? 'Bisa membaca & menulis komentar di tautan publik.'
                            : 'Can read and post comments on the unlisted link.',
                      },
                      {
                        id: 'editor' as ShareRole,
                        label: lang === 'id' ? 'Editor (Sunting)' : 'Editor (Edit)',
                        desc:
                          lang === 'id'
                            ? 'Izinkan penyuntingan kolaboratif lewat tautan rahasia.'
                            : 'Allow collaborative editing through the secret link.',
                      },
                    ]
                  ).map((opt) => {
                    const active = unlistedRole === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`unlisted-role-${opt.id}`}
                        onClick={() => setUnlistedRole(opt.id)}
                        className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-blue-50 dark:bg-blue-500/15 border-blue-600 text-blue-900 dark:text-blue-200'
                            : 'bg-white dark:bg-[#13161C] border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <div className="text-xs font-semibold">{opt.label}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          {opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={async () => {
                    const savedDoc = await handleSave({ closeAfterSave: true });
                    if (savedDoc) {
                      onPreviewUnlisted(savedDoc.sharing.unlistedToken || unlistedToken);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{t.unlistedPreview}</span>
                </button>
                <button
                  type="button"
                  data-testid="share-shorten-imyli-unlisted"
                  disabled={shortening}
                  onClick={() => void handleShorten(unlistedFullUrl)}
                  className="px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>
                    {shortening
                      ? lang === 'id'
                        ? 'Membuat imy.li...'
                        : 'Shortening...'
                      : lang === 'id'
                      ? 'Shortlink imy.li'
                      : 'Shortlink imy.li'}
                  </span>
                </button>
              </div>
              {shortlinkUrl && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-xs">
                  <span className="font-mono text-emerald-700 dark:text-emerald-300 truncate">
                    {shortlinkUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('shortlink', shortlinkUrl)}
                    className="px-2 py-1 rounded-md bg-white dark:bg-[#13161C] border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {copiedKey === 'shortlink' ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{lang === 'id' ? 'Salin' : 'Copy'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Tier 4: Published UGC Indexed (view.vz.gay + pub.vz.gay alias) */}
          {visibility === 'published' && (
            <div className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t.publishSlugLabel}</span>
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732] font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">{t.publishCategoryLabel}</span>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">{t.publishTitleLabel}</span>
                <input
                  type="text"
                  value={seoTitle}
                  onChange={(e) => setSeoTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">{t.publishDescLabel}</span>
                <textarea
                  rows={2}
                  value={seoDescription}
                  onChange={(e) => setSeoDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-white dark:bg-[#13161C] border border-slate-200 dark:border-[#232732]"
                />
              </label>

              <div className="rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] divide-y divide-slate-100 dark:divide-[#1E232D] text-xs">
                <div className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-500">{t.publishPrimaryUrl}</span>
                  <button
                    type="button"
                    onClick={() => copyText('canonical', canonicalUgcUrl)}
                    className="font-mono text-blue-600 dark:text-blue-400 hover:underline inline-flex items-center gap-1 cursor-pointer truncate"
                  >
                    <span>{canonicalUgcUrl}</span>
                    {copiedKey === 'canonical' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
                <div className="px-3 py-2 flex items-center justify-between gap-2">
                  <span className="text-slate-500">{t.publishAliasUrl}</span>
                  <button
                    type="button"
                    onClick={() => copyText('alias', aliasUgcUrl)}
                    className="font-mono text-slate-700 dark:text-slate-300 hover:underline inline-flex items-center gap-1 cursor-pointer truncate"
                  >
                    <span>{aliasUgcUrl}</span>
                    {copiedKey === 'alias' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
                {shortlinkUrl && (
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <span className="text-slate-500">VZ Links Shortlink</span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400">{shortlinkUrl}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const savedDoc = await handleSave({ closeAfterSave: true });
                    if (savedDoc) onPreviewUgc(savedDoc.sharing.publish?.slug || cleanSlug, false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{t.publishPreviewBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const savedDoc = await handleSave({ closeAfterSave: true });
                    if (savedDoc) onPreviewUgc(savedDoc.sharing.publish?.slug || cleanSlug, true);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Alias pub.vz.gay
                </button>
                <button
                  type="button"
                  data-testid="share-shorten-imyli-published"
                  disabled={shortening}
                  onClick={() => void handleShorten(canonicalUgcUrl)}
                  className="px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>
                    {shortening
                      ? lang === 'id'
                        ? 'Membuat imy.li...'
                        : 'Shortening...'
                      : 'Shortlink imy.li'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Universal imy.li Shortlink Shortcut for Private & Restricted Tiers (All Options Covered) */}
          {(visibility === 'private' || visibility === 'restricted') && (
            <div
              data-testid="share-imyli-quick-shortcut"
              className="p-3.5 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-800 dark:text-slate-100">
                    {lang === 'id' ? 'Pintasan Shortlink imy.li' : 'imy.li Shortlink Shortcut'}
                  </div>
                  <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {activeShareTargetUrl}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => copyText('direct', activeShareTargetUrl)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C] text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === 'direct' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{lang === 'id' ? 'Salin' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid="share-shorten-imyli-direct"
                    disabled={shortening}
                    onClick={() => void handleShorten(activeShareTargetUrl)}
                    className="px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>
                      {shortening
                        ? lang === 'id'
                          ? 'Membuat imy.li...'
                          : 'Shortening...'
                        : 'Shortlink imy.li'}
                    </span>
                  </button>
                </div>
              </div>
              {shortlinkUrl && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 text-xs">
                  <span className="font-mono text-emerald-700 dark:text-emerald-300 truncate">
                    {shortlinkUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('shortlink', shortlinkUrl)}
                    className="px-2 py-1 rounded-md bg-white dark:bg-[#13161C] border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    {copiedKey === 'shortlink' ? (
                      <Check className="w-3 h-3" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{lang === 'id' ? 'Salin' : 'Copy'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 2x3 Sharing Permission Matrix (Allow/Disallow x Download, Copy to Private, Add Shortcut) */}
          {visibility !== 'private' && (
            <div
              data-testid="share-permissions-matrix"
              className="p-4 rounded-xl bg-[#FAFAFA] dark:bg-[#0B0D11] border border-slate-200 dark:border-[#232732] space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                    {lang === 'id'
                      ? 'Matriks Izin Penerima (6 Pengaturan)'
                      : 'Recipient Permissions Matrix (6 Settings)'}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {lang === 'id'
                      ? 'Atur apakah penerima boleh mengunduh, menyalin ke berkas pribadi, atau menambah pintasan.'
                      : 'Control whether recipients can download, copy to private files, or add shortcuts.'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="share-perm-allow-all"
                    onClick={() => setAllPermissions(true)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium border cursor-pointer ${
                      permissions.allowDownload &&
                      permissions.allowCopy &&
                      permissions.allowShortcut
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-white dark:bg-[#13161C] border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {lang === 'id' ? 'Izinkan Semua (3)' : 'Allow All (3)'}
                  </button>
                  <button
                    type="button"
                    data-testid="share-perm-disallow-all"
                    onClick={() => setAllPermissions(false)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium border cursor-pointer ${
                      !permissions.allowDownload &&
                      !permissions.allowCopy &&
                      !permissions.allowShortcut
                        ? 'bg-rose-600 border-rose-600 text-white'
                        : 'bg-white dark:bg-[#13161C] border-slate-200 dark:border-[#232732] text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {lang === 'id' ? 'Larang Semua (3)' : 'Disallow All (3)'}
                  </button>
                </div>
              </div>

              <div className="divide-y divide-slate-200/70 dark:divide-[#1E232D] rounded-lg border border-slate-200 dark:border-[#232732] bg-white dark:bg-[#13161C]">
                {(
                  [
                    {
                      key: 'allowDownload' as const,
                      labelId: 'Unduh / Ekspor Berkas',
                      labelEn: 'Download / Export File',
                    },
                    {
                      key: 'allowCopy' as const,
                      labelId: 'Salin ke Berkas Pribadi',
                      labelEn: 'Copy to Private Files',
                    },
                    {
                      key: 'allowShortcut' as const,
                      labelId: 'Tambahkan Pintasan di Ruang Kerja',
                      labelEn: 'Add Workspace Shortcut',
                    },
                  ]
                ).map((row) => {
                  const allowed = permissions[row.key];
                  return (
                    <div
                      key={row.key}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {lang === 'id' ? row.labelId : row.labelEn}
                      </span>
                      <div className="inline-flex rounded-md border border-slate-200 dark:border-[#232732] overflow-hidden shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setPermissions((prev) => ({ ...prev, [row.key]: true }))
                          }
                          className={`px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                            allowed
                              ? 'bg-emerald-600 text-white'
                              : 'bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {lang === 'id' ? 'Izinkan' : 'Allow'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPermissions((prev) => ({ ...prev, [row.key]: false }))
                          }
                          className={`px-2.5 py-1 text-[11px] font-medium border-l border-slate-200 dark:border-[#232732] cursor-pointer ${
                            !allowed
                              ? 'bg-rose-600 text-white'
                              : 'bg-white dark:bg-[#13161C] text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {lang === 'id' ? 'Larang' : 'Disallow'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {onTransferOwnership && (
            <TransferOwnershipPanel
              doc={doc}
              lang={lang}
              currentUser={currentUser}
              isAdmin={isAdmin}
              contacts={contacts}
              onTransferOwnership={onTransferOwnership}
              onTransferred={(updated) => {
                onSavedNotice?.(
                  lang === 'id'
                    ? `Kepemilikan "${updated.title}" ditransfer ke ${updated.ownerEmail}.`
                    : `Ownership of "${updated.title}" transferred to ${updated.ownerEmail}.`
                );
              }}
            />
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-[#232732] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#232732] text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            {lang === 'id' ? 'Tutup' : 'Close'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
          >
            {saving ? (lang === 'id' ? 'Menyimpan...' : 'Saving...') : t.savePolicy}
          </button>
        </div>
      </div>
    </div>
  );
}
