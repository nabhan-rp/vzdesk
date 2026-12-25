import { useCallback, useState, type MouseEvent as ReactMouseEvent } from 'react';
import type {
  AuthUser,
  ChatData,
  CollaboratorPresence,
  ContactEntry,
  ContactsData,
  CraftData,
  DesignData,
  DeskDocument,
  DiaryData,
  DrawData,
  EkonometricsData,
  FlowchartData,
  FormDataModel,
  GroupsData,
  Language,
  MathData,
  MetricsData,
  MotionData,
  PresentationData,
  PressData,
  SheetData,
} from '../types/desk';
import type { PrintExportOptions } from '../utils/pdfPrintEngine';
import type { ShortenUrlReturn } from '../utils/shortlinkDedup';
import {
  EditorContextMenu,
  type ActiveEditorContextMenuState,
} from './EditorContextMenu';
import { EditorTextStatusBar } from './EditorTextStatusBar';
import {
  ChatEditor,
  ContactsEditor,
  GroupsEditor,
} from './editors/CommunicationEditors';
import { DocsEditor } from './editors/DocsEditor';
import { FlowchartsEditor } from './editors/FlowchartsEditor';
import { FormsEditor } from './editors/FormsEditor';
import { PresentationsEditor } from './editors/PresentationsEditor';
import { DiaryEditor, PressEditor } from './editors/PublishingEditors';
import {
  EkonometricsEditor,
  MathEditor,
  MetricsEditor,
} from './editors/QuantitativeEditors';
import { SheetsEditor } from './editors/SheetsEditor';
import {
  CraftEditor,
  DesignEditor,
  DrawEditor,
  MotionEditor,
} from './editors/Visual3DEditors';

export interface UniversalDocumentEditorProps {
  doc: DeskDocument;
  lang: Language;
  documents?: DeskDocument[];
  publishedDocs?: DeskDocument[];
  contacts?: ContactEntry[];
  user: AuthUser;
  collaborators: CollaboratorPresence[];
  clientId: string;
  historyRevision?: number;
  remoteSyncRevision?: number;
  canvasZoom?: number;
  onOpenAppHelp?: (appType: DeskDocument['type']) => void;
  onPatchDocument: (patch: Partial<DeskDocument>) => void;
  onSendPresence?: (meta: {
    activeCell?: string;
    activeSlide?: number;
    activeNodeId?: string;
    cursorLine?: number;
  }) => void;
  onOpenPrintPreview?: (docToPrint: DeskDocument, overrides?: Partial<PrintExportOptions>) => void;
  onSubmitFormResponse?: (
    respondent: string,
    values: Record<string, string>,
    extra?: {
      attachments?: Record<string, import('../types/desk').FormAttachedFilePayload>;
      respondentEmail?: string;
      personalKey?: string;
    }
  ) => Promise<import('./editors/FormRespondentView').FormSubmitResult | void>;
  onOpenFormResponsesInSheets?: () => void;
  onRefreshFormResponses?: () => Promise<number | null>;
  onEnablePublicFormLink?: () => Promise<string>;
  onShortenUrl?: (targetUrl: string, title: string) => Promise<ShortenUrlReturn>;
  onOpenAnfExport?: () => void;
  onOpenChatShare?: (scope: 'room' | 'channel', channelId?: string) => void;
  onOpenDocument?: (targetDoc: DeskDocument) => void;
  onNavigateToChat?: () => void;
  onNotify?: (message: string) => void;
  blockedEmailSet?: Set<string>;
  onReportChatMessage?: (info: {
    doc: DeskDocument;
    channelId: string;
    channelName: string;
    messageId: string;
    senderName: string;
    senderEmail: string;
    text: string;
  }) => void;
  onBlockUser?: (target: { email: string; name?: string }) => void;
}

export function UniversalDocumentEditor({
  doc,
  lang,
  documents,
  publishedDocs,
  contacts,
  user,
  collaborators,
  clientId,
  historyRevision = 0,
  remoteSyncRevision = 0,
  canvasZoom = 100,
  onOpenAppHelp,
  onPatchDocument,
  onSendPresence,
  onOpenPrintPreview,
  onSubmitFormResponse,
  onOpenFormResponsesInSheets,
  onRefreshFormResponses,
  onEnablePublicFormLink,
  onShortenUrl,
  onOpenAnfExport,
  onOpenChatShare,
  onOpenDocument,
  onNavigateToChat,
  onNotify,
  blockedEmailSet,
  onReportChatMessage,
  onBlockUser,
}: UniversalDocumentEditorProps) {
  const safeDocuments = documents && documents.length > 0 ? documents : [doc];
  const safePublishedDocs = publishedDocs ?? [];
  const safeContacts =
    contacts ?? safeDocuments.flatMap((d) => d.contactsData?.contacts || []);

  const noopPresence = onSendPresence ?? (() => {});
  const fallbackPrint =
    onOpenPrintPreview ??
    (() => {
      if (typeof window !== 'undefined') window.print();
    });

  const [contextMenu, setContextMenu] = useState<ActiveEditorContextMenuState | null>(null);

  const handleEditorContextMenu = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      e.preventDefault();
      const targetEl = e.target as HTMLElement | null;
      const tagName = targetEl?.tagName?.toUpperCase() || '';
      const isInputOrTextarea = tagName === 'INPUT' || tagName === 'TEXTAREA';
      const editableRoot = targetEl?.closest('[contenteditable="true"]') as HTMLElement | null;
      const isEditableTarget = isInputOrTextarea || Boolean(editableRoot);

      let selectedText = '';
      if (targetEl instanceof HTMLInputElement || targetEl instanceof HTMLTextAreaElement) {
        const s = targetEl.selectionStart ?? 0;
        const en = targetEl.selectionEnd ?? 0;
        selectedText = en > s ? targetEl.value.slice(s, en) : '';
      } else {
        selectedText = window.getSelection()?.toString() || '';
      }

      const tableCellEl = (targetEl?.closest('td, th') as HTMLTableCellElement | null) ?? null;
      const insideTable = Boolean(tableCellEl && tableCellEl.closest('table'));
      const sheetCellEl = targetEl?.closest('[data-sheet-ref]') as HTMLElement | null;
      const sheetCellRef = sheetCellEl?.getAttribute('data-sheet-ref') || null;

      setContextMenu({
        x: e.clientX,
        y: e.clientY,
        targetEl,
        tableCellEl,
        snapshot: {
          appType: doc.type,
          hasSelection: selectedText.length > 0,
          selectedText,
          isEditableTarget,
          insideTable,
          sheetCellRef,
          targetTagName: tagName,
        },
      });
    },
    [doc.type]
  );

  return (
    <div
      data-testid={`universal-editor-${doc.type}`}
      onContextMenu={handleEditorContextMenu}
    >
      {doc.type === 'docs' && (
        <DocsEditor
          doc={doc}
          lang={lang}
          contacts={safeContacts}
          allDocuments={safeDocuments}
          historyRevision={historyRevision}
          remoteSyncRevision={remoteSyncRevision}
          canvasZoom={canvasZoom}
          onChangeContent={(docContent) => onPatchDocument({ docContent })}
          onChangeDocSettings={(docSettings) => onPatchDocument({ docSettings })}
          onPatchDocument={onPatchDocument}
          onOpenPrintPreview={fallbackPrint}
          onOpenAppHelp={() => onOpenAppHelp?.('docs')}
        />
      )}

      {doc.type === 'sheets' && (
        <SheetsEditor
          doc={doc}
          lang={lang}
          collaborators={collaborators}
          clientId={clientId}
          onChangeSheet={(sheetData: SheetData) => onPatchDocument({ sheetData })}
          onActiveCellChange={(activeCell) => noopPresence({ activeCell })}
          onOpenPrintPreview={fallbackPrint}
        />
      )}

      {doc.type === 'presentations' && (
        <PresentationsEditor
          doc={doc}
          lang={lang}
          onChangePresentation={(presentationData: PresentationData) =>
            onPatchDocument({ presentationData })
          }
          onSlideChange={(activeSlide) => noopPresence({ activeSlide })}
          onOpenPrintPreview={fallbackPrint}
        />
      )}

      {doc.type === 'flowcharts' && (
        <FlowchartsEditor
          doc={doc}
          documents={safeDocuments}
          lang={lang}
          onChangeFlowchart={(flowchartData: FlowchartData) =>
            onPatchDocument({ flowchartData })
          }
          onSelectNode={(activeNodeId) => noopPresence({ activeNodeId })}
          onOpenPrintPreview={fallbackPrint}
        />
      )}

      {doc.type === 'forms' && (
        <FormsEditor
          doc={doc}
          lang={lang}
          onChangeForm={(formData: FormDataModel) => onPatchDocument({ formData })}
          onSubmitResponse={
            onSubmitFormResponse ??
            (async (respondent, values, extra) => {
              const res = await fetch(`/api/documents/${encodeURIComponent(doc.id)}/responses`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  respondent,
                  values,
                  attachments: extra?.attachments,
                  respondentEmail: extra?.respondentEmail,
                  personalKey: extra?.personalKey,
                }),
              });
              const data = (await res.json().catch(() => ({}))) as {
                error?: string;
                response?: import('../types/desk').FormResponseRecord;
                editToken?: string;
              };
              if (!res.ok) {
                throw new Error(data.error || 'Gagal mengirim respons formulir.');
              }
              onNotify?.(
                lang === 'id' ? 'Respons formulir berhasil dikirim.' : 'Form response submitted.'
              );
              return { response: data.response, editToken: data.editToken };
            })
          }
          onOpenResponsesInSheets={
            onOpenFormResponsesInSheets ??
            (() =>
              onNotify?.(
                lang === 'id'
                  ? 'Buka formulir ini di portal desk.vz.gay untuk mengekspor respons ke VZ Sheets.'
                  : 'Open this form in desk.vz.gay to export responses to VZ Sheets.'
              ))
          }
          onRefreshResponses={onRefreshFormResponses}
          onEnablePublicFormLink={
            onEnablePublicFormLink ?? (async () => doc.sharing.unlistedToken || '')
          }
          onShortenUrl={onShortenUrl}
          onOpenPrintPreview={fallbackPrint}
        />
      )}

      {doc.type === 'diary' && (
        <DiaryEditor
          doc={doc}
          lang={lang}
          onChangeDiary={(diaryData: DiaryData) => onPatchDocument({ diaryData })}
          onOpenAnfExport={
            onOpenAnfExport ??
            (() =>
              onNotify?.(
                lang === 'id'
                  ? 'Enkripsi arsip .anf tersedia saat membuka berkas melalui portal desk.vz.gay.'
                  : 'Encrypted .anf export is available inside the desk.vz.gay workspace portal.'
              ))
          }
          onOpenPrintPreview={fallbackPrint}
        />
      )}

      {doc.type === 'press' && (
        <PressEditor
          doc={doc}
          lang={lang}
          onChangePress={(pressData: PressData) => onPatchDocument({ pressData })}
          onOpenPrintPreview={fallbackPrint}
        />
      )}

      {doc.type === 'draw' && (
        <DrawEditor
          doc={doc}
          documents={safeDocuments}
          lang={lang}
          onChangeDraw={(drawData: DrawData) => onPatchDocument({ drawData })}
          onOpenPrintPreview={fallbackPrint}
        />
      )}

      {doc.type === 'craft' && (
        <CraftEditor
          doc={doc}
          documents={safeDocuments}
          lang={lang}
          onChangeCraft={(craftData: CraftData) => onPatchDocument({ craftData })}
          onOpenPrintPreview={fallbackPrint}
        />
      )}

      {doc.type === 'design' && (
        <DesignEditor
          doc={doc}
          lang={lang}
          documents={safeDocuments}
          onChangeDesign={(designData: DesignData) => onPatchDocument({ designData })}
          onOpenPrintPreview={fallbackPrint}
        />
      )}

      {doc.type === 'motion' && (
        <MotionEditor
          doc={doc}
          lang={lang}
          documents={safeDocuments}
          onChangeMotion={(motionData: MotionData) => onPatchDocument({ motionData })}
          onOpenPrintPreview={fallbackPrint}
        />
      )}

      {doc.type === 'math' && (
        <MathEditor
          doc={doc}
          lang={lang}
          documents={safeDocuments}
          onChangeMath={(mathData: MathData) => onPatchDocument({ mathData })}
          onOpenPrintPreview={fallbackPrint}
          onOpenAppHelp={() => onOpenAppHelp?.('math')}
          onOpenDocument={onOpenDocument}
          onNotify={onNotify}
        />
      )}

      {doc.type === 'ekonometrics' && (
        <EkonometricsEditor
          doc={doc}
          lang={lang}
          onChangeEkonometrics={(ekonometricsData: EkonometricsData) =>
            onPatchDocument({ ekonometricsData })
          }
          onOpenPrintPreview={fallbackPrint}
          onOpenAppHelp={() => onOpenAppHelp?.('ekonometrics')}
        />
      )}

      {doc.type === 'metrics' && (
        <MetricsEditor
          doc={doc}
          lang={lang}
          publishedDocs={safePublishedDocs}
          documents={safeDocuments}
          onChangeMetrics={(metricsData: MetricsData) => onPatchDocument({ metricsData })}
          onOpenPrintPreview={fallbackPrint}
          onOpenAppHelp={() => onOpenAppHelp?.('metrics')}
          onOpenDocument={onOpenDocument}
          onNotify={onNotify}
        />
      )}

      {doc.type === 'chat' && (
        <ChatEditor
          doc={doc}
          lang={lang}
          user={user}
          collaborators={collaborators}
          blockedEmailSet={blockedEmailSet}
          onChangeChat={(chatData: ChatData) => onPatchDocument({ chatData })}
          onOpenChatShare={
            onOpenChatShare ??
            (() =>
              onNotify?.(
                lang === 'id'
                  ? 'Pengaturan pembagian lanjutan dapat dikelola oleh pemilik di desk.vz.gay.'
                  : 'Advanced sharing settings are managed by the owner in desk.vz.gay.'
              ))
          }
          onReportChatMessage={onReportChatMessage}
          onBlockUser={onBlockUser}
          onOpenPrintPreview={fallbackPrint}
          onNotify={onNotify}
        />
      )}

      {doc.type === 'groups' && (
        <GroupsEditor
          doc={doc}
          lang={lang}
          workspaceDocs={safeDocuments}
          onChangeGroups={(groupsData: GroupsData) => onPatchDocument({ groupsData })}
          onOpenDocument={
            onOpenDocument ??
            (() =>
              onNotify?.(
                lang === 'id'
                  ? 'Buka portal desk.vz.gay untuk berpindah ke dokumen terkait lainnya.'
                  : 'Open desk.vz.gay to switch to linked workspace documents.'
              ))
          }
          onNavigateToChat={
            onNavigateToChat ??
            (() =>
              onNotify?.(
                lang === 'id'
                  ? 'Buka VZ Chat di portal desk.vz.gay untuk ruang obrolan real-time.'
                  : 'Open VZ Chat in desk.vz.gay for real-time team chat.'
              ))
          }
          onOpenPrintPreview={fallbackPrint}
          onNotify={onNotify}
        />
      )}

      {doc.type === 'contacts' && (
        <ContactsEditor
          doc={doc}
          lang={lang}
          blockedEmailSet={blockedEmailSet}
          onChangeContacts={(contactsData: ContactsData) =>
            onPatchDocument({ contactsData })
          }
          onBlockUser={onBlockUser}
          onOpenPrintPreview={fallbackPrint}
          onNotify={onNotify}
        />
      )}

      {doc.type !== 'docs' &&
        doc.type !== 'press' &&
        doc.type !== 'diary' &&
        doc.type !== 'presentations' && <EditorTextStatusBar doc={doc} lang={lang} />}

      <EditorContextMenu
        menu={contextMenu}
        lang={lang}
        appType={doc.type}
        onClose={() => setContextMenu(null)}
        onOpenPrintPreview={() => fallbackPrint(doc)}
        onOpenAppHelp={onOpenAppHelp ? () => onOpenAppHelp(doc.type) : undefined}
        onNotify={onNotify}
      />
    </div>
  );
}
