export type Language = 'id' | 'en';
export type ThemeMode = 'light' | 'dark' | 'system';

export type DeskDocType =
  | 'docs'
  | 'sheets'
  | 'presentations'
  | 'forms'
  | 'diary'
  | 'press'
  | 'flowcharts'
  | 'draw'
  | 'craft'
  | 'design'
  | 'motion'
  | 'math'
  | 'ekonometrics'
  | 'metrics'
  | 'chat'
  | 'groups'
  | 'contacts';

export const ALL_DESK_DOC_TYPES: DeskDocType[] = [
  'docs',
  'sheets',
  'presentations',
  'forms',
  'diary',
  'press',
  'flowcharts',
  'draw',
  'craft',
  'design',
  'motion',
  'math',
  'ekonometrics',
  'metrics',
  'chat',
  'groups',
  'contacts',
];

export type WorkspaceView =
  | 'home'
  | 'editor'
  | 'suite'
  | 'ecosystem'
  | 'ugc_directory'
  | 'vault'
  | 'cite'
  | 'legal'
  | 'changelog'
  | 'moderation'
  | 'trash'
  | 'shared_with_me'
  | 'shared_buckets'
  | 'data'
  | 'metrics_dashboard'
  | 'export_history';

export type PdfTemplateId =
  | 'standard'
  | 'academic_paper'
  | 'business_report'
  | 'formal_letter';

export interface PdfTemplateConfig {
  templateId: PdfTemplateId;
  institution: string;
  author: string;
  letterNumber: string;
  recipient: string;
  academicTwoColumn: boolean;
  accentColor: string;
  watermarkText: string;
  watermarkOpacity: number;
}

export type LegalTab = 'terms' | 'privacy' | 'storage' | 'abuse';

export type AbuseReportCategory =
  | 'gay_rights'
  | 'li_phishing_spam'
  | 'dmca_copyright'
  | 'uu_pdp_privacy'
  | 'other';

export type AbuseReportTargetType =
  | 'document'
  | 'chat_message'
  | 'public_comment'
  | 'user'
  | 'general';

export type AbuseModerationAction =
  | 'takedown_document'
  | 'restore_document'
  | 'delete_comment'
  | 'delete_chat_message'
  | 'global_ban'
  | 'dismissed';

export interface AbuseReportPayload {
  category: AbuseReportCategory;
  targetUrl?: string;
  reporterName?: string;
  reporterEmail: string;
  details: string;
  // Contextual inline reporting fields (shared docs, view.vz.gay, VZ Chat, guest comments, users)
  targetType?: AbuseReportTargetType;
  targetDocId?: string;
  targetDocTitle?: string;
  targetItemId?: string;
  targetSnippet?: string;
  reportedEmail?: string;
  reportedName?: string;
}

export interface AbuseReportRecord extends AbuseReportPayload {
  ticketId: string;
  receivedAt: string;
  escalationEmail: string;
  moderationAction?: AbuseModerationAction;
  resolvedAt?: string;
  resolvedBy?: string;
  emailDelivery?: {
    configured: boolean;
    moderationSent: boolean;
    receiptSent: boolean;
  };
}

export interface UserBlockRecord {
  id: string;
  blockerSub: string;
  blockerEmail: string;
  blockedEmail: string;
  blockedName?: string;
  reason?: string;
  createdAt: string;
}

export interface PlatformBanRecord {
  id: string;
  bannedEmail: string;
  bannedSub?: string;
  reason: string;
  ticketId?: string;
  bannedByEmail: string;
  createdAt: string;
}

export interface DocumentModerationMeta {
  status: 'taken_down';
  reason: string;
  ticketId?: string;
  takenDownAt: string;
  takenDownBy: string;
}

export type BugReportCategory =
  | 'bug_ui'
  | 'bug_editor'
  | 'bug_sync'
  | 'bug_export_print'
  | 'feature_request'
  | 'support_help';

export interface BugReportPayload {
  category: BugReportCategory;
  appType?: DeskDocType | 'hub' | 'cite' | 'vault' | 'data';
  appId?: string;
  severity?: string;
  pageUrl?: string;
  reporterName?: string;
  reporterEmail: string;
  title: string;
  details: string;
  stepsToReproduce?: string;
  reproductionSteps?: string;
}

export interface BugReportRecord extends BugReportPayload {
  ticketId: string;
  receivedAt: string;
  status: 'open' | 'triaged' | 'resolved';
  emailDelivery?: {
    configured: boolean;
    supportSent: boolean;
    receiptSent: boolean;
  };
}

export interface UserCustomFont {
  id: string;
  familyName: string;
  fileName: string;
  virtualPath?: string;
  format: 'woff2' | 'ttf' | 'otf';
  sizeBytes: number;
  sha256?: string;
  dataUrl: string;
  r2Key?: string;
  remoteUrl?: string;
  storageBackend?: 'r2' | 'local';
  uploadedAt: string;
  trashedAt?: string;
}

export type WorkspaceAssetFormat =
  | 'png'
  | 'jpeg'
  | 'webp'
  | 'avif'
  | 'jxl'
  | 'gif'
  | 'svg'
  | 'ris'
  | 'bib'
  | 'file';

export type ShortcutTargetStatus = 'active' | 'in_recycle_bin' | 'deleted';

export interface WorkspaceAssetItem {
  id: string;
  fileName: string;
  virtualPath: string;
  mimeType: string;
  format: WorkspaceAssetFormat;
  sizeBytes: number;
  sha256: string;
  originalSha256?: string;
  originalSizeBytes?: number;
  originalFormat?: string;
  compressedSavingsPercent?: number;
  codecLabel?: string;
  dataUrl: string;
  r2Key?: string;
  remoteUrl?: string;
  storageBackend?: 'r2' | 'local';
  width?: number;
  height?: number;
  uploadedAt: string;
  trashedAt?: string;
  /** Content-addressed R2 deduplication & reference counting */
  ownerEmail?: string;
  ownerName?: string;
  refCount?: number;
  copiedFromAssetId?: string;
  copiedFromOwnerEmail?: string;
  /** Lightweight symlink-style shortcut (does not increment physical R2 refCount) */
  isShortcut?: boolean;
  shortcutTargetId?: string;
  shortcutTargetOwnerEmail?: string;
  shortcutTargetOwnerName?: string;
  shortcutTargetStatus?: ShortcutTargetStatus;
}

export interface SharedBucket {
  id: string;
  name: string;
  description: string;
  color: string;
  ownerSub?: string;
  ownerName: string;
  ownerEmail: string;
  memberEmails: string[];
  memberGroupIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SharePermissionsMatrix {
  allowDownload: boolean;
  allowCopy: boolean;
  allowShortcut: boolean;
}

export type EcosystemTab = 'mail' | 'links' | 'files';

export type ShareVisibility = 'private' | 'restricted' | 'unlisted' | 'published';
export type ShareRole = 'viewer' | 'commenter' | 'editor';

export interface ShareEmailGrant {
  email: string; // Auth0 SSO login email (NOT @imy.li alias)
  role: ShareRole;
  addedAt: string;
  /** Optional VZ Chat privilege allowing this collaborator to also share individual channels */
  canShareChannel?: boolean;
}

export type ChatChannelPermission = 'read' | 'post';

export interface ChatChannelShareGrant {
  email: string;
  role: ChatChannelPermission;
  addedAt: string;
  canShareChannel?: boolean;
}

export interface ChatChannelSharePolicy {
  channelId: string;
  shareToken?: string;
  linkEnabled?: boolean;
  linkRole?: ChatChannelPermission;
  allowedEmails: ChatChannelShareGrant[];
}

export interface DocumentPublicComment {
  id: string;
  authorName: string;
  authorEmail?: string;
  text: string;
  createdAt: string;
}

export interface PublishConfig {
  slug: string;
  seoTitle: string;
  seoDescription: string;
  category: string;
  canonicalHost: 'view.vz.gay';
  aliasHost: 'pub.vz.gay';
  publishedAt: string;
  viewCount: number;
  shortlinkUrl?: string;
}

export interface SharePolicy {
  visibility: ShareVisibility;
  allowedEmails: ShareEmailGrant[];
  allowedGroupIds: string[];
  unlistedToken: string;
  unlistedCanEdit: boolean;
  /** Explicit role for unlisted (non-account / public no-index) links: viewer, commenter, or editor */
  unlistedRole?: ShareRole;
  /** Per-channel sharing policies specifically for VZ Chat rooms */
  channelShares?: Record<string, ChatChannelSharePolicy>;
  permissions?: SharePermissionsMatrix;
  publish?: PublishConfig;
}

export type SheetFormulaDialect = 'excel' | 'google' | 'libreoffice';

export interface SheetCellBorders {
  top?: string;
  right?: string;
  bottom?: string;
  left?: string;
}

export interface SheetCellStyle {
  fontFamily?: string;
  fontSize?: number;
  color?: string;
  textColor?: string;
  backgroundColor?: string;
  bgColor?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  doubleStrikethrough?: boolean;
  align?: 'left' | 'center' | 'right' | 'justify';
  borders?: SheetCellBorders;
}

export interface SheetData {
  columns: number;
  rows: number;
  cells: Record<string, string>;
  cellStyles?: Record<string, SheetCellStyle>;
  formulaDialect?: SheetFormulaDialect;
  columnWidths?: Record<string, number>;
  freezeHeader?: boolean;
  numberFormat?: 'auto' | 'idr' | 'usd' | 'percent';
  /** Inherited from VZ Docs Page Layout (paper size, orientation, margins, ruler) */
  pageLayout?: Partial<DocPageLayoutConfig>;
  /** Shows dashed print page boundary lines directly inside the spreadsheet grid */
  showPrintPageBreaks?: boolean;
}

export type SlideTheme =
  | 'editorial'
  | 'slate'
  | 'blueprint'
  | 'nordic'
  | 'midnight'
  | 'warm-sand'
  | 'emerald'
  | 'sunset';

export type SlideTransitionType =
  | 'none'
  | 'fade'
  | 'slide'
  | 'slide-left'
  | 'slide-up'
  | 'push'
  | 'zoom'
  | 'flip'
  | 'cube'
  | 'wipe';

export type SlideLayoutPreset =
  | 'title'
  | 'title-content'
  | 'two-column'
  | 'comparison'
  | 'section'
  | 'big-metric'
  | 'media-caption'
  | 'blank';

export interface SlideBackgroundConfig {
  mode: 'theme' | 'solid' | 'gradient' | 'image';
  color?: string;
  gradient?: string;
  imageUrl?: string;
  overlayOpacity?: number; // 0..0.85 scrim for text legibility over images
}

export type SlideShapeKind =
  | 'rect'
  | 'rounded-rect'
  | 'circle'
  | 'triangle'
  | 'diamond'
  | 'star'
  | 'hexagon'
  | 'callout'
  | 'pill'
  | 'line'
  | 'dashed-line'
  | 'arrow-right'
  | 'arrow-both';

export type SlideIconName =
  | 'sparkles'
  | 'check'
  | 'target'
  | 'rocket'
  | 'lightbulb'
  | 'shield'
  | 'trending'
  | 'users'
  | 'award'
  | 'globe'
  | 'heart'
  | 'zap'
  | 'clock'
  | 'layers'
  | 'compass'
  | 'flag';

export type SlideChartType = 'bar' | 'line' | 'pie' | 'donut';

export type SlideImageFrame = 'none' | 'rounded' | 'circle' | 'polaroid' | 'tilted';

export type SlideAnimPhase = 'none' | 'entrance' | 'emphasis' | 'exit';

export type SlideAnimEffect =
  | 'none'
  | 'appear'
  | 'fade'
  | 'fly-left'
  | 'fly-right'
  | 'fly-up'
  | 'fly-down'
  | 'zoom'
  | 'bounce'
  | 'flip'
  | 'pulse'
  | 'shake'
  | 'float';

export type SlideAnimTrigger = 'on-click' | 'with-previous' | 'after-previous';

export interface SlideElementAnimation {
  phase: SlideAnimPhase;
  effect: SlideAnimEffect;
  trigger: SlideAnimTrigger;
  order: number;
  durationMs: number;
  delayMs: number;
}

export interface SlideChartDatum {
  label: string;
  value: number;
  color?: string;
}

export interface SlideCanvasElement {
  id: string;
  kind: 'text' | 'shape' | 'icon' | 'image' | 'chart';
  x: number; // percentage 0..100
  y: number; // percentage 0..100
  w: number; // percentage 4..100
  h: number; // percentage 4..100
  rotation?: number; // degrees -180..180
  zIndex: number;
  opacity?: number; // 0.1..1
  locked?: boolean;
  // Text & label typography
  text?: string;
  fontFamily?: string;
  fontSize?: number; // px at 960px reference width (scales smoothly)
  fontWeight?: 'normal' | 'semibold' | 'bold';
  italic?: boolean;
  underline?: boolean;
  textAlign?: 'left' | 'center' | 'right';
  textColor?: string;
  // Shape & box appearance
  shapeKind?: SlideShapeKind;
  fillColor?: string;
  strokeColor?: string;
  strokeWidth?: number;
  borderRadius?: number;
  shadow?: 'none' | 'sm' | 'md' | 'lg';
  // Icon
  iconName?: SlideIconName;
  // Image
  imageUrl?: string;
  imageAlt?: string;
  imageFrame?: SlideImageFrame;
  imageFit?: 'cover' | 'contain';
  // Chart
  chartType?: SlideChartType;
  chartTitle?: string;
  chartData?: SlideChartDatum[];
  // Object animation
  animation?: SlideElementAnimation;
}

export interface SlideMeta {
  layout?: SlideLayoutPreset;
  background?: SlideBackgroundConfig;
  transition?: SlideTransitionType;
  transitionDurationMs?: number;
  elements?: SlideCanvasElement[];
}

export interface PresentationData {
  markdown: string;
  theme: SlideTheme;
  transition?: SlideTransitionType;
  transitionDurationMs?: number;
  speakerNotes?: Record<number, string>;
  slideMeta?: Record<number, SlideMeta>;
  showSlideNumbers?: boolean;
  backgroundColor?: string;
  bgColor?: string;
  textColor?: string;
  accentColor?: string;
  fontFamily?: string;
}

export type FlowNodeKind = 'start' | 'process' | 'decision' | 'storage' | 'edge';

export interface FlowNode {
  id: string;
  label: string;
  sublabel?: string;
  kind: FlowNodeKind;
  x: number;
  y: number;
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  doubleStrikethrough?: boolean;
  textColor?: string;
  highlightColor?: string;
  align?: 'left' | 'center' | 'right' | 'justify';
}

export interface FlowEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
}

export type FlowchartLayoutMode = 'vertical' | 'horizontal' | 'mindmap' | 'orgchart' | 'roadmap';

export interface FlowchartData {
  nodes: FlowNode[];
  edges: FlowEdge[];
  layoutMode?: FlowchartLayoutMode;
  aspectRatio?: '16:9' | '4:3' | 'a4' | 'a4_p' | 'a4_l' | '1:1' | '21:9' | '3:2' | 'custom';
  canvasUnit?: 'px' | 'cm' | 'mm';
  customWidth?: number;
  customHeight?: number;
  canvasWidth?: number;
  canvasHeight?: number;
}

export type FormFieldType =
  | 'text'
  | 'email'
  | 'textarea'
  | 'radio'
  | 'select'
  | 'checkbox'
  | 'yesno'
  | 'number'
  | 'integer'
  | 'linear_scale'
  | 'rating'
  | 'nps'
  | 'ranking'
  | 'mc_grid'
  | 'checkbox_grid'
  | 'date'
  | 'time'
  | 'datetime'
  | 'url'
  | 'phone'
  | 'file'
  | 'image'
  | 'section_text'
  | 'page_break';

export type FormRegexPreset =
  | 'none'
  | 'email'
  | 'phone_id'
  | 'nik_16'
  | 'url'
  | 'alphanumeric'
  | 'numeric'
  | 'custom';

export interface FormField {
  id: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  description?: string;
  showDescription?: boolean;
  placeholder?: string;
  options?: string[];
  allowOtherOption?: boolean;
  scaleMin?: number;
  scaleMax?: number;
  scaleMinLabel?: string;
  scaleMaxLabel?: string;
  gridRows?: string[];
  gridCols?: string[];
  regexPreset?: FormRegexPreset;
  regexPattern?: string;
  regexErrorMessage?: string;
  regexMessage?: string;
  maxFileMb?: number;
  maxFileSizeMb?: number;
  allowedFileExts?: string[];
  imageUrl?: string;
  // Quiz mode fields
  points?: number;
  correctAnswer?: string;
  correctAnswers?: string[];
  answerFeedback?: string;
  // Per-question respondent draft auto-save override (undefined/true = inherit form setting, false = never auto-save)
  allowAutoSave?: boolean;
}

export interface FormAttachedFilePayload {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}

export interface FormResponseRecord {
  id: string;
  submittedAt: string;
  updatedAt?: string;
  respondent: string;
  respondentEmail?: string;
  values: Record<string, string>;
  attachments?: Record<string, FormAttachedFilePayload>;
  quizScore?: number;
  quizMaxScore?: number;
  resultSegmentName?: string;
  resultSegmentDescription?: string;
  personalKeyUsed?: string;
  editToken?: string;
}

export type FormSurfaceMode = 'none' | 'color' | 'art' | 'texture' | 'image';

export interface FormThemeConfig {
  accentColor: string;
  backgroundColor?: string;
  bgColor?: string;
  cardColor?: string;
  textColor?: string;
  fontFamily?: string;
  bannerImageUrl?: string;
  cardLayout?: 'classic' | 'modern' | 'split';
  // Header surface customization
  headerMode?: Exclude<FormSurfaceMode, 'none'>;
  headerColor?: string;
  headerArtId?: string;
  headerTextureId?: string;
  headerTitleAlign?: 'left' | 'center' | 'right';
  // Footer surface customization
  footerMode?: FormSurfaceMode;
  footerText?: string;
  footerColor?: string;
  footerArtId?: string;
  footerTextureId?: string;
  footerImageUrl?: string;
  // Background surface customization
  bgMode?: Exclude<FormSurfaceMode, 'none'>;
  bgArtId?: string;
  bgTextureId?: string;
  bgImageUrl?: string;
}

export interface FormQuizSegment {
  id: string;
  minPoints: number;
  maxPoints: number;
  name: string;
  description: string;
}

export interface FormPersonalKey {
  key: string;
  label?: string;
  createdAt: string;
  usedAt?: string;
  usedByResponseId?: string;
}

export type FormVisualizationMode = 'single_page' | 'paged' | 'one_by_one' | 'chat_bubble';
export type FormChatTypingDelayMode = 'auto' | 'short' | 'normal' | 'custom';
export type FormQuizResultFormat = 'points_out_of_max' | 'percentage' | 'segments_only';

export interface FormSettingsConfig {
  visualizationMode: FormVisualizationMode;
  chatTypingDelayMode: FormChatTypingDelayMode;
  chatTypingDelayMs: number;
  collectEmail: boolean;
  requireLogin: boolean;
  limitOneResponse: boolean;
  acceptResponses: boolean;
  maxTotalResponses?: number;
  startDate?: string;
  endDate?: string;
  timeDurationMinutes?: number;
  shuffleQuestions: boolean;
  hideQuestionNumbers: boolean;
  showProgressBar: boolean;
  // Quiz & Yandex-style score segments
  quizMode: boolean;
  showQuizScoreImmediately: boolean;
  quizResultFormat: FormQuizResultFormat;
  quizSegments: FormQuizSegment[];
  // Navigation & submission buttons (Yandex + MS + Google synthesis)
  submitButtonLabel?: string;
  forwardButtonLabel?: string;
  backButtonLabel?: string;
  // Post-submit experience
  thankYouTitle?: string;
  thankYouMessage?: string;
  redirectUrl?: string;
  redirectButtonLabel?: string;
  hideSubmitAnother: boolean;
  allowEditAfterSubmit: boolean;
  allowSaveDraft: boolean;
  showResultSummaryToRespondents: boolean;
  showShareSectionAfterSubmit: boolean;
  emailNotifyOnResponse: boolean;
  sendCopyToRespondent: boolean;
  // Yandex-style one-time Personal Links
  personalKeysEnabled: boolean;
  personalKeys: FormPersonalKey[];
}

export interface FormPreferencesConfig {
  defaultCollectEmail: boolean;
  defaultQuestionRequired: boolean;
  defaultQuizPoints: number;
  defaultShowQuestionDescription: boolean;
  defaultVisualizationMode: FormVisualizationMode;
  defaultChatTypingDelayMode: FormChatTypingDelayMode;
  defaultChatTypingDelayMs: number;
  defaultAllowSaveDraft: boolean;
}

export interface FormDataModel {
  description: string;
  submitLabel: string;
  fields: FormField[];
  responses: FormResponseRecord[];
  theme?: FormThemeConfig;
  settings?: Partial<FormSettingsConfig>;
  preferences?: Partial<FormPreferencesConfig>;
}

// 5. VZ Diary
export interface DiaryEntry {
  id: string;
  date: string;
  title: string;
  mood: 'focused' | 'calm' | 'energized' | 'reflective';
  tags: string[];
  body: string;
}

export interface DiaryData {
  notebookName: string;
  entries: DiaryEntry[];
}

// 6. VZ Press
export interface PressSection {
  id: string;
  kicker: string;
  heading: string;
  body: string;
  pullQuote?: string;
  calloutBox?: string;
  dropCap?: boolean;
  imageUrl?: string;
}

export interface PressData {
  format: 'a4' | 'newsletter' | 'brochure' | 'webpage';
  columns: 1 | 2 | 3;
  masthead: string;
  issueLabel: string;
  leadTitle: string;
  leadSummary: string;
  accentColor?: string;
  fontFamily?: string;
  sections: PressSection[];
}

// 8. VZ Draw
export type DrawShapeKind =
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'diamond'
  | 'triangle'
  | 'star'
  | 'callout'
  | 'cylinder'
  | 'path'
  | 'text';

export type DrawBrushStyle =
  | 'pen'
  | 'pencil'
  | 'paintbrush'
  | 'fill'
  | 'particles_geo'
  | 'particles_flora'
  | 'particles_fauna';

export interface DrawShape {
  id: string;
  kind: DrawShapeKind;
  x: number;
  y: number;
  w: number;
  h: number;
  stroke: string;
  fill: string;
  strokeWidth: number;
  opacity?: number;
  dash?: 'solid' | 'dashed' | 'dotted';
  rotation?: number;
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  doubleStrikethrough?: boolean;
  textColor?: string;
  highlightColor?: string;
  align?: 'left' | 'center' | 'right' | 'justify';
  brushStyle?: DrawBrushStyle;
  points?: { x: number; y: number }[];
}

export interface DrawData {
  width: number;
  height: number;
  background: string;
  showGrid?: boolean;
  snapToGrid?: boolean;
  shapes: DrawShape[];
}

// 9. VZ Craft (3D parametric scene)
export type CraftPrimitiveKind =
  | 'box'
  | 'sphere'
  | 'cylinder'
  | 'cone'
  | 'pyramid'
  | 'torus'
  | 'capsule'
  | 'plane';

export interface CraftPrimitive {
  id: string;
  name: string;
  kind: CraftPrimitiveKind;
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rx?: number;
  ry?: number;
  rz?: number;
  color: string;
  opacity?: number;
}

export interface CraftFreeformPath {
  id: string;
  name: string;
  color: string;
  closed: boolean;
  points: { x: number; y: number; z: number }[];
}

export interface CraftData {
  yaw: number;
  pitch: number;
  zoom?: number;
  panX?: number;
  panY?: number;
  wireframe: boolean;
  shading?: 'solid' | 'smooth' | 'wireframe' | 'xray';
  autoRotate?: boolean;
  showAxes?: boolean;
  primitives: CraftPrimitive[];
  freeformPaths?: CraftFreeformPath[];
  notes?: string;
}

// 10. VZ Design (layer-based graphic & photo studio)
export interface DesignPhotoFilters {
  brightness: number; // 50 - 150 (%)
  contrast: number; // 50 - 150 (%)
  saturate: number; // 0 - 200 (%)
  grayscale: number; // 0 - 100 (%)
  sepia: number; // 0 - 100 (%)
  blur: number; // 0 - 20 (px)
  hueRotate: number; // 0 - 360 (deg)
}

export interface DesignLayer {
  id: string;
  name: string;
  kind: 'text' | 'rect' | 'circle' | 'badge' | 'line' | 'image';
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  textColor?: string;
  text?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: 'normal' | 'semibold' | 'bold';
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  doubleStrikethrough?: boolean;
  highlightColor?: string;
  textAlign?: 'left' | 'center' | 'right' | 'justify';
  radius?: number;
  rotation?: number;
  opacity: number;
  imageUrl?: string;
  filters?: DesignPhotoFilters;
}

export interface DesignData {
  preset: '16:9' | '1:1' | 'a4' | 'story' | 'card' | '4:5' | '21:9' | '3:2' | 'custom';
  width: number;
  height: number;
  unit?: 'px' | 'cm' | 'mm';
  customWidth?: number;
  customHeight?: number;
  background: string;
  backgroundGradient?: string;
  layers: DesignLayer[];
}

// 11. VZ Motion (keyframe timeline animation)
export type MotionEasing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'bounce';

export interface MotionTrack {
  id: string;
  name: string;
  shape: 'rect' | 'circle' | 'pill' | 'star' | 'text';
  text?: string;
  color: string;
  size: number;
  easing?: MotionEasing;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  startScale: number;
  endScale: number;
  startRotate: number;
  endRotate: number;
  startRotateX?: number;
  endRotateX?: number;
  startRotateY?: number;
  endRotateY?: number;
  depthZ?: number;
  startOpacity: number;
  endOpacity: number;
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  doubleStrikethrough?: boolean;
  textColor?: string;
  highlightColor?: string;
  align?: 'left' | 'center' | 'right' | 'justify';
}

export interface MotionData {
  durationSec: number;
  fps: number;
  background: string;
  showMotionPath?: boolean;
  enable3D?: boolean;
  tracks: MotionTrack[];
}

// 12. VZ Math
export interface MathBlock {
  id: string;
  label: string;
  expression: string;
  latex?: string;
  note?: string;
  domain?: 'math' | 'physics' | 'chemistry';
}

export interface MathData {
  blocks: MathBlock[];
  plotExpression: string;
  xMin: number;
  xMax: number;
  angleUnit?: 'rad' | 'deg';
  variables?: Record<string, number>;
  latexDraft?: string;
  latexDisplayMode?: 'block' | 'inline';
  notes?: string;
}

// 13. VZ Ekonometrics
export interface EkonometricsRow {
  id: string;
  label: string;
  x: number;
  y: number;
  x2?: number;
  x3?: number;
}

export type EkonometricsModelType =
  | 'ols'
  | 'multiple_ols'
  | 'log_linear'
  | 'timeseries_acf'
  | 'arima_ma';

export interface EkonometricsData {
  xLabel: string;
  x2Label?: string;
  x3Label?: string;
  yLabel: string;
  notes: string;
  modelType?: EkonometricsModelType;
  forecastSteps?: number;
  maWindow?: number;
  rows: EkonometricsRow[];
}

// 14. VZ Metrics
export interface MetricsPoint {
  date: string;
  views: number;
  visitors: number;
  ugcReads: number;
}

export interface MetricsPageStat {
  slug: string;
  title: string;
  docType: DeskDocType;
  views: number;
  avgDurationSec: number;
}

export interface MetricsConnector {
  platform: 'vz_builder' | 'vz_business' | 'vz_goblog';
  siteUrl: string;
  connected: boolean;
  lastSyncedAt?: string;
}

export type MetricsChartType =
  | 'bar'
  | 'horizontal_bar'
  | 'line'
  | 'area'
  | 'pie'
  | 'scatter'
  | 'stacked_bar'
  | 'radar';

export type MetricsColorPalette = 'ocean' | 'emerald' | 'amber' | 'sunset' | 'monochrome';

export interface MetricsChartConfig {
  chartType: MetricsChartType;
  chartTitle?: string;
  xAxisLabel?: string;
  yAxisLabel?: string;
  seriesLabels?: {
    views: string;
    visitors: string;
    ugcReads: string;
  };
  palette?: MetricsColorPalette;
  showValues?: boolean;
  showLegend?: boolean;
  showGrid?: boolean;
  activeMetricKey?: 'views' | 'visitors' | 'ugcReads' | 'all';
}

export interface MetricsDashboardWidget {
  id: string;
  title: string;
  sourceDocId?: string;
  chartType: MetricsChartType;
  palette: MetricsColorPalette;
  colSpan: 4 | 6 | 8 | 12;
  rowSpan: 1 | 2 | 3;
  showValues?: boolean;
  showLegend?: boolean;
  showGrid?: boolean;
}

export interface MetricsData {
  siteDomain: string;
  period: '7d' | '30d' | '90d';
  series: MetricsPoint[];
  topPages: MetricsPageStat[];
  referrers: { source: string; count: number }[];
  connectors?: MetricsConnector[];
  linkedSheetDocId?: string;
  chartConfig?: MetricsChartConfig;
  dashboardWidgets?: MetricsDashboardWidget[];
  notes?: string;
}

// 15. VZ Chat
export interface ChatMediaAttachment {
  id: string;
  assetId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  r2Key?: string;
  url?: string;
  remoteUrl?: string;
  dataUrl?: string;
  previewDataUrl?: string;
  ownerEmail?: string;
  ownerName?: string;
}

export interface ChatMessageSharedFrom {
  channelId: string;
  channelName: string;
  originalMessageId: string;
  originalSenderName: string;
  originalSenderEmail: string;
  originalSentAt: string;
  sharedByName: string;
  sharedByEmail: string;
  comment?: string;
}

export type ChatNotificationTriggerMode = 'all' | 'mentions' | 'muted';

export type ChatChannelNotificationRule = 'default' | ChatNotificationTriggerMode;

export interface ChatUserNotificationSettings {
  /** Strictly false by default: never prompts for browser notification permission until explicitly toggled */
  enabled: boolean;
  /** Default room trigger mode when enabled */
  triggerMode: ChatNotificationTriggerMode;
  /** Browser/OS Web Notification API opt-in (only requests permission on direct user click) */
  browserNotifications: boolean;
  /** Short Web Audio API notification chime */
  soundEnabled: boolean;
  /** Unread message count badge on channel rail */
  unreadBadgeEnabled: boolean;
  /** Privacy mode: hides message body & sender details in desktop/lockscreen pop-up */
  hideMessagePreview: boolean;
  /** Per-channel trigger overrides */
  channelRules: Record<string, ChatChannelNotificationRule>;
  updatedAt: string;
}

export type ChatRoleTier = 'owner' | 'room_admin' | 'channel_admin' | 'member';

export type ChatMassMentionPolicy = 'all_members' | 'admins_only';

export type ChatChannelMassMentionRule = 'default' | ChatMassMentionPolicy;

export interface ChatRbacPolicy {
  /** Room-wide admins (WhatsApp Community Admin / Discord Server Admin / MS Teams Owner) */
  roomAdminEmails: string[];
  /** Per-channel admins (WhatsApp Group Admin / Discord Channel Mod / MS Teams Channel Moderator) */
  channelAdminEmailsByChannel: Record<string, string[]>;
  /** Default room policy for @semua / @all / @everyone / @here / @channel */
  massMentionPolicy: ChatMassMentionPolicy;
  /** Optional per-channel overrides for mass-mention permission */
  channelMassMentionPolicy: Record<string, ChatChannelMassMentionRule>;
  updatedAt?: string;
}

export interface ChatMessage {
  id: string;
  senderName: string;
  senderEmail: string;
  text: string;
  sentAt: string;
  attachedDocId?: string;
  /** Image or file attachments stored in sender's /assets (R2 content-addressed) */
  attachments?: ChatMediaAttachment[];
  /** Intra-room cross-channel forwarded/shared message metadata */
  sharedFrom?: ChatMessageSharedFrom;
  /** Zero-zombie deletion metadata: original text/attachments are permanently scrubbed */
  isDeleted?: boolean;
  deletedByRole?: 'creator' | 'room_admin' | 'channel_admin' | 'sender';
  deletedAt?: string;
  /** Flat unbubbled system notice row (e.g. "Log/riwayat pesan telah dihapus") */
  isSystemNotice?: boolean;
  systemNoticeType?: 'history_cleared' | 'welcome' | 'info';
}

export interface ChatChannel {
  id: string;
  name: string;
  topic: string;
  messages: ChatMessage[];
}

export interface ChatData {
  channels: ChatChannel[];
  /** DB-synced per-user notification preferences (keyed by normalized user email or sub) */
  notificationSettingsByUser?: Record<string, ChatUserNotificationSettings>;
  /** Hierarchical Room Admin & Channel Admin RBAC + @semua/@all/@here mass-mention policy */
  rbacPolicy?: ChatRbacPolicy;
  /** Runtime server-computed hint when viewer only has access to specific channels */
  scopedAccess?: {
    isChannelRestricted: boolean;
    allowedChannelIds: string[];
    channelRoles: Record<string, ChatChannelPermission>;
    canShareChannels: boolean;
  };
}

// 16. VZ Groups (Non-Chat Team & Access Directory)
export type TeamGroupStatus = 'active' | 'archived';

export interface TeamGroupMember {
  email: string;
  name: string;
  role: ShareRole;
  /** Optional custom organizational title (e.g., Ketua Tim, Reviewer, Bendahara) */
  customTitle?: string;
  addedAt?: string;
}

export interface TeamGroup {
  id: string;
  name: string;
  handle: string;
  description: string;
  defaultRole: ShareRole;
  department?: string;
  status?: TeamGroupStatus;
  /** Optional maximum member capacity (null/undefined = unlimited) */
  maxMembers?: number | null;
  rules?: string;
  members: TeamGroupMember[];
}

export interface GroupsData {
  groups: TeamGroup[];
}

// 17. VZ Contacts (2 Modes: Compact VZ Ecosystem & Full Standard vCard .vcf)
export type ContactsViewMode = 'compact_vz' | 'full_vcard';

export type ContactGender = '' | 'male' | 'female' | 'non_binary' | 'other' | 'prefer_not_to_say';

export interface ContactEntry {
  id: string;
  name: string;
  ssoEmail: string;
  imyMail?: string;
  org: string;
  role: string;
  phone?: string;
  groupTag: string;
  // Full standard vCard 3.0 / 4.0 fields (all AES-256-GCM encrypted at rest!)
  nickname?: string;
  workPhone?: string;
  personalEmail?: string;
  department?: string;
  birthday?: string; // YYYY-MM-DD
  gender?: ContactGender;
  addressStreet?: string;
  addressCity?: string;
  addressRegion?: string;
  addressPostalCode?: string;
  addressCountry?: string;
  website?: string;
  notes?: string;
}

export interface ContactsData {
  viewMode?: ContactsViewMode;
  contacts: ContactEntry[];
}

export type ActivityActionType = 'created' | 'edited' | 'renamed' | 'sharing' | 'snapshot';

export interface DocumentActivityEntry {
  id: string;
  action: ActivityActionType;
  summary: string;
  detail?: string;
  actorName: string;
  actorEmail?: string;
  actorColor: string;
  version: number;
  timestamp: string;
  cowRevId?: string;
}

export type ShortcutCategory = 'document' | 'navigation' | 'tools';

export type ShortcutActionId =
  | 'create_new'
  | 'save_snapshot'
  | 'open_share'
  | 'toggle_activity'
  | 'toggle_ai'
  | 'view_home'
  | 'view_suite'
  | 'view_ecosystem'
  | 'view_ugc'
  | 'view_vault'
  | 'focus_search'
  | 'open_vault_modal'
  | 'open_shortcuts';

// ============================================================================
// Rich Office, Page Layout, Cover, Citation (Mendeley / cite.vz.gay) & Mailings
// ============================================================================
export type DocPaperSize = 'a3' | 'a4' | 'a5' | 'b5' | 'letter' | 'legal' | 'f4' | 'custom';
export type DocPageOrientation = 'portrait' | 'landscape';
export type DocMarginPreset = 'normal' | 'narrow' | 'wide' | 'custom';
export type DocPageNumberPosition =
  | 'none'
  | 'bottom-right'
  | 'bottom-center'
  | 'bottom-left'
  | 'top-right'
  | 'top-center'
  | 'top-left';
export type DocPageNumberFormat =
  | 'number'
  | 'page_x_of_y'
  | 'x_slash_y'
  | 'roman'
  | 'dash_x_dash'
  | 'alpha';
export type DocPrintPlacement = 'none' | 'header' | 'footer';
export type DocEditorMode = 'clean' | 'markdown';
export type DocProfileMode = 'flexi' | 'fixed_md' | 'fixed_complex';
export type DocSpellCheckLang =
  | 'id'
  | 'en'
  | 'ja'
  | 'es'
  | 'fr'
  | 'de'
  | 'zh'
  | 'ko'
  | 'ar'
  | 'jv'
  | 'su'
  | 'hi';
export type DocBulletStyle = 'disc' | 'arrow' | 'square' | 'triangle' | 'check' | 'diamond';
export type DocNumberingStyle = 'decimal' | 'lower-alpha' | 'upper-alpha' | 'lower-roman' | 'upper-roman';
export type DocBorderStyle = 'solid' | 'dashed' | 'dotted' | 'double';

export type MeasurementUnit = 'cm' | 'mm' | 'in';

export interface DocCustomMarginsMm {
  top: number;
  bottom: number;
  left: number;
  right: number;
  unit?: MeasurementUnit | 'px';
}

export interface DocReviewComment {
  id: string;
  quote?: string;
  selectedQuote?: string;
  comment?: string;
  body?: string;
  authorName: string;
  authorEmail?: string;
  createdAt: string;
  resolved?: boolean;
}

export interface DocPageLayoutConfig {
  paperSize: DocPaperSize;
  customWidthMm?: number;
  customHeightMm?: number;
  orientation: DocPageOrientation;
  margins: DocMarginPreset;
  customMarginsMm?: DocCustomMarginsMm;
  columns: 1 | 2 | 3;
  columnGapMm?: number;
  pageNumberPosition: DocPageNumberPosition;
  pageNumberFormat: DocPageNumberFormat;
  headerText: string;
  footerText: string;
  printTitlePlacement?: DocPrintPlacement;
  printPageNumPlacement?: DocPrintPlacement;
  lineSpacing?: '1.0' | '1.15' | '1.5' | '2.0';
  letterSpacingPx?: number;
  letterSpacingEm?: number;
  paragraphSpacingPt?: number;
  paragraphSpacingPx?: number;
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  spacingUnit?: 'px' | 'mm' | 'cm' | 'pt';
  fontFamily?: string;
  fontSizePt?: number;
  textColor?: string;
  highlightColor?: string;
  pageBgColor?: string;
  textAlign?: 'left' | 'center' | 'right' | 'justify';
  preferenceScope?: 'active' | 'default' | 'document' | 'global';
  editorMode?: DocEditorMode;
  docProfile?: DocProfileMode;
  autoMarkdownTagging?: boolean;
  watermarkText?: string;
  showRuler?: boolean;
  measurementUnit?: MeasurementUnit;
  showCosmeticGridlines?: boolean;
  showGridlines?: boolean;
  firstLineIndentMm?: number;
  leftIndentMm?: number;
  rightIndentMm?: number;
  ribbonCollapsed?: boolean;
  multiPageGridCols?: 1 | 2 | 4 | 6 | 8;
  spellCheckEnabled?: boolean;
  spellCheckLang?: DocSpellCheckLang;
  bulletStyle?: DocBulletStyle;
  numberingStyle?: DocNumberingStyle;
  tableBorderWidthPx?: number;
  tableBorderStyle?: DocBorderStyle;
}

export type DocCoverStyle = 'academic' | 'executive' | 'minimal';

export interface DocCoverPageConfig {
  enabled: boolean;
  title: string;
  subtitle: string;
  author: string;
  institution: string;
  date: string;
  accentColor: string;
  style: DocCoverStyle;
}

export type CitationStyleId =
  | 'apa'
  | 'apa7'
  | 'ieee'
  | 'harvard'
  | 'chicago'
  | 'mla9'
  | 'vancouver'
  | 'turabian'
  | 'nature'
  | 'bibtex_latex';
export type CitationStyle = CitationStyleId;
export type CitationSourceKind = 'journal' | 'conference' | 'book' | 'thesis' | 'webpage';

export interface CitationItem {
  id: string;
  bibtexKey: string;
  kind: CitationSourceKind;
  title: string;
  authors: string[];
  year: string;
  venue: string;
  volume?: string;
  issue?: string;
  pages?: string;
  doi?: string;
  url?: string;
  mendeleyId?: string;
}

export interface DocCitationsConfig {
  style: CitationStyleId;
  autoAppendBibliography: boolean;
  items: CitationItem[];
}

export interface DocMailMergeConfig {
  enabled: boolean;
  fields: string[];
  recipients: Record<string, string>[];
  activeRecipientIndex: number;
}

export interface DocRichSettings {
  pageLayout?: DocPageLayoutConfig;
  coverPage?: DocCoverPageConfig;
  citations?: DocCitationsConfig;
  mailMerge?: DocMailMergeConfig;
  reviewComments?: DocReviewComment[];
}

export type DocumentStorageTier = 'd1_inline' | 'd1_chunked' | 'r2_offload';

export interface DocumentStorageMeta {
  tier: DocumentStorageTier;
  rawBytes: number;
  storedBytes: number;
  compressed: boolean;
  chunkCount?: number;
  r2Key?: string;
  sha256?: string;
  canonicalPayloadSha256?: string;
  lastActiveEditAt?: string;
  offloadedAt?: string;
  totalFormResponses?: number;
  embeddedMediaCount?: number;
}

export interface DeskDocument {
  id: string;
  type: DeskDocType;
  title: string;
  folder: string;
  tags?: string[];
  starred: boolean;
  version: number;
  ownerSub?: string;
  ownerName: string;
  ownerEmail: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
  purgeAt?: string;
  sharedBucketId?: string;
  isShortcutToDocId?: string;
  shortcutSourceOwner?: string;
  commEncrypted?: boolean;
  storageMeta?: DocumentStorageMeta;
  payloadHydrated?: boolean;
  isLocalReadOnlyPreview?: boolean;
  moderation?: DocumentModerationMeta;
  sharing: SharePolicy;
  publicComments?: DocumentPublicComment[];
  activityLog?: DocumentActivityEntry[];
  // Content payloads (one active per doc type)
  docContent?: string;
  docSettings?: DocRichSettings;
  sheetData?: SheetData;
  presentationData?: PresentationData;
  flowchartData?: FlowchartData;
  formData?: FormDataModel;
  diaryData?: DiaryData;
  pressData?: PressData;
  drawData?: DrawData;
  craftData?: CraftData;
  designData?: DesignData;
  motionData?: MotionData;
  mathData?: MathData;
  ekonometricsData?: EkonometricsData;
  metricsData?: MetricsData;
  chatData?: ChatData;
  groupsData?: GroupsData;
  contactsData?: ContactsData;
}

export interface CollaboratorPresence {
  clientId: string;
  sub?: string;
  name: string;
  email: string;
  color: string;
  role?: 'owner' | 'editor' | 'viewer' | 'guest';
  sessionCount?: number;
  connectedAt?: number;
  activeCell?: string;
  activeSlide?: number;
  activeNodeId?: string;
  cursorLine?: number;
  lastSeen: number;
}

export interface AuthUser {
  id: string;
  sub?: string;
  legacyAuth0Sub?: string;
  name: string;
  email: string;
  vzMail?: string;
  username?: string;
  provider: 'vzaccounts' | 'workspace' | 'auth0';
  color: string;
  picture?: string;
}

export interface Auth0PublicConfig {
  configured: boolean;
  issuer?: string;
  domain: string;
  clientId: string;
  audience: string;
  callbackUrl: string;
  appUrl: string;
  myAccountUrl?: string;
  ugcCanonicalHost: string;
  ugcAliasHost: string;
  accountPortalStatus: 'local-panel' | 'external';
}

export type VzDeskGroupId =
  | 'documents_publishing'
  | 'visual_3d'
  | 'analytics_math'
  | 'communication';

export interface VzDeskSuiteApp {
  id: string;
  docType: DeskDocType;
  domain: string;
  group: VzDeskGroupId;
  iconName: string;
  name: { id: string; en: string };
  reference: { id: string; en: string };
  description: { id: string; en: string };
  formatNote: { id: string; en: string };
}

export type HostRouteMode = 'hub' | 'app' | 'ugc' | 'unlisted' | 'cite' | 'data' | 'anf';

export interface HostContext {
  mode: HostRouteMode;
  hostname: string;
  appType?: DeskDocType;
  slug?: string;
  shareToken?: string;
  isAliasHost: boolean;
  canonicalHost: string;
  simulatedHost?: string;
}

export interface CloudAnfBackupItem {
  id: string;
  fileName: string;
  vzDocType: DeskDocType;
  vzDocTitle: string;
  mode: 'standard' | 'polyglot';
  sizeBytes: number;
  createdAt: string;
}

export type EcosystemDataSource = 'service-binding' | 'd1-binding' | 'api-proxy' | 'local-preview';

export interface EcosystemShortlink {
  slug: string;
  targetUrl: string;
  title?: string;
  clicks: number;
  createdAt: string;
  shortUrl: string;
}

export interface EcosystemFileRecord {
  hash: string;
  name: string;
  size: number;
  url: string;
  sourceType: string;
  profileLabel?: string;
  createdAt: string;
}

export interface EcosystemMailPacket {
  id: string;
  from: string;
  to: string;
  subject: string;
  snippet: string;
  receivedAt: string;
  ttlHours: number;
}

export interface EcosystemSyncResponse<T> {
  service: 'mail' | 'links' | 'files';
  source: EcosystemDataSource;
  liveHost: string;
  synced: boolean;
  note?: string;
  items: T[];
}

export interface TransferOwnershipPayload {
  targetEmail: string;
  targetName?: string;
  keepPreviousOwnerAsEditor?: boolean;
}

export type ExportCategory =
  | 'pdf'
  | 'office'
  | 'vz_native'
  | 'media_3d'
  | 'citation'
  | 'vault_anf'
  | 'log_archive'
  | 'other';

export type UnifiedLogDomain =
  | 'export'
  | 'document_activity'
  | 'forms'
  | 'chat'
  | 'vault_anf'
  | 'moderation'
  | 'citation'
  | 'workspace_assets'
  | 'ecosystem';

export type CowStorageStrategy =
  | 'cow_delta'
  | 'cow_keyframe'
  | 'cow_symlink'
  | 'append_only'
  | 'metadata_only';

export type CowDeltaOp =
  | { op: 'set'; path: string[]; value: unknown }
  | { op: 'del'; path: string[] };

export interface LogMasterRecord {
  masterId: string;
  entityType:
    | 'document'
    | 'citation'
    | 'vault'
    | 'bucket'
    | 'asset'
    | 'font'
    | 'moderation'
    | 'ecosystem';
  entityId: string;
  docType?: DeskDocType;
  ownerSub: string;
  title: string;
  latestRevId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CowMasterBlobRecord {
  blobHash: string;
  ownerSub: string;
  encoding: 'json';
  payloadText: string;
  byteSize: number;
  refCount: number;
  storageTier?: 'd1_hot' | 'r2_gzip';
  archiveKey?: string;
  compressedBytes?: number;
  createdAt: string;
}

export interface CowRevisionDeltaRecord {
  revId: string;
  masterId: string;
  docId: string;
  version: number;
  baseBlobHash: string;
  parentRevId?: string | null;
  chainDepth: number;
  strategy: CowStorageStrategy;
  deltaJson: string;
  changedKeys: string[];
  deltaBytes: number;
  logicalFullBytes: number;
  actorSub: string;
  actorName: string;
  actionCode?: string;
  summaryLabel: string;
  isNamedSnapshot?: boolean;
  snapshotNote?: string;
  sessionStartedAt?: string;
  storageTier?: 'd1_hot' | 'r2_gzip';
  archiveKey?: string;
  compressedBytes?: number;
  createdAt: string;
}

export interface ChatMessageEventRecord {
  id: string;
  documentId: string;
  channelId: string;
  channelName: string;
  seqId: number;
  senderSub?: string;
  senderName: string;
  senderEmail: string;
  messageText: string;
  createdAt: string;
}

export interface UnifiedAuditLogEvent {
  id: string;
  masterId: string;
  ownerSub: string;
  domain: UnifiedLogDomain;
  actionCode: string;
  storageStrategy: CowStorageStrategy;
  entityId?: string;
  docType?: DeskDocType;
  title: string;
  category?: ExportCategory;
  format?: string;
  fileName?: string;
  mimeType?: string;
  sizeBytes?: number;
  deltaBytes?: number;
  logicalFullBytes?: number;
  cowRevId?: string;
  recordCount?: number;
  summaryNote?: string;
  metaDelta?: Record<string, unknown>;
  actorSub?: string;
  actorName: string;
  actorEmail?: string;
  createdAt: string;
  syncStatus?: 'synced' | 'queued_offline';
}

export interface UnifiedLogStorageStats {
  totalEvents: number;
  totalCowRevisions: number;
  totalAppendOnlyEvents: number;
  uniqueMasterBlobs: number;
  cowStoredBytes: number;
  cowLogicalBytes: number;
  savedBytes: number;
  savedPercent: number;
}

export interface ExportHistoryEntry {
  id: string;
  docId: string;
  docTitle: string;
  docType: DeskDocType;
  fileName: string;
  category?: ExportCategory;
  format?: string;
  mimeType?: string;
  sizeBytes?: number;
  sourceFeature?: UnifiedLogDomain;
  storageStrategy?: CowStorageStrategy;
  cowRevId?: string;
  recordCount?: number;
  summaryNote?: string;
  pageCount: number;
  templateId: PdfTemplateId;
  paperSize: string;
  orientation: 'portrait' | 'landscape';
  watermarkText?: string;
  exportedAt: string;
  /** Saved PrintExportOptions snapshot for exact 1-click re-download */
  printOptions: Record<string, unknown>;
  /** Optional compact snapshot fallback if original doc is later deleted or archived */
  docSnapshot?: DeskDocument;
  syncStatus?: 'synced' | 'queued_offline';
}

