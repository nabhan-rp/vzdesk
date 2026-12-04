import React, { useEffect, useState } from 'react';
import {
  FolderOpen,
  Image as ImageIcon,
  Layout,
  Palette,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  FormDataModel,
  FormSettingsConfig,
  FormSurfaceMode,
  FormThemeConfig,
  FormVisualizationMode,
} from '../../types/desk';
import {
  FORM_ART_PRESETS,
  FORM_SYSTEM_PICTURES,
  FORM_TEXTURE_PRESETS,
  normalizeFormSettings,
  normalizeFormTheme,
} from '../../utils/formEngine';

interface WorkspaceAssetItem {
  id: string;
  fileName: string;
  mimeType: string;
  url: string;
}

interface FormStylePanelProps {
  form: FormDataModel;
  lang: 'id' | 'en';
  onUpdateTheme: (patch: Partial<FormThemeConfig>) => void;
  onUpdateSettings: (patch: Partial<FormSettingsConfig>) => void;
}

const ACCENT_SWATCHES = [
  '#2563eb',
  '#0f766e',
  '#4f46e5',
  '#dc2626',
  '#d97706',
  '#059669',
  '#7c3aed',
  '#0f172a',
];

const BG_SWATCHES = [
  '#f8fafc',
  '#eff6ff',
  '#f0fdf4',
  '#fffbeb',
  '#fef2f2',
  '#f5f3ff',
  '#f1f5f9',
  '#1e293b',
];

const FONT_OPTIONS = [
  { label: 'Inter / Sans', value: 'Inter, system-ui, sans-serif' },
  { label: 'Plus Jakarta Sans', value: '"Plus Jakarta Sans", system-ui, sans-serif' },
  { label: 'Georgia / Serif', value: 'Georgia, Cambria, serif' },
  { label: 'JetBrains Mono', value: '"JetBrains Mono", ui-monospace, monospace' },
];

export const FormStylePanel: React.FC<FormStylePanelProps> = ({
  form,
  lang,
  onUpdateTheme,
  onUpdateSettings,
}) => {
  const theme = normalizeFormTheme(form);
  const settings = normalizeFormSettings(form);

  const [surfaceTab, setSurfaceTab] = useState<'header' | 'background' | 'footer'>('header');
  const [workspaceAssets, setWorkspaceAssets] = useState<WorkspaceAssetItem[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [assetsLoaded, setAssetsLoaded] = useState(false);

  const loadWorkspaceAssets = async () => {
    if (assetsLoaded || assetsLoading) return;
    setAssetsLoading(true);
    try {
      const res = await fetch('/api/assets');
      if (res.ok) {
        const data = (await res.json()) as {
          assets?: Array<{ id: string; fileName?: string; name?: string; mimeType?: string; url?: string }>;
        };
        const images = (data.assets || [])
          .filter((a) => (a.mimeType || '').startsWith('image/'))
          .map((a) => ({
            id: a.id,
            fileName: a.fileName || a.name || a.id,
            mimeType: a.mimeType || 'image/png',
            url: a.url || `/api/assets/${encodeURIComponent(a.id)}`,
          }));
        setWorkspaceAssets(images);
      }
    } catch {
      // Ignore offline/unauthenticated asset fetch
    } finally {
      setAssetsLoading(false);
      setAssetsLoaded(true);
    }
  };

  useEffect(() => {
    const activeMode =
      surfaceTab === 'header'
        ? theme.headerMode
        : surfaceTab === 'footer'
          ? theme.footerMode
          : theme.bgMode;
    if (activeMode === 'image') {
      void loadWorkspaceAssets();
    }
  }, [surfaceTab, theme.headerMode, theme.footerMode, theme.bgMode]);

  const handleUploadLocalImage = (file: File | null, target: 'header' | 'background' | 'footer') => {
    if (!file || !file.type.startsWith('image/')) return;
    if (file.size > 2.5 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      if (target === 'header') {
        onUpdateTheme({ headerMode: 'image', bannerImageUrl: dataUrl });
      } else if (target === 'background') {
        onUpdateTheme({ bgMode: 'image', bgImageUrl: dataUrl });
      } else {
        onUpdateTheme({ footerMode: 'image', footerImageUrl: dataUrl });
      }
    };
    reader.readAsDataURL(file);
  };

  const currentMode: FormSurfaceMode =
    surfaceTab === 'header'
      ? theme.headerMode || 'color'
      : surfaceTab === 'footer'
        ? theme.footerMode || 'none'
        : theme.bgMode || 'color';

  const currentColor =
    surfaceTab === 'header'
      ? theme.headerColor || theme.accentColor
      : surfaceTab === 'footer'
        ? theme.footerColor || '#f1f5f9'
        : theme.bgColor || '#f8fafc';

  const currentArtId =
    surfaceTab === 'header'
      ? theme.headerArtId || 'art_ocean'
      : surfaceTab === 'footer'
        ? theme.footerArtId || 'art_slate'
        : theme.bgArtId || 'art_mist';

  const currentTextureId =
    surfaceTab === 'header'
      ? theme.headerTextureId || 'tex_dots'
      : surfaceTab === 'footer'
        ? theme.footerTextureId || 'tex_grid'
        : theme.bgTextureId || 'tex_grid';

  const currentImageUrl =
    surfaceTab === 'header'
      ? theme.bannerImageUrl || ''
      : surfaceTab === 'footer'
        ? theme.footerImageUrl || ''
        : theme.bgImageUrl || '';

  const setSurfaceMode = (mode: FormSurfaceMode) => {
    if (surfaceTab === 'header' && mode !== 'none') {
      onUpdateTheme({ headerMode: mode });
    } else if (surfaceTab === 'background' && mode !== 'none') {
      onUpdateTheme({ bgMode: mode });
    } else if (surfaceTab === 'footer') {
      onUpdateTheme({ footerMode: mode });
    }
    if (mode === 'image') void loadWorkspaceAssets();
  };

  const setSurfaceColor = (color: string) => {
    if (surfaceTab === 'header') onUpdateTheme({ headerColor: color });
    else if (surfaceTab === 'background') onUpdateTheme({ bgColor: color, backgroundColor: color });
    else onUpdateTheme({ footerColor: color });
  };

  const setSurfaceArt = (artId: string) => {
    if (surfaceTab === 'header') onUpdateTheme({ headerMode: 'art', headerArtId: artId });
    else if (surfaceTab === 'background') onUpdateTheme({ bgMode: 'art', bgArtId: artId });
    else onUpdateTheme({ footerMode: 'art', footerArtId: artId });
  };

  const setSurfaceTexture = (textureId: string) => {
    if (surfaceTab === 'header') onUpdateTheme({ headerMode: 'texture', headerTextureId: textureId });
    else if (surfaceTab === 'background') onUpdateTheme({ bgMode: 'texture', bgTextureId: textureId });
    else onUpdateTheme({ footerMode: 'texture', footerTextureId: textureId });
  };

  const setSurfaceImage = (url: string) => {
    if (surfaceTab === 'header') onUpdateTheme({ headerMode: 'image', bannerImageUrl: url });
    else if (surfaceTab === 'background') onUpdateTheme({ bgMode: 'image', bgImageUrl: url });
    else onUpdateTheme({ footerMode: 'image', footerImageUrl: url });
  };

  const surfaceModeOptions: Array<{ id: FormSurfaceMode; label: string }> = [
    ...(surfaceTab === 'footer' ? [{ id: 'none' as const, label: lang === 'id' ? 'Nonaktif' : 'Off' }] : []),
    { id: 'color', label: lang === 'id' ? 'Warna' : 'Color' },
    { id: 'art', label: lang === 'id' ? 'Seni / Gradien' : 'Art' },
    { id: 'texture', label: lang === 'id' ? 'Tekstur' : 'Texture' },
    { id: 'image', label: lang === 'id' ? 'Gambar' : 'Picture' },
  ];

  const visualizationOptions: Array<{
    id: FormVisualizationMode;
    title: string;
    desc: string;
  }> = [
    {
      id: 'single_page',
      title: lang === 'id' ? 'Satu Halaman' : 'One Page',
      desc: lang === 'id' ? 'Semua pertanyaan tampil berurutan.' : 'All questions on one page.',
    },
    {
      id: 'paged',
      title: lang === 'id' ? 'Multi-Halaman (Break)' : 'Multi-Page Break',
      desc: lang === 'id' ? 'Terpisah di setiap Pemisah Halaman.' : 'Split at Page Break blocks.',
    },
    {
      id: 'one_by_one',
      title: lang === 'id' ? '1:1 Fokus (Typeform)' : '1:1 Focus (Typeform)',
      desc: lang === 'id' ? 'Satu pertanyaan per langkah.' : 'One question at a time.',
    },
    {
      id: 'chat_bubble',
      title: lang === 'id' ? 'Gelembung Chat' : 'Chat Bubble',
      desc:
        lang === 'id'
          ? 'Percakapan interaktif kiri-kanan dengan jeda mengetik.'
          : 'Interactive left-right chat bubbles with typing indicator.',
    },
  ];

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Layout & Visualization Style */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
          <Layout className="w-4 h-4 text-blue-600" />
          <span>{lang === 'id' ? 'Tata Letak & Mode Visualisasi' : 'Layout & Visualization Mode'}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {visualizationOptions.map((opt) => {
            const active = settings.visualizationMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`forms-viz-mode-${opt.id}`}
                onClick={() => onUpdateSettings({ visualizationMode: opt.id })}
                className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 dark:border-blue-500'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{opt.title}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  {opt.desc}
                </div>
              </button>
            );
          })}
        </div>

        {settings.visualizationMode === 'chat_bubble' && (
          <div
            data-testid="forms-chat-bubble-style-config"
            className="rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/25 p-3.5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {lang === 'id'
                    ? 'Jeda Animasi Mengetik Percakapan Chat'
                    : 'Chat Typing Indicator Delay'}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                  {lang === 'id'
                    ? 'Pertanyaan tampil di sisi kiri dan jawaban di sisi kanan. Responden wajib mengirim balasan (minimal "." atau "-" untuk pertanyaan opsional) agar pertanyaan berikutnya muncul.'
                    : 'Questions appear on the left and replies on the right. Respondents must send a reply (at least "." or "-" for optional questions) to reveal the next question.'}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'id' ? 'Mode Durasi Mengetik' : 'Typing Delay Mode'}
                </label>
                <select
                  data-testid="forms-chat-typing-mode-select"
                  value={settings.chatTypingDelayMode}
                  onChange={(e) =>
                    onUpdateSettings({
                      chatTypingDelayMode: e.target.value as FormSettingsConfig['chatTypingDelayMode'],
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
                >
                  <option value="auto">
                    {lang === 'id'
                      ? 'Otomatis (Menyesuaikan panjang teks pertanyaan)'
                      : 'Auto (Scales with question text length)'}
                  </option>
                  <option value="short">
                    {lang === 'id' ? 'Singkat (~0,8 detik)' : 'Short (~0.8 seconds)'}
                  </option>
                  <option value="normal">
                    {lang === 'id' ? 'Normal (~1,5 detik)' : 'Normal (~1.5 seconds)'}
                  </option>
                  <option value="custom">
                    {lang === 'id' ? 'Kustom (Atur milidetik sendiri)' : 'Custom (Set duration)'}
                  </option>
                </select>
              </div>
              {settings.chatTypingDelayMode === 'custom' && (
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    {lang === 'id'
                      ? `Durasi Kustom (${(settings.chatTypingDelayMs / 1000).toFixed(1)} dtk)`
                      : `Custom Duration (${(settings.chatTypingDelayMs / 1000).toFixed(1)}s)`}
                  </label>
                  <input
                    type="number"
                    min={300}
                    max={5000}
                    step={100}
                    data-testid="forms-chat-typing-ms-input"
                    value={settings.chatTypingDelayMs}
                    onChange={(e) =>
                      onUpdateSettings({
                        chatTypingDelayMs: Math.max(
                          300,
                          Math.min(5000, Number(e.target.value) || 1200)
                        ),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {lang === 'id' ? 'Warna Aksen Tombol' : 'Accent Color'}
            </label>
            <div className="flex items-center gap-1.5 flex-wrap">
              {ACCENT_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => onUpdateTheme({ accentColor: hex })}
                  className={`w-6 h-6 rounded-full border-2 transition-transform ${
                    theme.accentColor === hex
                      ? 'border-slate-900 dark:border-white scale-110'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={hex}
                />
              ))}
              <input
                type="color"
                value={theme.accentColor}
                onChange={(e) => onUpdateTheme({ accentColor: e.target.value })}
                className="w-7 h-7 rounded cursor-pointer border border-slate-300 dark:border-slate-700"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {lang === 'id' ? 'Tipografi Formulir' : 'Form Font Family'}
            </label>
            <select
              value={theme.fontFamily || FONT_OPTIONS[0].value}
              onChange={(e) => onUpdateTheme({ fontFamily: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {lang === 'id' ? 'Perataan Judul Header' : 'Header Title Alignment'}
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['left', 'center', 'right'] as const).map((align) => (
                <button
                  key={align}
                  type="button"
                  data-testid={`forms-header-align-${align}`}
                  onClick={() => onUpdateTheme({ headerTitleAlign: align })}
                  className={`px-1.5 py-2 rounded-lg border text-[11px] font-semibold text-center whitespace-nowrap cursor-pointer transition-colors ${
                    (theme.headerTitleAlign || 'left') === align
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  {align === 'left'
                    ? lang === 'id'
                      ? 'Rata Kiri'
                      : 'Left'
                    : align === 'center'
                      ? lang === 'id'
                        ? 'Rata Tengah'
                        : 'Center'
                      : lang === 'id'
                        ? 'Rata Kanan'
                        : 'Right'}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Surface Customizer: Header / Background / Footer */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex-wrap">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
            <Palette className="w-4 h-4 text-blue-600" />
            <span>
              {lang === 'id'
                ? 'Kustomisasi Header, Latar Belakang & Footer'
                : 'Header, Background & Footer Customization'}
            </span>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
            {(
              [
                { id: 'header', label: 'Header' },
                { id: 'background', label: lang === 'id' ? 'Latar Belakang' : 'Background' },
                { id: 'footer', label: 'Footer' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSurfaceTab(t.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                  surfaceTab === t.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* Mode selector for active surface */}
          <div className="flex items-center gap-2 flex-wrap">
            {surfaceModeOptions.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSurfaceMode(m.id)}
                className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                  currentMode === m.id
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Footer custom text input */}
          {surfaceTab === 'footer' && currentMode !== 'none' && (
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {lang === 'id' ? 'Teks Footer Formulir' : 'Footer Text'}
              </label>
              <input
                type="text"
                value={theme.footerText || ''}
                onChange={(e) => onUpdateTheme({ footerText: e.target.value })}
                placeholder={
                  lang === 'id'
                    ? 'Contoh: © 2026 Panitia Acara · Kontak dukungan@organisasi.id'
                    : 'Example: © 2026 Event Committee · Contact support@org.com'
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          {/* Color picker */}
          {(currentMode === 'color' || currentMode === 'texture') && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                {lang === 'id' ? 'Warna Dasar' : 'Base Color'}
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {(surfaceTab === 'header' ? ACCENT_SWATCHES : BG_SWATCHES).map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setSurfaceColor(hex)}
                    className={`w-8 h-8 rounded-lg border-2 transition-transform ${
                      currentColor === hex
                        ? 'border-blue-600 scale-105'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={hex}
                  />
                ))}
                <input
                  type="color"
                  value={currentColor}
                  onChange={(e) => setSurfaceColor(e.target.value)}
                  className="w-9 h-8 rounded cursor-pointer border border-slate-300 dark:border-slate-700"
                />
              </div>
            </div>
          )}

          {/* Art Gradients */}
          {currentMode === 'art' && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {FORM_ART_PRESETS.map((art) => (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => setSurfaceArt(art.id)}
                  className={`rounded-xl overflow-hidden border-2 text-left transition-all ${
                    currentArtId === art.id
                      ? 'border-blue-600 ring-2 ring-blue-500/30'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="h-14 w-full" style={{ backgroundImage: art.gradient }} />
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-950 truncate">
                    {art.name}
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Textures */}
          {currentMode === 'texture' && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {FORM_TEXTURE_PRESETS.map((tex) => (
                <button
                  key={tex.id}
                  type="button"
                  onClick={() => setSurfaceTexture(tex.id)}
                  className={`rounded-xl overflow-hidden border-2 text-left transition-all ${
                    currentTextureId === tex.id
                      ? 'border-blue-600 ring-2 ring-blue-500/30'
                      : 'border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div
                    className="h-14 w-full"
                    style={{
                      backgroundColor: currentColor,
                      backgroundImage: tex.backgroundImage,
                      backgroundSize: tex.backgroundSize,
                    }}
                  />
                  <div className="px-2 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-950 truncate">
                    {tex.name}
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Pictures: User Upload + /assets Gallery + Built-in System Pictures */}
          {currentMode === 'image' && (
            <div className="space-y-4">
              {/* Upload + Direct URL */}
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer hover:bg-blue-700">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{lang === 'id' ? 'Unggah Gambar' : 'Upload Picture'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => {
                      handleUploadLocalImage(e.target.files?.[0] || null, surfaceTab);
                      e.target.value = '';
                    }}
                  />
                </label>
                <input
                  type="url"
                  value={currentImageUrl.startsWith('data:') ? '' : currentImageUrl}
                  onChange={(e) => setSurfaceImage(e.target.value)}
                  placeholder="https://... atau pilih dari galeri di bawah"
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
                />
              </div>

              {/* Built-in System Pictures */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                  <span>{lang === 'id' ? 'Gambar Bawaan Sistem' : 'Built-in System Pictures'}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {FORM_SYSTEM_PICTURES.map((pic) => (
                    <button
                      key={pic.id}
                      type="button"
                      onClick={() => setSurfaceImage(pic.dataUrl)}
                      className={`rounded-xl overflow-hidden border-2 text-left transition-all ${
                        currentImageUrl === pic.dataUrl
                          ? 'border-blue-600 ring-2 ring-blue-500/30'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <img src={pic.dataUrl} alt={pic.name} className="h-16 w-full object-cover" />
                      <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-950 truncate">
                        {pic.name}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* /assets Workspace Gallery */}
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                    <FolderOpen className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{lang === 'id' ? 'Galeri /assets Ruang Kerja' : 'Workspace /assets Gallery'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAssetsLoaded(false);
                      void loadWorkspaceAssets();
                    }}
                    className="text-[11px] font-semibold text-blue-600 hover:underline"
                  >
                    {lang === 'id' ? 'Muat Ulang' : 'Refresh'}
                  </button>
                </div>

                {assetsLoading ? (
                  <div className="text-xs text-slate-400 py-3">
                    {lang === 'id' ? 'Memuat aset gambar...' : 'Loading image assets...'}
                  </div>
                ) : workspaceAssets.length === 0 ? (
                  <div className="flex items-center gap-2 text-xs text-slate-500 py-3 px-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-dashed border-slate-200 dark:border-slate-800">
                    <ImageIcon className="w-4 h-4 shrink-0 text-slate-400" />
                    <span>
                      {lang === 'id'
                        ? 'Belum ada gambar di /assets ruang kerja Anda. Anda dapat mengunggah langsung atau memilih gambar bawaan sistem.'
                        : 'No image assets found in /assets yet. Upload directly or pick a built-in picture above.'}
                    </span>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {workspaceAssets.map((asset) => (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => setSurfaceImage(asset.url)}
                        className={`rounded-xl overflow-hidden border-2 text-left transition-all ${
                          currentImageUrl === asset.url
                            ? 'border-blue-600 ring-2 ring-blue-500/30'
                            : 'border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <img
                          src={asset.url}
                          alt={asset.fileName}
                          className="h-16 w-full object-cover bg-slate-100"
                        />
                        <div className="px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-950 truncate">
                          {asset.fileName}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
