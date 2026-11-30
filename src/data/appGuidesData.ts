/**
 * Structured Help / Guide Data for All 17 VZ Desk Applications + Onboarding Tour Steps
 */
import type { DeskDocType } from '../types/desk';

export interface AppGuideSection {
  title: { id: string; en: string };
  steps: { id: string; en: string }[];
  shortcutTip?: { id: string; en: string };
}

export interface AppHelpGuideEntry {
  docType: DeskDocType;
  appName: string;
  domain: string;
  tagline: { id: string; en: string };
  sections: AppGuideSection[];
}

export const ALL_17_APP_GUIDES: Record<DeskDocType, AppHelpGuideEntry> = {
  docs: {
    docType: 'docs',
    appName: 'VZ Docs',
    domain: 'docs.vz.gay',
    tagline: {
      id: 'Pengolah kata kolaboratif, naskah akademik, tata letak kertas presisi, & pemeriksaan ejaan Hunspell 12 bahasa.',
      en: 'Collaborative word processor, academic manuscript layout, precision paper ruler, & 12-language Hunspell spellcheck.',
    },
    sections: [
      {
        title: { id: '1. Tiga Mode Penyuntingan & Font Per Pilihan Teks', en: '1. Three Editing Modes & Per-Selection Fonts' },
        steps: [
          {
            id: 'Gunakan Kertas Auto-.md (Flexi) untuk menulis langsung di kertas sekaligus mendukung tag Markdown dan format kaya (warna teks, sorotan, font per blok teks, tabel berwarna).',
            en: 'Use Auto-.md Paper (Flexi) to write directly on paper with both Markdown tags and rich formatting (text colors, highlights, per-selection fonts, colored tables).',
          },
          {
            id: 'Sorot kata atau kalimat untuk memunculkan Toolbar Melayang cepat atau ubah font/ukuran/warna hanya pada teks yang dipilih tanpa mengubah seluruh dokumen.',
            en: 'Select words or sentences to trigger the Floating Quick-Format Toolbar or change font/size/color on just the selected text.',
          },
        ],
        shortcutTip: { id: 'Ctrl+B (Tebal), Ctrl+I (Miring), Ctrl+U (Garis Bawah)', en: 'Ctrl+B (Bold), Ctrl+I (Italic), Ctrl+U (Underline)' },
      },
      {
        title: { id: '2. Penggaris Interaktif, Margin Kustom & Multi-Kolom (1–3 Kolom)', en: '2. Interactive Ruler, Custom Margins & 1–3 Columns' },
        steps: [
          {
            id: 'Geser penanda segitiga biru pada Penggaris (Ruler) di atas kertas untuk mengatur indentasi baris pertama, batas kiri, dan batas kanan.',
            en: 'Drag the blue markers on the Horizontal Ruler above the paper to adjust first-line indent, left margin, and right margin.',
          },
          {
            id: 'Buka tab Tata Letak untuk memilih Margin Kustom (atas, bawah, kiri, kanan dalam mm/cm/px), 1/2/3 Kolom Koran, serta Garis Bantu Kertas (Gridlines) non-cetak.',
            en: 'Open the Page Layout tab to set Custom Margins (top, bottom, left, right in mm/cm/px), 1/2/3 Columns, and non-printing Cosmetic Gridlines.',
          },
        ],
      },
      {
        title: { id: '3. Tabel Grid Interaktif, Gambar 8 Titik & Sematkan Grafik Lintas Aplikasi', en: '3. Interactive Table Grid, 8-Handle Images & Cross-App Embeds' },
        steps: [
          {
            id: 'Di tab Sisipkan, arahkan kursor pada Grid Tabel (hingga 20×20) dan pilih ketebalan serta gaya garis (Solid, Putus-putus, Titik, Ganda). Saat kursor berada di dalam tabel, bilah Pengaturan Tabel muncul otomatis.',
            en: 'In the Insert tab, hover over the Table Grid Picker and select border thickness and style. Clicking inside any table reveals the contextual Table Settings bar.',
          },
          {
            id: 'Klik gambar di dalam dokumen untuk menampilkan 8 titik sudut/sisi (ubah ukuran, mode miring/trapesium, distorsi sudut bebas, potong gambar, bingkai, dan sematkan tautan biru yang dapat diklik di PDF).',
            en: 'Click any image in the document to reveal 8 resize/distortion handles, trapezoid/skew mode, crop controls, border styles, and clickable PDF links.',
          },
          {
            id: 'Gunakan tombol "Sematkan Grafik / Diagram Aplikasi Lain" di tab Sisipkan untuk mengambil tabel/diagram dari VZ Metrics, VZ Sheets, VZ Ekonometrics, VZ Flowcharts, VZ Draw, VZ Craft 3D, atau VZ Design.',
            en: 'Use "Embed Cross-App Chart / Diagram" in the Insert tab to pull charts or visuals from VZ Metrics, VZ Sheets, VZ Ekonometrics, VZ Flowcharts, VZ Draw, VZ Craft, or VZ Design.',
          },
        ],
      },
      {
        title: { id: '4. Pemeriksa Ejaan Hunspell 12 Bahasa (.aff + .dic) & Komentar Revisi', en: '4. 12-Language Hunspell Spellcheck (.aff + .dic) & Review Comments' },
        steps: [
          {
            id: 'Aktifkan Ejaan Otomatis atau buka Pemeriksa Ejaan Manual di bilah bawah untuk memeriksa tipografi dalam 12 bahasa (ID, EN, Jawa, Sunda, Jepang, Spanyol, Prancis, Jerman, Mandarin, Korea, Arab, Hindi) berbasis mesin Hunspell LibreOffice/wooorm (.aff + .dic), atau unggah file .dic/.aff/.oxt Anda sendiri.',
            en: 'Enable Auto Spellcheck or open the Manual Spellchecker in the status bar for 12 languages powered by Hunspell (.aff + .dic), or import custom .dic/.aff/.oxt extensions.',
          },
          {
            id: 'Sorot teks lalu klik "+ Komentar Revisi" untuk menambahkan catatan dosen/penelaah di sisi dokumen.',
            en: 'Select text and click "+ Review Comment" to anchor marginal revision notes to specific passages.',
          },
        ],
      },
    ],
  },
  sheets: {
    docType: 'sheets',
    appName: 'VZ Sheets',
    domain: 'sheets.vz.gay',
    tagline: {
      id: 'Spreadsheet multi-dialek (Excel, Google Sheets, LibreOffice Calc) dengan format angka IDR/USD/% dan gaya sel.',
      en: 'Multi-dialect spreadsheet (Excel, Google Sheets, LibreOffice Calc) with IDR/USD/% formatting and cell styling.',
    },
    sections: [
      {
        title: { id: '1. Rumus & Dialek Formula', en: '1. Formulas & Dialect Switching' },
        steps: [
          {
            id: 'Ketik =SUM(A1:A5), =AVERAGE(B1:B5), =IF(...), atau ganti dialek pemisah rumus antara Excel, Google Sheets, dan LibreOffice Calc.',
            en: 'Enter =SUM(A1:A5), =AVERAGE(B1:B5), =IF(...), or switch formula dialects between Excel, Google Sheets, and LibreOffice Calc.',
          },
          {
            id: 'Gunakan pemilih warna teks, warna latar sel, perataan, dan pembekuan baris judul (Freeze Header) di toolbar atas.',
            en: 'Use cell text color, fill color, alignment, and Freeze Header controls in the top toolbar.',
          },
        ],
      },
    ],
  },
  presentations: {
    docType: 'presentations',
    appName: 'VZ Slides',
    domain: 'slides.vz.gay',
    tagline: {
      id: 'Presentasi berbasis slide Markdown dengan catatan pembicara, tema visual, dan mode tayang layar penuh.',
      en: 'Markdown-driven slide deck with speaker notes, visual themes, and fullscreen presentation mode.',
    },
    sections: [
      {
        title: { id: '1. Menyusun Slide & Tayang Layar Penuh', en: '1. Building Slides & Fullscreen Presenter' },
        steps: [
          {
            id: 'Pisahkan antar slide menggunakan baris --- atau gunakan tombol "+ Slide Baru" di panel kiri.',
            en: 'Separate slides with --- or click "+ New Slide" in the left thumbnail rail.',
          },
          {
            id: 'Tambahkan Catatan Pembicara per slide dan klik tombol "Tayangkan" untuk mode presentasi.',
            en: 'Add per-slide Speaker Notes and click "Present" for fullscreen mode.',
          },
        ],
      },
    ],
  },
  forms: {
    docType: 'forms',
    appName: 'VZ Forms',
    domain: 'forms.vz.gay',
    tagline: {
      id: 'Pembuat kuesioner & survei dengan validasi Regex (NIK, Telepon, Email), unggah berkas, dan rekap respons.',
      en: 'Survey & form builder with Regex validation (ID, Phone, Email), file uploads, and response analytics.',
    },
    sections: [
      {
        title: { id: '1. Menambah Pertanyaan & Validasi Regex', en: '1. Adding Fields & Regex Validation' },
        steps: [
          {
            id: 'Tambahkan kolom teks, pilihan ganda, rating, tanggal, atau unggahan berkas, lalu aktifkan preset Regex untuk memvalidasi input responden.',
            en: 'Add text, select, rating, date, or file fields and enable Regex presets to validate respondent inputs.',
          },
        ],
      },
    ],
  },
  diary: {
    docType: 'diary',
    appName: 'VZ Diary',
    domain: 'diary.vz.gay',
    tagline: {
      id: 'Catatan harian & jurnal refleksi pribadi dengan pelacak suasana hati (mood) dan penanda topik.',
      en: 'Personal journal & daily reflection notebook with mood tracking and topic tags.',
    },
    sections: [
      {
        title: { id: '1. Menulis Entri Jurnal & Filter Tag', en: '1. Writing Journal Entries & Tag Filtering' },
        steps: [
          {
            id: 'Klik "+ Entri Baru", pilih tanggal dan suasana hati (Fokus, Tenang, Berenergi, Reflektif), serta kelompokkan dengan tag.',
            en: 'Click "+ New Entry", pick a date and mood, and organize entries with tags.',
          },
        ],
      },
    ],
  },
  press: {
    docType: 'press',
    appName: 'VZ Press',
    domain: 'press.vz.gay',
    tagline: {
      id: 'Tata letak penerbitan koran, buletin, brosur, & halaman web multi-kolom dengan Drop Cap dan kutipan.',
      en: 'Newspaper, newsletter, brochure, & web publishing layout with multi-column grid, Drop Caps, and pull quotes.',
    },
    sections: [
      {
        title: { id: '1. Mengatur Masthead, Kolom & Rubrik', en: '1. Configuring Masthead, Columns & Sections' },
        steps: [
          {
            id: 'Pilih format (Koran A4, Buletin, Brosur, Halaman Web) dan jumlah kolom (1, 2, atau 3 Kolom) di bilah atas yang kini responsif tanpa terpotong.',
            en: 'Choose format (A4 Newspaper, Newsletter, Brochure, Webpage) and column count (1, 2, or 3 Columns) in the top wrapped toolbar.',
          },
          {
            id: 'Aktifkan Drop Cap, kutipan sorotan (Pull Quote), dan gambar ilustrasi pada setiap rubrik.',
            en: 'Toggle Drop Caps, Pull Quotes, and section illustrations for each article section.',
          },
        ],
      },
    ],
  },
  flowcharts: {
    docType: 'flowcharts',
    appName: 'VZ Flowcharts',
    domain: 'flow.vz.gay',
    tagline: {
      id: 'Diagram alir, peta pikiran (Mindmap), struktur organisasi, dan peta jalan dengan ekspor SVG/PNG/ODG.',
      en: 'Flowcharts, mindmaps, org charts, and roadmaps with interactive nodes and SVG/PNG/ODG export.',
    },
    sections: [
      {
        title: { id: '1. Menambah Simpul & Koneksi Panah', en: '1. Adding Nodes & Directed Edges' },
        steps: [
          {
            id: 'Tambahkan simpul Mulai, Proses, Keputusan, atau Penyimpanan, lalu seret di kanvas atau gunakan Tata Letak Otomatis.',
            en: 'Add Start, Process, Decision, or Storage nodes, drag them on the canvas, or apply Auto-Layout.',
          },
        ],
      },
    ],
  },
  draw: {
    docType: 'draw',
    appName: 'VZ Draw',
    domain: 'draw.vz.gay',
    tagline: {
      id: 'Kanvas ilustrasi vektor & kuas partikel bebas dengan pengaturan lapisan dan ekspor SVG.',
      en: 'Vector illustration canvas & particle brush studio with shape styling and SVG export.',
    },
    sections: [
      {
        title: { id: '1. Menggambar Bentuk Vektor & Kuas Bebas', en: '1. Drawing Vector Shapes & Freehand Brushes' },
        steps: [
          {
            id: 'Pilih alat bentuk (Persegi, Elips, Panah, Bintang, Kalout) atau kuas bebas, lalu sesuaikan warna garis, isi, dan ketebalan.',
            en: 'Select shape tools or freehand brushes and customize stroke color, fill, and thickness.',
          },
        ],
      },
    ],
  },
  craft: {
    docType: 'craft',
    appName: 'VZ Craft',
    domain: 'craft.vz.gay',
    tagline: {
      id: 'Studio pemodelan 3D parametrik dengan objek primitif, jalur bebas 3D, dan ekspor .OBJ / .STL / .PLY.',
      en: 'Parametric 3D modeling studio with primitives, 3D freeform paths, and .OBJ / .STL / .PLY mesh export.',
    },
    sections: [
      {
        title: { id: '1. Manipulasi Objek 3D & Kamera Orbit', en: '1. 3D Object Manipulation & Orbit Camera' },
        steps: [
          {
            id: 'Tambahkan Kubus, Bola, Silinder, Kerucut, atau Torus, atur posisi/skala/rotasi X-Y-Z, dan putar kamera 3D dengan mouse.',
            en: 'Add Box, Sphere, Cylinder, Cone, or Torus primitives, adjust X-Y-Z transform, and orbit the 3D viewport.',
          },
        ],
      },
    ],
  },
  design: {
    docType: 'design',
    appName: 'VZ Design',
    domain: 'design.vz.gay',
    tagline: {
      id: 'Studio desain grafis berbasis layer & filter foto (kecerahan, kontras, saturasi, blur) multi-rasio.',
      en: 'Layer-based graphic design & photo filter studio with social, print, and custom aspect ratios.',
    },
    sections: [
      {
        title: { id: '1. Mengelola Layer & Filter Foto', en: '1. Managing Layers & Photo Filters' },
        steps: [
          {
            id: 'Susun urutan layer teks, gambar, dan lencana, serta terapkan filter foto non-destruktif pada layer gambar.',
            en: 'Arrange text, image, and badge layers, and apply non-destructive photo filters to image layers.',
          },
        ],
      },
    ],
  },
  motion: {
    docType: 'motion',
    appName: 'VZ Motion',
    domain: 'motion.vz.gay',
    tagline: {
      id: 'Animator timeline keyframe 2D/3D dengan kurva easing, pratinjau FPS langsung, dan jalur gerak.',
      en: '2D/3D keyframe timeline animator with easing curves, live FPS playback, and motion path previews.',
    },
    sections: [
      {
        title: { id: '1. Mengatur Keyframe Awal & Akhir', en: '1. Setting Start & End Keyframes' },
        steps: [
          {
            id: 'Tentukan koordinat awal/akhir, skala, rotasi 3D, opasitas, dan fungsi easing (Linear, EaseInOut, Bounce) untuk setiap trek.',
            en: 'Set start/end coordinates, scale, 3D rotation, opacity, and easing functions for each animation track.',
          },
        ],
      },
    ],
  },
  math: {
    docType: 'math',
    appName: 'VZ Math',
    domain: 'math.vz.gay',
    tagline: {
      id: 'Buku kerja persamaan Matematika, Fisika & Kimia dengan perkalian implisit, kalkulus numerik, matriks Ax=b, pencari akar, dan statistik.',
      en: 'Mathematics, Physics & Chemistry symbolic workbook with implicit multiplication, numerical calculus, Ax=b matrix solver, root finder, and statistics.',
    },
    sections: [
      {
        title: {
          id: '1. Sintaks Rumus, Perkalian Implisit & Fungsi Ilmiah',
          en: '1. Formula Syntax, Implicit Multiplication & Scientific Functions',
        },
        steps: [
          {
            id: 'Gunakan penulisan aljabar alami seperti 2x^2 - 4x + 1, 3(x+1), (x+1)(x-1), 2pi, atau 4sin(x). Mesin VZ Math otomatis mengenali perkalian implisit dan prioritas pangkat (-x^2 = -(x^2), 2^-3 = 0.125).',
            en: 'Use natural algebraic notation such as 2x^2 - 4x + 1, 3(x+1), (x+1)(x-1), 2pi, or 4sin(x). VZ Math automatically parses implicit multiplication and standard power precedence (-x^2 = -(x^2), 2^-3 = 0.125).',
          },
          {
            id: 'Fungsi yang didukung: sin, cos, tan, sec, csc, cot, asin, acos, atan, sinh, cosh, tanh, sqrt, cbrt, root(x,n), ln, log(x,base), exp, abs, fact(n), gamma(x), ncr(n,r), npr(n,r), gcd(a,b), lcm(a,b), mod(a,b), mean(...), stdev(...), dan median(...).',
            en: 'Supported functions: sin, cos, tan, sec, csc, cot, asin, acos, atan, sinh, cosh, tanh, sqrt, cbrt, root(x,n), ln, log(x,base), exp, abs, fact(n), gamma(x), ncr(n,r), npr(n,r), gcd(a,b), lcm(a,b), mod(a,b), mean(...), stdev(...), and median(...).',
          },
        ],
      },
      {
        title: {
          id: '2. Plot Kurva f(x) & Kalkulus Numerik (Turunan, Integral, Tabel Nilai)',
          en: '2. f(x) Curve Plotting & Numerical Calculus (Derivative, Integral, Value Table)',
        },
        steps: [
          {
            id: 'Masukkan fungsi f(x) serta batas domain [X min, X max] untuk menggambar grafik SVG beresolusi tinggi beserta garis singgung di titik x₀.',
            en: 'Enter an f(x) expression and domain [X min, X max] to plot a high-resolution SVG curve along with the tangent line at x₀.',
          },
          {
            id: 'Baca hasil Turunan Pertama f\'(x₀), Turunan Kedua f\'\'(x₀) (selisih pusat), Integral Tentu ∫ f(x) dx (Aturan Simpson), dan Tabel Evaluasi (x, f(x), f\'(x)) secara instan.',
            en: 'Inspect the First Derivative f\'(x₀), Second Derivative f\'\'(x₀) (central difference), Definite Integral ∫ f(x) dx (Simpson\'s Rule), and Evaluation Table (x, f(x), f\'(x)) instantly.',
          },
        ],
      },
      {
        title: {
          id: '3. Pencari Akar Persamaan Kuadrat & Newton-Raphson',
          en: '3. Quadratic Equation & Newton-Raphson Root Solver',
        },
        steps: [
          {
            id: 'Buka tab "Solver Persamaan & Akar" untuk menyelesaikan ax² + bx + c = 0 lengkap dengan Diskriminan (Δ), akar real/kompleks (x₁, x₂), dan titik puncak parabola.',
            en: 'Open the "Equation & Root Solver" tab to solve ax² + bx + c = 0 complete with Discriminant (Δ), real/complex roots (x₁, x₂), and parabola vertex.',
          },
          {
            id: 'Gunakan Pencari Akar Numerik Newton-Raphson / Secant untuk mencari solusi f(x) = 0 pada persamaan non-linier apa pun dari tebakan awal x₀.',
            en: 'Use the Newton-Raphson / Secant Numerical Root Finder to find f(x) = 0 solutions for any non-linear function starting from initial guess x₀.',
          },
        ],
      },
      {
        title: {
          id: '4. Kalkulator Matriks (2×2 & 3×3), Invers A⁻¹, dan SPL Ax = b',
          en: '4. Matrix Calculator (2×2 & 3×3), Inverse A⁻¹, and Linear System Ax = b',
        },
        steps: [
          {
            id: 'Buka tab "Kalkulator Matriks & Ax=b", pilih ukuran 2×2 atau 3×3, lalu isi elemen Matriks A, Matriks B, dan vektor b.',
            en: 'Open the "Matrix & Ax=b Calculator" tab, choose 2×2 or 3×3 dimension, and fill in Matrix A, Matrix B, and vector b.',
          },
          {
            id: 'VZ Math otomatis menghitung Determinan det(A), Trace tr(A), Transpose Aᵀ, Invers A⁻¹, Perkalian A × B, serta solusi Sistem Persamaan Linier Ax = b dengan eliminasi Gauss-Jordan.',
            en: 'VZ Math automatically computes Determinant det(A), Trace tr(A), Transpose Aᵀ, Inverse A⁻¹, Product A × B, and the Linear System Ax = b solution via Gauss-Jordan elimination.',
          },
        ],
      },
      {
        title: {
          id: '5. Statistik Deskriptif & Variabel Kustom',
          en: '5. Descriptive Statistics & Custom Variables',
        },
        steps: [
          {
            id: 'Buka tab "Statistik Deskriptif" dan masukkan deret angka untuk menghitung Mean, Median, Standar Deviasi Sampel (s) & Populasi (σ), Varians, IQR (Q1, Q3), Skewness, dan Kurtosis.',
            en: 'Open the "Descriptive Statistics" tab and enter a number series to compute Mean, Median, Sample (s) & Population (σ) Standard Deviation, Variance, IQR (Q1, Q3), Skewness, and Kurtosis.',
          },
        ],
      },
    ],
  },
  ekonometrics: {
    docType: 'ekonometrics',
    appName: 'VZ Ekonometrics',
    domain: 'ekon.vz.gay',
    tagline: {
      id: 'Laboratorium ekonometrika Regresi Berganda Multi-X, Uji Asumsi Klasik (Jarque-Bera, Breusch-Pagan, VIF, DW), Plot Residual, & Peramalan ARIMA/MA.',
      en: 'Multiple Regression (Multi-X OLS), Classical Assumption Diagnostics (Jarque-Bera, Breusch-Pagan, VIF, DW), Residual Plot, & ARIMA/MA Forecasting lab.',
    },
    sections: [
      {
        title: {
          id: '1. Memilih Model: OLS Sederhana, Regresi Berganda Multi-X, Log-Linear & ARIMA/MA',
          en: '1. Choosing Models: Simple OLS, Multiple OLS (Multi-X), Log-Linear & ARIMA/MA',
        },
        steps: [
          {
            id: 'Pilih jenis model di bilah atas: Simple OLS (Y terhadap X₁), Multiple OLS Multi-X (Y = β₀ + β₁X₁ + β₂X₂ + β₃X₃), Log-Linear (ln Y), Time-Series ACF, atau Peramalan ARIMA(1,1,0) & Moving Average.',
            en: 'Select the model type in the top toolbar: Simple OLS (Y on X₁), Multiple OLS Multi-X (Y = β₀ + β₁X₁ + β₂X₂ + β₃X₃), Log-Linear (ln Y), Time-Series ACF, or ARIMA(1,1,0) & Moving Average Forecasting.',
          },
          {
            id: 'Masukkan data observasi pada tabel (Periode, Y, X₁, X₂, X₃). Tabel koefisien akan menampilkan Estimasi βⱼ, Standard Error (SE), t-statistik, dan p-value (signifikansi *** p<0.01, ** p<0.05, * p<0.10) beserta R², Adjusted R², dan F-stat.',
            en: 'Enter observations in the data grid (Period, Y, X₁, X₂, X₃). The coefficient table displays βⱼ Estimates, Standard Error (SE), t-statistics, and p-values (*** p<0.01, ** p<0.05, * p<0.10) along with R², Adjusted R², and F-stat.',
          },
        ],
      },
      {
        title: {
          id: '2. Interpretasi Uji Asumsi Klasik Lengkap (BLUE Diagnostics)',
          en: '2. Interpreting Classical Assumption Tests (BLUE Diagnostics)',
        },
        steps: [
          {
            id: 'Uji Normalitas Jarque-Bera (JB): Menguji kemencengan (skewness) dan keruncingan (kurtosis) residual. Jika p-value > 0.05 (Hijau), residual berdistribusi normal.',
            en: 'Jarque-Bera (JB) Normality Test: Tests residual skewness and kurtosis. If p-value > 0.05 (Green), residuals are normally distributed.',
          },
          {
            id: 'Uji Heteroskedastisitas Breusch-Pagan (BP): Meregresikan kuadrat residual (uᵢ²) terhadap variabel independen. Jika p-value > 0.05 (Hijau), varians residual homoskedastis.',
            en: 'Breusch-Pagan (BP) Heteroskedasticity Test: Regresses squared residuals (uᵢ²) on independent variables. If p-value > 0.05 (Green), residual variance is homoskedastic.',
          },
          {
            id: 'Multikolinearitas (VIF) & Autokorelasi (Durbin-Watson): Nilai VIF < 5 (atau < 10) menandakan bebas multikolinearitas antar variabel X₁, X₂, X₃. Nilai Durbin-Watson di sekitar 1.5–2.5 menandakan tidak ada autokorelasi serial.',
            en: 'Multicollinearity (VIF) & Autocorrelation (Durbin-Watson): VIF < 5 (or < 10) indicates no severe multicollinearity among X₁, X₂, X₃. Durbin-Watson near 1.5–2.5 indicates no serial autocorrelation.',
          },
        ],
      },
      {
        title: {
          id: '3. Plot Residual (uᵢ vs Ŷᵢ) & Peramalan Deret Waktu ARIMA / Moving Average',
          en: '3. Residual Plot (uᵢ vs Ŷᵢ) & ARIMA / Moving Average Time-Series Forecasting',
        },
        steps: [
          {
            id: 'Klik tab "Plot Residual (uᵢ vs Ŷᵢ)" untuk memeriksa pola sebaran titik residual secara visual di sekitar garis nol dan pita ±1 SD.',
            en: 'Click the "Residual Plot (uᵢ vs Ŷᵢ)" tab to visually inspect the residual scatter around the zero line and ±1 SD bands.',
          },
          {
            id: 'Klik tab "Peramalan ARIMA / MA" dan atur jendela Moving Average (k) serta Horizon Peramalan (H) untuk membandingkan kurva Aktual vs SMA(k) vs EMA(k) vs ARIMA(1,1,0) lengkap dengan metrik akurasi MAE, RMSE, dan MAPE (%).',
            en: 'Click the "ARIMA / MA Forecast" tab and configure the Moving Average window (k) and Forecast Horizon (H) to compare Actual vs SMA(k) vs EMA(k) vs ARIMA(1,1,0) curves with MAE, RMSE, and MAPE (%) accuracy metrics.',
          },
        ],
      },
    ],
  },
  metrics: {
    docType: 'metrics',
    appName: 'VZ Metrics',
    domain: 'metrics.vz.gay',
    tagline: {
      id: 'Studio pembuat bagan & diagram interaktif (8 jenis grafik), analitik KPI real-time, dan penyisipan 1-klik ke VZ Docs, Slides & Press.',
      en: 'Interactive 8-type chart & diagram studio, real-time KPI analytics, and 1-click insertion into VZ Docs, Slides & Press.',
    },
    sections: [
      {
        title: {
          id: '1. Membuat 8 Jenis Bagan & Diagram Interaktif',
          en: '1. Building 8 Interactive Chart & Diagram Types',
        },
        steps: [
          {
            id: 'Pilih salah satu dari 8 jenis visualisasi di Studio Pembuat Bagan: Diagram Batang Vertikal (Bar), Batang Horizontal, Garis (Line), Area, Lingkaran/Donat (Pie/Donut), Sebar (Scatter), Batang Bertumpuk (Stacked Bar), atau Radar.',
            en: 'Choose any of the 8 visualization types in the Chart Studio: Vertical Bar, Horizontal Bar, Line, Area, Pie/Donut, Scatter, Stacked Bar, or Radar chart.',
          },
          {
            id: 'Sesuaikan Judul Bagan, Label Sumbu X & Y, Nama Seri 1/2/3, Palet Warna (VZ Ocean, Emerald Forest, Sunset Amber, Royal Violet, Monochrome), serta toggle Label Nilai Data, Legenda, dan Garis Grid.',
            en: 'Customize the Chart Title, X & Y Axis Labels, Series 1/2/3 Names, Color Palette (VZ Ocean, Emerald Forest, Sunset Amber, Royal Violet, Monochrome), and toggle Data Value Labels, Legend, and Grid Lines.',
          },
        ],
      },
      {
        title: {
          id: '2. Mengedit Tabel Seri Data & Kartu KPI',
          en: '2. Editing the Data Series Table & KPI Cards',
        },
        steps: [
          {
            id: 'Seluruh tabel data di VZ Metrics bersifat interaktif (bukan read-only): ubah nama Kategori/Periode serta angka Seri 1, Seri 2, dan Seri 3 secara langsung, atau klik "+ Tambah Baris" untuk menambah titik data baru.',
            en: 'The entire data table in VZ Metrics is fully editable (not read-only): edit Category/Period labels and Series 1, Series 2, and Series 3 numbers directly, or click "+ Add Row" to add new data points.',
          },
          {
            id: 'Setiap perubahan angka di tabel langsung memperbarui grafik SVG di sebelah kiri serta ringkasan statistik rata-rata dan konversi secara real-time.',
            en: 'Every number change in the table immediately updates the live SVG chart on the left as well as the average and conversion summary metrics in real time.',
          },
        ],
      },
      {
        title: {
          id: '3. Menyisipkan Bagan ke VZ Docs, VZ Presentations & VZ Press + Ekspor SVG/PNG',
          en: '3. Inserting Charts into VZ Docs, VZ Presentations & VZ Press + SVG/PNG Export',
        },
        steps: [
          {
            id: 'Pada panel "Sisipkan Bagan ke Dokumen / Slide", pilih berkas VZ Docs, VZ Presentations, atau VZ Press dari daftar ruang kerja Anda, lalu klik "+ Sisipkan ke Dokumen" untuk menyematkan bagan langsung ke naskah atau slide tersebut.',
            en: 'In the "Insert Chart into Doc / Slide" panel, select a VZ Docs, VZ Presentations, or VZ Press file from your workspace list and click "+ Insert into Document" to embed the chart directly into that manuscript or slide.',
          },
          {
            id: 'Anda juga dapat mengunduh bagan sebagai berkas vektor (.SVG) atau gambar beresolusi tinggi (.PNG), menyinkronkan data dari VZ Sheets, atau membuka menu "Sisipkan > Bagan & Statistik Suite" langsung dari dalam editor VZ Docs.',
            en: 'You can also download the chart as a vector file (.SVG) or high-resolution image (.PNG), sync data from VZ Sheets, or open "Insert > Suite Chart / Diagram" directly from within the VZ Docs editor.',
          },
        ],
      },
    ],
  },
  chat: {
    docType: 'chat',
    appName: 'VZ Chat',
    domain: 'chat.vz.gay',
    tagline: {
      id: 'Ruang obrolan tim terenkripsi AES-256-GCM dengan berbagi per-kanal, lampiran dokumen, serta fitur Blokir & Laporkan.',
      en: 'AES-256-GCM encrypted team chat with per-channel sharing, document attachments, and Block & Report controls.',
    },
    sections: [
      {
        title: { id: '1. Kanal Obrolan, Berbagi Per-Kanal & Moderasi', en: '1. Chat Channels, Scoped Sharing & Moderation' },
        steps: [
          {
            id: 'Buat kanal diskusi bertopik, bagikan akses hanya ke kanal tertentu, atau gunakan tombol Blokir/Laporkan pada pesan yang melanggar.',
            en: 'Create topic channels, share access to specific channels only, or use Block/Report actions on abusive messages.',
          },
        ],
      },
    ],
  },
  groups: {
    docType: 'groups',
    appName: 'VZ Groups',
    domain: 'groups.vz.gay',
    tagline: {
      id: 'Direktori kelompok kerja & manajemen izin anggota massal untuk berbagi dokumen satu klik.',
      en: 'Team group directory & bulk member permission management for one-click document sharing.',
    },
    sections: [
      {
        title: { id: '1. Mengelola Anggota Grup & Jabatan', en: '1. Managing Group Members & Custom Titles' },
        steps: [
          {
            id: 'Tambahkan email SSO anggota beserta jabatan organisasi (Ketua, Sekretaris, Reviewer) dan gunakan grup tersebut di dialog Bagikan Berkas.',
            en: 'Add member SSO emails with custom organizational titles and grant the entire group access in the Share modal.',
          },
        ],
      },
    ],
  },
  contacts: {
    docType: 'contacts',
    appName: 'VZ Contacts',
    domain: 'contacts.vz.gay',
    tagline: {
      id: 'Buku alamat terenkripsi AES-256-GCM dengan Mode Ringkas Ekosistem VZ dan Mode Lengkap vCard (.vcf).',
      en: 'AES-256-GCM encrypted address book with Compact VZ Ecosystem mode and Full vCard (.vcf) mode.',
    },
    sections: [
      {
        title: { id: '1. Impor/Ekspor vCard (.vcf) & Enkripsi', en: '1. vCard (.vcf) Import/Export & Encryption' },
        steps: [
          {
            id: 'Beralih antara Mode Ringkas dan Mode Lengkap vCard 3.0/4.0, serta impor atau ekspor kontak ke berkas standar .vcf.',
            en: 'Switch between Compact and Full vCard 3.0/4.0 modes, and import or export contacts as standard .vcf files.',
          },
        ],
      },
    ],
  },
};

export interface OnboardingTourStep {
  id: string;
  badge: { id: string; en: string };
  title: { id: string; en: string };
  description: { id: string; en: string };
  highlights: { id: string; en: string }[];
}

export const GET_STARTED_TOUR_STEPS: OnboardingTourStep[] = [
  {
    id: 'welcome_suite',
    badge: { id: 'Langkah 1 dari 5 · Ekosistem 17 Aplikasi', en: 'Step 1 of 5 · 17-App Productivity Suite' },
    title: {
      id: 'Selamat Datang di VZ Desk (desk.vz.gay)',
      en: 'Welcome to VZ Desk (desk.vz.gay)',
    },
    description: {
      id: 'Satu ruang kerja terpadu untuk 17 aplikasi produktivitas, kreatif 3D, analitik ekonometrika, dan komunikasi tim terenkripsi.',
      en: 'One unified workspace for 17 productivity, 3D creative, econometric analytics, and encrypted team communication apps.',
    },
    highlights: [
      { id: 'Dokumen & Publikasi: VZ Docs, Sheets, Slides, Forms, Diary, Press', en: 'Documents & Publishing: VZ Docs, Sheets, Slides, Forms, Diary, Press' },
      { id: 'Visual & 3D: VZ Flowcharts, Draw, Craft 3D, Design, Motion', en: 'Visual & 3D: VZ Flowcharts, Draw, Craft 3D, Design, Motion' },
      { id: 'Analitik & Komunikasi: VZ Math, Ekonometrics, Metrics, Chat, Groups, Contacts', en: 'Analytics & Comm: VZ Math, Ekonometrics, Metrics, Chat, Groups, Contacts' },
    ],
  },
  {
    id: 'vz_docs_pro',
    badge: { id: 'Langkah 2 dari 5 · VZ Docs & Hunspell 12 Bahasa', en: 'Step 2 of 5 · VZ Docs & 12-Language Hunspell' },
    title: {
      id: 'VZ Docs dengan Penggaris, Gambar 8 Titik & Kamus Hunspell',
      en: 'VZ Docs with Interactive Ruler, 8-Handle Images & Hunspell Dictionary',
    },
    description: {
      id: 'Nikmati penyuntingan naskah setara aplikasi desktop dengan penggaris interaktif, tabel grid 20×20, manipulasi sudut gambar 8 titik, dan pemeriksa ejaan Hunspell (.aff + .dic) 12 bahasa termasuk Bahasa Indonesia, Jawa, dan Sunda.',
      en: 'Enjoy desktop-grade manuscript editing with an interactive ruler, 20×20 table grid picker, 8-handle image distortion, and 12-language Hunspell (.aff + .dic) spellchecking.',
    },
    highlights: [
      { id: 'Font, warna, dan sorotan per pilihan teks + Toolbar Melayang saat menyorot kata', en: 'Per-selection fonts, colors, and highlights + Floating Quick-Format Toolbar' },
      { id: 'Sematkan diagram langsung dari VZ Metrics, Sheets, Ekonometrics, Flowcharts, & Craft 3D', en: 'Embed live charts from VZ Metrics, Sheets, Ekonometrics, Flowcharts, & Craft 3D' },
      { id: 'Tab Preferensi untuk menyimpan aturan ke dokumen aktif atau default seluruh akun', en: 'Preferences tab to save layout settings per document or as your account default' },
    ],
  },
  {
    id: 'realtime_collaboration',
    badge: { id: 'Langkah 3 dari 5 · Kolaborasi Real-Time', en: 'Step 3 of 5 · Real-Time Collaboration' },
    title: {
      id: 'Kolaborasi Langsung Tanpa Salin Berkas & Indikator Online',
      en: 'Live Collaborative Editing & Active Online Indicator',
    },
    description: {
      id: 'Bagikan berkas lewat email SSO atau tautan rahasia dengan peran Viewer, Commenter, atau Editor. Suntingan rekan tim langsung muncul secara real-time di layar Anda.',
      en: 'Share files via SSO email or unlisted links with Viewer, Commenter, or Editor roles. Teammate edits appear live on your screen.',
    },
    highlights: [
      { id: 'Indikator jumlah pengguna yang sedang online tepat di sebelah tombol Riwayat (History)', en: 'Active online collaborators indicator right next to the History button' },
      { id: 'Komentar Revisi di pinggir kertas untuk catatan dosen atau reviewer', en: 'In-editor marginal Review Comments for lecturer or reviewer feedback' },
      { id: 'Penyimpanan media kolaborator tamu otomatis mengikuti kuota pemilik dokumen', en: 'Collaborator media uploads seamlessly use the document owner storage quota' },
    ],
  },
  {
    id: 'hybrid_files_pwa',
    badge: { id: 'Langkah 4 dari 5 · Berkas Hibrida .vz* & PWA', en: 'Step 4 of 5 · Hybrid .vz* Files & Offline PWA' },
    title: {
      id: 'Buka Berkas .vzdoc Langsung dari OS & Ekspor Multi-Format',
      en: 'Double-Click .vzdoc Files from OS & Multi-Format Export',
    },
    description: {
      id: 'Pasang VZ Desk sebagai aplikasi PWA di perangkat Anda. Klik dua kali berkas .vzdoc di komputer untuk langsung membukanya di editor dengan deteksi perbedaan cerdas (Smart Diff).',
      en: 'Install VZ Desk as a PWA. Double-click any .vzdoc file in your OS file manager to open it directly in the editor with Smart Diff conflict resolution.',
    },
    highlights: [
      { id: 'Unduh PDF biner lengkap dengan warna teks, warna sorotan, dan tautan biru aktif', en: 'Download binary PDFs preserving text colors, highlight boxes, and clickable blue links' },
      { id: 'Impor & ekspor dokumen Word (.docx) kompleks beserta header, footer, tabel, dan gambar', en: 'Import & export complex Word (.docx) files with headers, footers, tables, and media' },
    ],
  },
  {
    id: 'help_and_safety',
    badge: { id: 'Langkah 5 dari 5 · Panduan & Keamanan', en: 'Step 5 of 5 · Help Guides & Safety' },
    title: {
      id: 'Tab Bantuan di 17 Aplikasi & Perlindungan Blokir/Laporkan',
      en: 'Built-in Help Tab Across All 17 Apps & Block/Report Safety',
    },
    description: {
      id: 'Butuh bantuan saat menggunakan aplikasi apa pun? Klik tombol "Bantuan / Panduan" di bilah atas editor untuk membuka daftar panduan langkah demi langkah.',
      en: 'Need help in any app? Click the "Help / Guide" button in the editor header to open step-by-step instructions.',
    },
    highlights: [
      { id: 'Fitur Blokir akun & Laporkan penyalahgunaan terintegrasi di dokumen, komentar, dan VZ Chat', en: 'Integrated Block user & Report abuse controls across documents, comments, and VZ Chat' },
      { id: 'Brankas .anf terenkripsi AES-256-GCM untuk cadangan arsip pribadi Anda', en: 'AES-256-GCM encrypted .anf Vault for private archival backups' },
    ],
  },
];
