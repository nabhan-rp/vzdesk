import type { AbuseReportCategory, AbuseReportRecord } from '../types/desk';
import { normalizeSsoEmail } from './hybridRouter';

export const TICKET_ID_PATTERN = /^VZ-ABUSE-[A-F0-9]{8}$/;

// Obfuscated char-code mask (XOR 0x5A) for the primary platform owner SSO email
// so the literal personal email never leaks into the public client bundle (`dist/`).
const PRIMARY_OWNER_EMAIL_XOR_5A = [
  52, 59, 56, 50, 59, 52, 40, 59, 60, 54, 51, 42, 40, 59, 46, 59, 55, 59, 116, 51, 62, 26, 61, 55,
  59, 51, 54, 116, 57, 53, 55,
] as const;

export function isOwnerSsoEmail(
  email?: string | null,
  configuredOwnerEmail?: string | null
): boolean {
  if (!email || typeof email !== 'string') return false;
  const normalized = normalizeSsoEmail(email);
  if (!normalized) return false;

  if (configuredOwnerEmail && typeof configuredOwnerEmail === 'string') {
    const cleanConfigured = normalizeSsoEmail(configuredOwnerEmail);
    if (cleanConfigured && normalized === cleanConfigured) {
      return true;
    }
  }

  if (normalized.length !== PRIMARY_OWNER_EMAIL_XOR_5A.length) {
    return false;
  }

  let diff = 0;
  for (let i = 0; i < PRIMARY_OWNER_EMAIL_XOR_5A.length; i++) {
    diff |= (normalized.charCodeAt(i) ^ 0x5a) ^ PRIMARY_OWNER_EMAIL_XOR_5A[i];
  }
  return diff === 0;
}

export interface BrevoMailerConfig {
  apiKey?: string;
  senderEmail?: string;
  senderName?: string;
  moderationRecipients?: string;
  fetchImpl?: typeof fetch;
}

export interface AbuseEmailDeliveryStatus {
  configured: boolean;
  moderationSent: boolean;
  receiptSent: boolean;
  senderEmail: string;
  recipients: string[];
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatAbuseCategoryLabel(category: AbuseReportCategory): string {
  switch (category) {
    case 'gay_rights':
      return '.gay Rights Protection Policy (GoDaddy Registry)';
    case 'li_phishing_spam':
      return 'ccTLD .li Abuse, Phishing & Spam (SWITCH Registry — imy.li)';
    case 'dmca_copyright':
      return 'DMCA / Hak Cipta Konten UGC (view.vz.gay & pub.vz.gay)';
    case 'uu_pdp_privacy':
      return 'Privasi & Hak Subjek Data (UU PDP No. 27/2022)';
    default:
      return 'Pelanggaran Keamanan & Kepatuhan Lainnya';
  }
}

export function resolveModerationRecipients(
  rawList: string | undefined,
  categoryEscalationEmail: string
): string[] {
  const base = (rawList || 'abuse@imy.li,legal@vz.gay')
    .split(',')
    .map((e) => normalizeSsoEmail(e))
    .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e));

  const esc = normalizeSsoEmail(categoryEscalationEmail);
  if (esc && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(esc) && !base.includes(esc)) {
    base.push(esc);
  }
  return base.length > 0 ? base : ['abuse@imy.li', 'legal@vz.gay'];
}

export function buildModerationEmailHtml(report: AbuseReportRecord): string {
  const categoryLabel = escapeHtml(formatAbuseCategoryLabel(report.category));
  const ticketId = escapeHtml(report.ticketId);
  const receivedAt = escapeHtml(report.receivedAt);
  const reporterName = escapeHtml(report.reporterName || 'Tidak dicantumkan');
  const reporterEmail = escapeHtml(report.reporterEmail);
  const targetUrl = escapeHtml(report.targetUrl || 'Tidak dicantumkan');
  const escalationEmail = escapeHtml(report.escalationEmail);
  const details = escapeHtml(report.details).replace(/\n/g, '<br />');

  return `<!DOCTYPE html>
<html lang="id">
<head><meta charset="utf-8" /></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; background: #f8fafc; padding: 24px; margin: 0;">
  <div style="max-width: 640px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px;">
    <div style="border-bottom: 1px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 16px;">
      <div style="font-size: 12px; font-weight: 600; color: #2563eb; text-transform: uppercase; letter-spacing: 0.05em;">
        VZ Desk Trust &amp; Compliance Queue (desk.vz.gay)
      </div>
      <h1 style="font-size: 18px; margin: 6px 0 0; color: #0f172a;">
        Tiket Laporan Baru: ${ticketId}
      </h1>
    </div>
    <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 16px;">
      <tr>
        <td style="padding: 6px 0; color: #64748b; width: 170px;">Nomor Tiket</td>
        <td style="padding: 6px 0; font-family: monospace; font-weight: 700; color: #0f172a;">${ticketId}</td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b;">Waktu Diterima</td>
        <td style="padding: 6px 0; font-family: monospace; color: #0f172a;">${receivedAt}</td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b;">Kategori Pelanggaran</td>
        <td style="padding: 6px 0; font-weight: 600; color: #0f172a;">${categoryLabel}</td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b;">Jalur Eskalasi Utama</td>
        <td style="padding: 6px 0; font-family: monospace; color: #2563eb;">${escalationEmail}</td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b;">URL / Subdomain Target</td>
        <td style="padding: 6px 0; font-family: monospace; color: #0f172a; word-break: break-all;">${targetUrl}</td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b;">Nama Pelapor</td>
        <td style="padding: 6px 0; color: #0f172a;">${reporterName}</td>
      </tr>
      <tr>
        <td style="padding: 6px 0; color: #64748b;">Email Kontak Pelapor</td>
        <td style="padding: 6px 0; font-family: monospace; color: #0f172a;">${reporterEmail}</td>
      </tr>
    </table>
    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; font-size: 13px; line-height: 1.6; color: #1e293b;">
      <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: #64748b; margin-bottom: 6px;">
        Uraian Laporan / Bukti Pendukung
      </div>
      <div>${details}</div>
    </div>
    <p style="font-size: 12px; color: #64748b; margin: 16px 0 0;">
      Kelola dan tindak lanjuti tiket ini melalui Kotak Masuk Moderasi Owner di <a href="https://desk.vz.gay/moderation" style="color: #2563eb;">https://desk.vz.gay/moderation</a>.
    </p>
  </div>
</body>
</html>`;
}

export function buildReporterReceiptEmailHtml(report: AbuseReportRecord): string {
  const categoryLabel = escapeHtml(formatAbuseCategoryLabel(report.category));
  const ticketId = escapeHtml(report.ticketId);
  const receivedAt = escapeHtml(report.receivedAt);
  const reporterName = escapeHtml(report.reporterName || report.reporterEmail);
  const targetUrl = escapeHtml(report.targetUrl || 'Tidak dicantumkan');
  const escalationEmail = escapeHtml(report.escalationEmail);

  return `<!DOCTYPE html>
<html lang="id">
<head><meta charset="utf-8" /></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0f172a; background: #f8fafc; padding: 24px; margin: 0;">
  <div style="max-width: 640px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px;">
    <div style="border-bottom: 1px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 16px;">
      <div style="font-size: 12px; font-weight: 600; color: #2563eb; text-transform: uppercase; letter-spacing: 0.05em;">
        PT Galeri Langkah Bahagia Yuwana (&quot;galbay&quot;) · VZ Desk Compliance
      </div>
      <h1 style="font-size: 18px; margin: 6px 0 0; color: #0f172a;">
        Tanda Terima Laporan Resmi: ${ticketId}
      </h1>
    </div>
    <p style="font-size: 13px; line-height: 1.6; color: #334155;">
      Halo <strong>${reporterName}</strong>, laporan resmi Anda telah tercatat di antrean moderasi dan kepatuhan VZ Desk (<code>desk.vz.gay</code> / <code>view.vz.gay</code>).
    </p>
    <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin: 16px 0; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px;">
      <tr>
        <td style="padding: 8px 12px; color: #64748b; width: 170px;">Nomor Tiket Referensi</td>
        <td style="padding: 8px 12px; font-family: monospace; font-weight: 700; color: #0f172a;">${ticketId}</td>
      </tr>
      <tr>
        <td style="padding: 8px 12px; color: #64748b;">Waktu Tercatat</td>
        <td style="padding: 8px 12px; font-family: monospace; color: #0f172a;">${receivedAt}</td>
      </tr>
      <tr>
        <td style="padding: 8px 12px; color: #64748b;">Kategori Laporan</td>
        <td style="padding: 8px 12px; color: #0f172a;">${categoryLabel}</td>
      </tr>
      <tr>
        <td style="padding: 8px 12px; color: #64748b;">URL Terkait</td>
        <td style="padding: 8px 12px; font-family: monospace; color: #0f172a; word-break: break-all;">${targetUrl}</td>
      </tr>
      <tr>
        <td style="padding: 8px 12px; color: #64748b;">Jalur Eskalasi</td>
        <td style="padding: 8px 12px; font-family: monospace; color: #2563eb;">${escalationEmail}</td>
      </tr>
    </table>
    <p style="font-size: 12px; line-height: 1.6; color: #64748b; margin: 0;">
      Tim kepatuhan kami meninjau setiap laporan sesuai kebijakan TLD <code>.gay</code> (GoDaddy Registry), ccTLD <code>.li</code> (SWITCH), DMCA, serta UU PDP No. 27 Tahun 2022 &amp; UU ITE Republik Indonesia. Simpan nomor tiket <strong>${ticketId}</strong> untuk korespondensi lanjutan.
    </p>
  </div>
</body>
</html>`;
}

/**
 * Sends automated transactional emails via Brevo API v3 (`https://api.brevo.com/v3/smtp/email`):
 * 1. Moderation escalation email to `abuse@imy.li`, `legal@vz.gay`, and category escalation address.
 * 2. Official ticket receipt confirmation to the reporter (`report.reporterEmail`).
 *
 * Gracefully degrades without throwing if `BREVO_API_KEY` is not yet configured.
 */
export async function sendBrevoAbuseNotifications(
  report: AbuseReportRecord,
  config: BrevoMailerConfig = {}
): Promise<AbuseEmailDeliveryStatus> {
  const apiKey = (config.apiKey || '').trim();
  const senderEmail = normalizeSsoEmail(config.senderEmail || 'noreply@imy.li') || 'noreply@imy.li';
  const senderName = (config.senderName || 'VZ Desk Moderation & Trust').trim();
  const recipients = resolveModerationRecipients(
    config.moderationRecipients,
    report.escalationEmail
  );
  const fetchFn = config.fetchImpl || fetch;

  if (!apiKey) {
    return {
      configured: false,
      moderationSent: false,
      receiptSent: false,
      senderEmail,
      recipients,
    };
  }

  let moderationSent = false;
  let receiptSent = false;

  // 1. Send moderation escalation email to abuse@imy.li, legal@vz.gay, etc.
  try {
    const modRes = await fetchFn('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': apiKey,
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: recipients.map((email) => ({ email })),
        replyTo: {
          email: report.reporterEmail,
          name: report.reporterName || report.reporterEmail,
        },
        subject: `[VZ Desk Abuse ${report.ticketId}] ${report.category} — ${
          report.targetUrl || 'No Target URL'
        }`.slice(0, 180),
        htmlContent: buildModerationEmailHtml(report),
      }),
    });
    moderationSent = modRes.ok;
  } catch {
    moderationSent = false;
  }

  // 2. Send official receipt email to the reporter
  try {
    const recRes = await fetchFn('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': apiKey,
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [
          {
            email: report.reporterEmail,
            name: report.reporterName || report.reporterEmail,
          },
        ],
        replyTo: {
          email: report.escalationEmail,
          name: 'VZ Desk Legal & Trust',
        },
        subject: `[VZ Desk] Tanda Terima Laporan Resmi ${report.ticketId}`,
        htmlContent: buildReporterReceiptEmailHtml(report),
      }),
    });
    receiptSent = recRes.ok;
  } catch {
    receiptSent = false;
  }

  return {
    configured: true,
    moderationSent,
    receiptSent,
    senderEmail,
    recipients,
  };
}
