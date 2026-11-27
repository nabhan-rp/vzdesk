import React, { useMemo, useState } from 'react';
import { Smile, Omega, Search, X } from 'lucide-react';

interface EmojiEntry {
  char: string;
  name: string;
  shortcuts: string[];
  category: 'smileys' | 'gestures' | 'objects' | 'nature';
}

const EMOJI_CATALOG: EmojiEntry[] = [
  { char: '😊', name: 'senyum bahagia smile', shortcuts: [':)', ':-)', '^_^'], category: 'smileys' },
  { char: '😄', name: 'tertawa senang grin', shortcuts: [':D', ':-D'], category: 'smileys' },
  { char: '😂', name: 'ngakak ketawa joy', shortcuts: [":')", 'xD', 'XD'], category: 'smileys' },
  { char: '😉', name: 'kedip wink', shortcuts: [';)', ';-)'], category: 'smileys' },
  { char: '😍', name: 'cinta love mata hati', shortcuts: ['<3', ':love:'], category: 'smileys' },
  { char: '🥰', name: 'sayang hangat', shortcuts: [':3'], category: 'smileys' },
  { char: '😎', name: 'keren cool kacamata', shortcuts: ['B)', '8)'], category: 'smileys' },
  { char: '🤔', name: 'berpikir hmm think', shortcuts: [':hmm:', ':/'], category: 'smileys' },
  { char: '😢', name: 'sedih menangis sad', shortcuts: [':(', ':-('], category: 'smileys' },
  { char: '😮', name: 'kaget wow terkejut', shortcuts: [':o', ':O'], category: 'smileys' },
  { char: '😜', name: 'melet bercanda', shortcuts: [':p', ':P', ';p'], category: 'smileys' },
  { char: '🥳', name: 'pesta selamat party', shortcuts: [':party:'], category: 'smileys' },
  { char: '👍', name: 'jempol bagus oke setuju', shortcuts: ['(y)', '+1'], category: 'gestures' },
  { char: '👎', name: 'tidak setuju', shortcuts: ['(n)', '-1'], category: 'gestures' },
  { char: '🙏', name: 'terima kasih mohon', shortcuts: [':thanks:', ':pray:'], category: 'gestures' },
  { char: '👏', name: 'tepuk tangan hebat', shortcuts: [':clap:'], category: 'gestures' },
  { char: '🎉', name: 'selebrasi sukses', shortcuts: [':tada:'], category: 'gestures' },
  { char: '🔥', name: 'api keren panas fire', shortcuts: [':fire:'], category: 'nature' },
  { char: '✨', name: 'kilau bintang baru', shortcuts: [':sparkle:'], category: 'nature' },
  { char: '💡', name: 'ide lampu pintar', shortcuts: [':idea:'], category: 'objects' },
  { char: '📌', name: 'pin catatan penting', shortcuts: [':pin:'], category: 'objects' },
  { char: '📄', name: 'dokumen berkas', shortcuts: [':doc:'], category: 'objects' },
  { char: '📊', name: 'grafik data statistik', shortcuts: [':chart:'], category: 'objects' },
  { char: '✅', name: 'centang selesai benar', shortcuts: [':ok:', '[x]'], category: 'objects' },
  { char: '⚠️', name: 'peringatan hati-hati', shortcuts: [':warn:'], category: 'objects' },
  { char: '❌', name: 'silang salah batal', shortcuts: [':x:'], category: 'objects' },
  { char: '🚀', name: 'roket rilis cepat', shortcuts: [':rocket:'], category: 'objects' },
  { char: '🎓', name: 'wisuda akademik kampus', shortcuts: [':grad:'], category: 'objects' },
  { char: '🌿', name: 'daun alam flora', shortcuts: [':leaf:'], category: 'nature' },
  { char: '🌍', name: 'bumi dunia global', shortcuts: [':earth:'], category: 'nature' },
  { char: '❤️', name: 'hati merah cinta', shortcuts: ['<3', ':heart:'], category: 'smileys' },
  { char: '⭐', name: 'bintang favorit', shortcuts: [':star:'], category: 'nature' },
];

const SYMBOL_GROUPS: { id: string; label: string; chars: string[] }[] = [
  {
    id: 'math',
    label: 'Matematika',
    chars: ['±', '×', '÷', '≠', '≈', '≤', '≥', '∞', '√', '∑', '∏', '∫', '∂', '∇', '∈', '∉', '⊂', '∪', '∩', '∀', '∃', '∴', '∵', '°'],
  },
  {
    id: 'greek',
    label: 'Yunani',
    chars: ['α', 'β', 'γ', 'δ', 'ε', 'ζ', 'η', 'θ', 'λ', 'μ', 'π', 'ρ', 'σ', 'τ', 'φ', 'χ', 'ψ', 'ω', 'Δ', 'Θ', 'Λ', 'Σ', 'Φ', 'Ω'],
  },
  {
    id: 'arrows',
    label: 'Panah & Alur',
    chars: ['←', '→', '↑', '↓', '↔', '↕', '⇐', '⇒', '⇔', '➜', '➤', '↺', '↻', '↳', '↵', '➔'],
  },
  {
    id: 'currency_legal',
    label: 'Mata Uang & Hukum',
    chars: ['Rp', '$', '€', '£', '¥', '₩', '¢', '©', '®', '™', '§', '¶', '†', '‡', '‰', '№'],
  },
  {
    id: 'ascii_box',
    label: 'ASCII & Tipografi',
    chars: ['—', '–', '•', '·', '…', '«', '»', '“', '”', '‘', '’', '□', '■', '◆', '★', '☆', '✓', '✗', '│', '─', '┌', '┐', '└', '┘'],
  },
];

interface EmojiSymbolPickerProps {
  onInsert: (text: string) => void;
  initialTab?: 'emoji' | 'symbol';
  buttonLabel?: string;
}

export const EmojiSymbolPicker: React.FC<EmojiSymbolPickerProps> = ({
  onInsert,
  initialTab = 'emoji',
  buttonLabel,
}) => {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<'emoji' | 'symbol'>(initialTab);
  const [query, setQuery] = useState('');
  const [activeSymGroup, setActiveSymGroup] = useState('math');

  const filteredEmojis = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return EMOJI_CATALOG;
    return EMOJI_CATALOG.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.shortcuts.some((s) => s.toLowerCase().includes(q)) ||
        e.char === q
    );
  }, [query]);

  const currentSymbols = useMemo(() => {
    const grp = SYMBOL_GROUPS.find((g) => g.id === activeSymGroup) || SYMBOL_GROUPS[0];
    return grp.chars;
  }, [activeSymGroup]);

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => {
          setTab(initialTab);
          setOpen((v) => !v);
        }}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
        title={initialTab === 'emoji' ? 'Sisipkan Emoji (ketik :) atau :D)' : 'Sisipkan Simbol ASCII & Unicode'}
      >
        {initialTab === 'emoji' ? <Smile className="w-3.5 h-3.5 text-amber-500" /> : <Omega className="w-3.5 h-3.5 text-indigo-500" />}
        <span>{buttonLabel || (initialTab === 'emoji' ? 'Emoji' : 'Simbol')}</span>
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-1.5 z-50 w-80 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setTab('emoji')}
                className={`px-2.5 py-1 rounded-md ${
                  tab === 'emoji'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Emoji
              </button>
              <button
                type="button"
                onClick={() => setTab('symbol')}
                className={`px-2.5 py-1 rounded-md ${
                  tab === 'symbol'
                    ? 'bg-white dark:bg-slate-900 text-blue-600 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Simbol & ASCII
              </button>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Tutup panel emoji dan simbol"
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {tab === 'emoji' ? (
            <>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari nama atau pintasan: :)  :D  <3  (y)"
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div className="grid grid-cols-8 gap-1 max-h-48 overflow-y-auto pr-1">
                {filteredEmojis.map((item) => (
                  <button
                    key={item.char + item.name}
                    type="button"
                    title={`${item.name} (${item.shortcuts.join(' ')})`}
                    onClick={() => {
                      onInsert(item.char);
                      setOpen(false);
                    }}
                    className="h-8 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-lg flex items-center justify-center transition-transform hover:scale-110"
                  >
                    {item.char}
                  </button>
                ))}
                {filteredEmojis.length === 0 && (
                  <div className="col-span-8 py-4 text-center text-xs text-slate-400">
                    Tidak ada emoji yang cocok.
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap gap-1">
                {SYMBOL_GROUPS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setActiveSymGroup(g.id)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                      activeSymGroup === g.id
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-8 gap-1 max-h-48 overflow-y-auto">
                {currentSymbols.map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => {
                      onInsert(sym);
                      setOpen(false);
                    }}
                    className="h-8 rounded-lg border border-slate-100 dark:border-slate-800 hover:bg-blue-50 dark:hover:bg-slate-800 text-sm font-mono flex items-center justify-center"
                  >
                    {sym}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
