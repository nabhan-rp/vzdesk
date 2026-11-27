/**
 * Bug Report & User Support Intake validation + Brevo API v3 notification helper
 * Mirrors the Abuse Reporting backend architecture (`DESK_KV` + Brevo API v3).
 */
import type { BugReportCategory, BugReportPayload, BugReportRecord, DeskDocType } from '../types/desk';
import { isValidEmailFormat } from './hybridRouter';

const VALID_BUG_CATEGORIES = new Set<BugReportCategory>([
  'bug_ui',
  'bug_editor',
  'bug_sync',
  'bug_export_print',
  'feature_request',
  'support_help',
]);

export const BUG_TICKET_PATTERN = /^VZ-BUG-[A-Z0-9]{4,16}$/;

export function validateBugReportPayload(
  raw: unknown
): { ok: true; data: BugReportPayload } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Payload laporan bug tidak valid.' };
  }
  const body = raw as Record<string, unknown>;
  const category = String(body.category || 'bug_editor') as BugReportCategory;
  if (!VALID_BUG_CATEGORIES.has(category)) {
    return { ok: false, error: 'Kategori laporan bug tidak dikenal.' };
  }
  const reporterEmail = typeof body.reporterEmail === 'string' ? body.reporterEmail.trim().slice(0, 140) : '';
  if (!isValidEmailFormat(reporterEmail)) {
    return { ok: false, error: 'Alamat email pelapor yang valid wajib diisi.' };
  }
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
  if (title.length < 4) {
    return { ok: false, error: 'Judul laporan minimal 4 karakter.' };
  }
  const details = typeof body.details === 'string' ? body.details.trim().slice(0, 4000) : '';
  if (details.length < 10) {
    return { ok: false, error: 'Deskripsi kendala atau permintaan bantuan minimal 10 karakter.' };
  }
  const reporterName = typeof body.reporterName === 'string' ? body.reporterName.trim().slice(0, 100) : '';
  const pageUrl = typeof body.pageUrl === 'string' ? body.pageUrl.trim().slice(0, 300) : '';
  const stepsToReproduce =
    typeof body.stepsToReproduce === 'string' ? body.stepsToReproduce.trim().slice(0, 2000) : '';
  const appType =
    typeof body.appType === 'string' && body.appType.trim().length <= 32
      ? (body.appType.trim() as DeskDocType | 'hub' | 'cite' | 'vault')
      : 'hub';

  return {
    ok: true,
    data: {
      category,
      appType,
      pageUrl: pageUrl || undefined,
      reporterName: reporterName || undefined,
      reporterEmail,
      title,
      details,
      stepsToReproduce: stepsToReproduce || undefined,
    },
  };
}

export async function sendBrevoBugNotifications(
  report: BugReportRecord,
  config: {
    apiKey?: string;
    senderEmail?: string;
    senderName?: string;
    supportRecipients?: string;
  }
): Promise<{ configured: boolean; supportSent: boolean; receiptSent: boolean }> {
  const apiKey = (config.apiKey || '').trim();
  if (!apiKey) {
    return { configured: false, supportSent: false, receiptSent: false };
  }
  const senderEmail = (config.senderEmail || 'noreply@imy.li').trim();
  const senderName = (config.senderName || 'VZ Desk Support').trim();
  const recipients = (config.supportRecipients || 'abuse@imy.li,legal@vz.gay')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => isValidEmailFormat(s));

  let supportSent = false;
  let receiptSent = false;

  if (recipients.length > 0) {
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          replyTo: { email: report.reporterEmail, name: report.reporterName || report.reporterEmail },
          to: recipients.map((email) => ({ email })),
          subject: `[${report.ticketId}] Laporan Bug/Bantuan VZ Desk: ${report.title}`,
          textContent: [
            `Tiket: ${report.ticketId}`,
            `Kategori: ${report.category}`,
            `Aplikasi: ${report.appType || 'hub'}`,
            `Pelapor: ${report.reporterName || '-'} <${report.reporterEmail}>`,
            `URL: ${report.pageUrl || '-'}`,
            '',
            'Detail:',
            report.details,
            report.stepsToReproduce ? `\nLangkah Reproduksi:\n${report.stepsToReproduce}` : '',
          ].join('\n'),
        }),
      });
      supportSent = res.ok;
    } catch {
      supportSent = false;
    }
  }

  try {
    const receiptRes = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: report.reporterEmail, name: report.reporterName || undefined }],
        subject: `[${report.ticketId}] Laporan Anda di VZ Desk telah diterima`,
        textContent: [
          `Halo ${report.reporterName || 'Pengguna VZ Desk'},`,
          '',
          `Terima kasih telah melaporkan kendala / masukan Anda dengan nomor tiket ${report.ticketId}.`,
          `Judul: ${report.title}`,
          'Tim pengembang VZ Desk akan meninjau laporan ini melalui Panel Moderasi & Dukungan.',
        ].join('\n'),
      }),
    });
    receiptSent = receiptRes.ok;
  } catch {
    receiptSent = false;
  }

  return { configured: true, supportSent, receiptSent };
}
