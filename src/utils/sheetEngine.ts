import type { SheetData, SheetFormulaDialect } from '../types/desk';

const COL_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function colIndexToLetter(index: number): string {
  let n = index;
  let result = '';
  while (n >= 0) {
    result = COL_LETTERS[n % 26] + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

export function letterToColIndex(letters: string): number {
  let result = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    result = result * 26 + (upper.charCodeAt(i) - 64);
  }
  return result - 1;
}

export function parseCellRef(ref: string): { col: number; row: number } | null {
  const match = /^\$?([A-Z]+)\$?(\d+)$/i.exec(ref.trim());
  if (!match) return null;
  const col = letterToColIndex(match[1]);
  const row = parseInt(match[2], 10) - 1;
  if (col < 0 || row < 0) return null;
  return { col, row };
}

export function formatCellRef(col: number, row: number): string {
  return `${colIndexToLetter(col)}${row + 1}`;
}

export function expandRange(startRef: string, endRef: string): string[] {
  const start = parseCellRef(startRef);
  const end = parseCellRef(endRef);
  if (!start || !end) return [];
  const minCol = Math.min(start.col, end.col);
  const maxCol = Math.max(start.col, end.col);
  const minRow = Math.min(start.row, end.row);
  const maxRow = Math.max(start.row, end.row);
  const refs: string[] = [];
  for (let r = minRow; r <= maxRow; r++) {
    for (let c = minCol; c <= maxCol; c++) {
      refs.push(formatCellRef(c, r));
    }
  }
  return refs;
}

function expandRangeMatrix(startRef: string, endRef: string): string[][] {
  const start = parseCellRef(startRef);
  const end = parseCellRef(endRef);
  if (!start || !end) return [];
  const minCol = Math.min(start.col, end.col);
  const maxCol = Math.max(start.col, end.col);
  const minRow = Math.min(start.row, end.row);
  const maxRow = Math.max(start.row, end.row);
  const matrix: string[][] = [];
  for (let r = minRow; r <= maxRow; r++) {
    const rowRefs: string[] = [];
    for (let c = minCol; c <= maxCol; c++) {
      rowRefs.push(formatCellRef(c, r));
    }
    matrix.push(rowRefs);
  }
  return matrix;
}

export interface SheetFormulaDoc {
  name: string;
  category: 'math' | 'stats' | 'logic' | 'text' | 'date' | 'lookup' | 'finance';
  syntax: string;
  descriptionId: string;
  descriptionEn: string;
  standards: SheetFormulaDialect[];
}

export const SHEET_FORMULA_CATALOG: SheetFormulaDoc[] = [
  // Math & Trigonometry (19)
  { name: 'SUM', category: 'math', syntax: '=SUM(A1:A10)', descriptionId: 'Menjumlahkan rentang angka', descriptionEn: 'Sums a range of numbers', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'PRODUCT', category: 'math', syntax: '=PRODUCT(A1:A5)', descriptionId: 'Mengalikan seluruh angka dalam rentang', descriptionEn: 'Multiplies all numbers in a range', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'ROUND', category: 'math', syntax: '=ROUND(A1, 2)', descriptionId: 'Pembulatan angka ke jumlah desimal tertentu', descriptionEn: 'Rounds a number to a specified number of digits', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'ROUNDUP', category: 'math', syntax: '=ROUNDUP(A1, 2)', descriptionId: 'Pembulatan ke atas menjauhi nol', descriptionEn: 'Rounds a number up, away from zero', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'ROUNDDOWN', category: 'math', syntax: '=ROUNDDOWN(A1, 2)', descriptionId: 'Pembulatan ke bawah mendekati nol', descriptionEn: 'Rounds a number down, toward zero', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'INT', category: 'math', syntax: '=INT(A1)', descriptionId: 'Membulatkan angka ke bawah ke bilangan bulat terdekat', descriptionEn: 'Rounds a number down to the nearest integer', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'TRUNC', category: 'math', syntax: '=TRUNC(A1, 1)', descriptionId: 'Memotong desimal tanpa pembulatan', descriptionEn: 'Truncates a number to an integer or specified decimals', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'CEILING', category: 'math', syntax: '=CEILING(A1, 5)', descriptionId: 'Membulatkan ke atas ke kelipatan terdekat', descriptionEn: 'Rounds up to the nearest multiple of significance', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'FLOOR', category: 'math', syntax: '=FLOOR(A1, 5)', descriptionId: 'Membulatkan ke bawah ke kelipatan terdekat', descriptionEn: 'Rounds down to the nearest multiple of significance', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'ABS', category: 'math', syntax: '=ABS(A1)', descriptionId: 'Nilai mutlak (absolut) tanpa tanda negatif', descriptionEn: 'Returns the absolute value of a number', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'SIGN', category: 'math', syntax: '=SIGN(A1)', descriptionId: 'Tanda bilangan (-1, 0, atau 1)', descriptionEn: 'Returns the sign of a number (-1, 0, or 1)', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'POWER', category: 'math', syntax: '=POWER(A1, 2)', descriptionId: 'Hasil pemangkatan bilangan', descriptionEn: 'Returns the result of a number raised to a power', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'SQRT', category: 'math', syntax: '=SQRT(A1)', descriptionId: 'Akar kuadrat positif', descriptionEn: 'Returns a positive square root', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'MOD', category: 'math', syntax: '=MOD(A1, 3)', descriptionId: 'Sisa pembagian dua bilangan', descriptionEn: 'Returns the remainder after division', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'QUOTIENT', category: 'math', syntax: '=QUOTIENT(A1, B1)', descriptionId: 'Bagian bulat dari hasil pembagian', descriptionEn: 'Returns the integer portion of a division', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'PI', category: 'math', syntax: '=PI()', descriptionId: 'Konstanta matematika Pi (3,14159...)', descriptionEn: 'Returns the value of Pi', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'EXP', category: 'math', syntax: '=EXP(A1)', descriptionId: 'Bilangan Euler e dipangkatkan nilai', descriptionEn: 'Returns e raised to the power of a given number', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'LN', category: 'math', syntax: '=LN(A1)', descriptionId: 'Logaritma natural (basis e)', descriptionEn: 'Returns the natural logarithm of a number', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'LOG', category: 'math', syntax: '=LOG(100, 10)', descriptionId: 'Logaritma dengan basis kustom', descriptionEn: 'Returns the logarithm of a number to a specified base', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'LOG10', category: 'math', syntax: '=LOG10(A1)', descriptionId: 'Logaritma basis 10', descriptionEn: 'Returns the base-10 logarithm of a number', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'SIN', category: 'math', syntax: '=SIN(A1)', descriptionId: 'Nilai sinus sudut (radian)', descriptionEn: 'Returns the sine of the given angle', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'COS', category: 'math', syntax: '=COS(A1)', descriptionId: 'Nilai kosinus sudut (radian)', descriptionEn: 'Returns the cosine of the given angle', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'TAN', category: 'math', syntax: '=TAN(A1)', descriptionId: 'Nilai tangen sudut (radian)', descriptionEn: 'Returns the tangent of the given angle', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'DEGREES', category: 'math', syntax: '=DEGREES(PI())', descriptionId: 'Konversi radian ke derajat', descriptionEn: 'Converts radians to degrees', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'RADIANS', category: 'math', syntax: '=RADIANS(180)', descriptionId: 'Konversi derajat ke radian', descriptionEn: 'Converts degrees to radians', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'FACT', category: 'math', syntax: '=FACT(5)', descriptionId: 'Faktorial bilangan (n!)', descriptionEn: 'Returns the factorial of a number', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'RANDBETWEEN', category: 'math', syntax: '=RANDBETWEEN(1, 100)', descriptionId: 'Bilangan bulat acak di antara dua batas', descriptionEn: 'Returns a random integer between the numbers you specify', standards: ['excel', 'google', 'libreoffice'] },

  // Statistics (15)
  { name: 'AVERAGE', category: 'stats', syntax: '=AVERAGE(A1:A10)', descriptionId: 'Rata-rata aritmetika', descriptionEn: 'Arithmetic average', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'MEDIAN', category: 'stats', syntax: '=MEDIAN(A1:A10)', descriptionId: 'Nilai tengah (median)', descriptionEn: 'Median value', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'MODE', category: 'stats', syntax: '=MODE(A1:A10)', descriptionId: 'Nilai yang paling sering muncul (modus)', descriptionEn: 'Most frequently occurring value', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'STDEV.S', category: 'stats', syntax: '=STDEV.S(A1:A10)', descriptionId: 'Simpangan baku sampel', descriptionEn: 'Sample standard deviation', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'STDEV.P', category: 'stats', syntax: '=STDEV.P(A1:A10)', descriptionId: 'Simpangan baku populasi', descriptionEn: 'Population standard deviation', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'VAR.S', category: 'stats', syntax: '=VAR.S(A1:A10)', descriptionId: 'Varians sampel', descriptionEn: 'Sample variance', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'VAR.P', category: 'stats', syntax: '=VAR.P(A1:A10)', descriptionId: 'Varians populasi', descriptionEn: 'Population variance', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'MIN', category: 'stats', syntax: '=MIN(A1:A10)', descriptionId: 'Nilai terkecil dalam rentang', descriptionEn: 'Minimum value in a range', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'MAX', category: 'stats', syntax: '=MAX(A1:A10)', descriptionId: 'Nilai terbesar dalam rentang', descriptionEn: 'Maximum value in a range', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'LARGE', category: 'stats', syntax: '=LARGE(A1:A10, 2)', descriptionId: 'Nilai terbesar ke-k dalam himpunan data', descriptionEn: 'Returns the k-th largest value in a data set', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'SMALL', category: 'stats', syntax: '=SMALL(A1:A10, 2)', descriptionId: 'Nilai terkecil ke-k dalam himpunan data', descriptionEn: 'Returns the k-th smallest value in a data set', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'COUNT', category: 'stats', syntax: '=COUNT(A1:A10)', descriptionId: 'Menghitung jumlah sel berisi angka', descriptionEn: 'Counts the number of cells that contain numbers', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'COUNTA', category: 'stats', syntax: '=COUNTA(A1:A10)', descriptionId: 'Menghitung jumlah sel yang tidak kosong', descriptionEn: 'Counts the number of cells that are not empty', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'COUNTBLANK', category: 'stats', syntax: '=COUNTBLANK(A1:A10)', descriptionId: 'Menghitung jumlah sel kosong', descriptionEn: 'Counts the number of empty cells in a range', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'SUMIF', category: 'stats', syntax: '=SUMIF(A1:A10, ">50", B1:B10)', descriptionId: 'Jumlah bersyarat sesuai kriteria', descriptionEn: 'Conditional sum matching criteria', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'COUNTIF', category: 'stats', syntax: '=COUNTIF(A1:A10, ">50")', descriptionId: 'Hitung sel sesuai kriteria', descriptionEn: 'Conditional count matching criteria', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'AVERAGEIF', category: 'stats', syntax: '=AVERAGEIF(A1:A10, ">0")', descriptionId: 'Rata-rata bersyarat sesuai kriteria', descriptionEn: 'Conditional average matching criteria', standards: ['excel', 'google', 'libreoffice'] },

  // Logic (8)
  { name: 'IF', category: 'logic', syntax: '=IF(B2>=75, "Lulus", "Ulang")', descriptionId: 'Percabangan logika kondisi benar/salah', descriptionEn: 'Conditional branch (supports , or ;)', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'IFS', category: 'logic', syntax: '=IFS(A1>=90,"A",A1>=80,"B",TRUE,"C")', descriptionId: 'Evaluasi beberapa kondisi berurutan', descriptionEn: 'Multi-condition branching', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'IFERROR', category: 'logic', syntax: '=IFERROR(A1/B1, 0)', descriptionId: 'Nilai cadangan bila rumus menghasilkan galat', descriptionEn: 'Fallback value on error', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'IFNA', category: 'logic', syntax: '=IFNA(VLOOKUP(E1,A2:B10,2,FALSE), "Tidak Ada")', descriptionId: 'Nilai cadangan khusus galat #N/A', descriptionEn: 'Fallback value specifically for #N/A error', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'SWITCH', category: 'logic', syntax: '=SWITCH(A1, 1, "Satu", 2, "Dua", "Lainnya")', descriptionId: 'Mencocokkan ekspresi terhadap daftar nilai', descriptionEn: 'Evaluates an expression against a list of values', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'AND', category: 'logic', syntax: '=AND(A1>0, B1<100)', descriptionId: 'TRUE jika seluruh argumen bernilai benar', descriptionEn: 'Returns TRUE if all arguments evaluate to TRUE', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'OR', category: 'logic', syntax: '=OR(A1>100, B1>100)', descriptionId: 'TRUE jika salah satu argumen bernilai benar', descriptionEn: 'Returns TRUE if any argument evaluates to TRUE', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'XOR', category: 'logic', syntax: '=XOR(A1>0, B1>0)', descriptionId: 'Logika Exclusive OR', descriptionEn: 'Returns a logical exclusive OR of all arguments', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'NOT', category: 'logic', syntax: '=NOT(A1=0)', descriptionId: 'Membalikkan nilai logika TRUE/FALSE', descriptionEn: 'Reverses the logic of its argument', standards: ['excel', 'google', 'libreoffice'] },

  // Lookup & Reference (6)
  { name: 'VLOOKUP', category: 'lookup', syntax: '=VLOOKUP(E1, A2:C10, 3, FALSE)', descriptionId: 'Cari data vertikal di kolom pertama tabel', descriptionEn: 'Vertical table lookup', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'HLOOKUP', category: 'lookup', syntax: '=HLOOKUP(E1, A1:F3, 2, FALSE)', descriptionId: 'Cari data horizontal di baris pertama tabel', descriptionEn: 'Horizontal table lookup', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'XLOOKUP', category: 'lookup', syntax: '=XLOOKUP(E1, A2:A10, C2:C10, "N/A")', descriptionId: 'Pencarian modern fleksibel lintas rentang', descriptionEn: 'Modern range lookup with default fallback', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'INDEX', category: 'lookup', syntax: '=INDEX(B2:C10, 2, 1)', descriptionId: 'Mengambil nilai sel pada baris dan kolom tertentu', descriptionEn: 'Returns value at given row and column index', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'MATCH', category: 'lookup', syntax: '=MATCH(E1, A2:A10, 0)', descriptionId: 'Mencari posisi relatif item dalam rentang', descriptionEn: 'Returns relative position of an item in a range', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'CHOOSE', category: 'lookup', syntax: '=CHOOSE(2, "Bronze", "Silver", "Gold")', descriptionId: 'Memilih nilai dari daftar berdasarkan nomor indeks', descriptionEn: 'Chooses a value from a list based on index number', standards: ['excel', 'google', 'libreoffice'] },

  // Text (15)
  { name: 'CONCAT', category: 'text', syntax: '=CONCAT(A1, " - ", B1)', descriptionId: 'Menggabungkan beberapa teks menjadi satu', descriptionEn: 'Concatenates a list or range of text strings', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'TEXTJOIN', category: 'text', syntax: '=TEXTJOIN(", ", TRUE, A1:A5)', descriptionId: 'Gabung teks dengan pemisah & opsi abaikan kosong', descriptionEn: 'Combines text with delimiter', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'LEFT', category: 'text', syntax: '=LEFT(A1, 4)', descriptionId: 'Mengambil karakter dari sisi kiri teks', descriptionEn: 'Extracts leftmost characters from a text string', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'RIGHT', category: 'text', syntax: '=RIGHT(A1, 4)', descriptionId: 'Mengambil karakter dari sisi kanan teks', descriptionEn: 'Extracts rightmost characters from a text string', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'MID', category: 'text', syntax: '=MID(A1, 2, 5)', descriptionId: 'Mengambil potongan karakter dari tengah teks', descriptionEn: 'Returns characters from the middle of a text string', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'LEN', category: 'text', syntax: '=LEN(A1)', descriptionId: 'Menghitung jumlah karakter dalam teks', descriptionEn: 'Returns the number of characters in a text string', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'TRIM', category: 'text', syntax: '=TRIM(A1)', descriptionId: 'Menghapus spasi berlebih di awal/tengah/akhir', descriptionEn: 'Removes extra spaces from text', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'UPPER', category: 'text', syntax: '=UPPER(A1)', descriptionId: 'Mengubah seluruh teks menjadi HURUF BESAR', descriptionEn: 'Converts text to uppercase', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'LOWER', category: 'text', syntax: '=LOWER(A1)', descriptionId: 'Mengubah seluruh teks menjadi huruf kecil', descriptionEn: 'Converts text to lowercase', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'PROPER', category: 'text', syntax: '=PROPER(A1)', descriptionId: 'Mengubah huruf awal tiap kata menjadi Kapital', descriptionEn: 'Capitalizes the first letter in each word', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'SUBSTITUTE', category: 'text', syntax: '=SUBSTITUTE(A1, "-", " ")', descriptionId: 'Mengganti teks lama dengan teks baru', descriptionEn: 'Substitutes new text for old text in a text string', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'REPLACE', category: 'text', syntax: '=REPLACE(A1, 1, 3, "VZ")', descriptionId: 'Mengganti karakter berdasarkan posisi', descriptionEn: 'Replaces characters within text by position', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'FIND', category: 'text', syntax: '=FIND("@", A1)', descriptionId: 'Mencari posisi substring (peka huruf besar/kecil)', descriptionEn: 'Finds one text value within another (case-sensitive)', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'SEARCH', category: 'text', syntax: '=SEARCH("desk", A1)', descriptionId: 'Mencari posisi substring (tidak peka huruf besar/kecil)', descriptionEn: 'Finds one text value within another (case-insensitive)', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'REPT', category: 'text', syntax: '=REPT("★", 5)', descriptionId: 'Mengulang teks sebanyak jumlah yang ditentukan', descriptionEn: 'Repeats text a given number of times', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'VALUE', category: 'text', syntax: '=VALUE("1250.5")', descriptionId: 'Mengonversi teks angka menjadi nilai numerik', descriptionEn: 'Converts a text argument to a number', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'TEXT', category: 'text', syntax: '=TEXT(A1, "0.00")', descriptionId: 'Memformat angka menjadi teks dengan pola format', descriptionEn: 'Formats a number and converts it to text', standards: ['excel', 'google', 'libreoffice'] },

  // Date & Time (8)
  { name: 'TODAY', category: 'date', syntax: '=TODAY()', descriptionId: 'Tanggal hari ini dalam format ISO (YYYY-MM-DD)', descriptionEn: 'Returns the current date in ISO format', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'NOW', category: 'date', syntax: '=NOW()', descriptionId: 'Tanggal dan waktu aktif saat ini', descriptionEn: 'Returns the current date and time', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'DATE', category: 'date', syntax: '=DATE(2026, 11, 27)', descriptionId: 'Membentuk tanggal ISO dari tahun, bulan, hari', descriptionEn: 'Creates an ISO date from year, month, day', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'YEAR', category: 'date', syntax: '=YEAR(A1)', descriptionId: 'Mengambil tahun (4 digit) dari tanggal', descriptionEn: 'Returns the year of a date', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'MONTH', category: 'date', syntax: '=MONTH(A1)', descriptionId: 'Mengambil nomor bulan (1–12) dari tanggal', descriptionEn: 'Returns the month of a date (1-12)', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'DAY', category: 'date', syntax: '=DAY(A1)', descriptionId: 'Mengambil tanggal hari (1–31)', descriptionEn: 'Returns the day of a date (1-31)', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'DAYS', category: 'date', syntax: '=DAYS("2026-12-31", "2026-01-01")', descriptionId: 'Menghitung selisih hari antara dua tanggal', descriptionEn: 'Returns the number of days between two dates', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'WEEKDAY', category: 'date', syntax: '=WEEKDAY(A1)', descriptionId: 'Nomor hari dalam seminggu (1=Minggu .. 7=Sabtu)', descriptionEn: 'Returns the day of the week corresponding to a date', standards: ['excel', 'google', 'libreoffice'] },

  // Finance (6)
  { name: 'PMT', category: 'finance', syntax: '=PMT(0.08/12, 36, -50000000)', descriptionId: 'Angsuran berkala pinjaman/anuitas bunga tetap', descriptionEn: 'Calculates the payment for a loan based on constant payments', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'PV', category: 'finance', syntax: '=PV(0.08/12, 36, -1500000)', descriptionId: 'Nilai sekarang (Present Value) dari investasi/pinjaman', descriptionEn: 'Present value of an investment or loan', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'FV', category: 'finance', syntax: '=FV(0.06/12, 24, -1000000, 0)', descriptionId: 'Nilai masa depan (Future Value) dari tabungan/investasi', descriptionEn: 'Future value of an investment', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'NPV', category: 'finance', syntax: '=NPV(0.1, B2:B6)', descriptionId: 'Net Present Value dari arus kas berkala', descriptionEn: 'Net present value of an investment based on a discount rate', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'IRR', category: 'finance', syntax: '=IRR(B1:B6)', descriptionId: 'Internal Rate of Return dari arus kas', descriptionEn: 'Internal rate of return for a series of cash flows', standards: ['excel', 'google', 'libreoffice'] },
  { name: 'SLN', category: 'finance', syntax: '=SLN(10000000, 1000000, 5)', descriptionId: 'Penyusutan aset metode garis lurus (Straight-Line)', descriptionEn: 'Straight-line depreciation of an asset for one period', standards: ['excel', 'google', 'libreoffice'] },
];

export interface EvaluatedCell {
  raw: string;
  display: string;
  numeric: number | null;
  isFormula: boolean;
  error: string | null;
}

export function parseSheetNumericValue(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Indonesian / EU format: 1.000,50 or 1.250.000,75
  if (/^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/.test(trimmed)) {
    const normalized = trimmed.replace(/\./g, '').replace(',', '.');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
  }

  // Indonesian dot-grouped integer: 1.000.000
  if (/^[+-]?\d{1,3}(?:\.\d{3}){2,}$/.test(trimmed)) {
    const normalized = trimmed.replace(/\./g, '');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
  }

  // Single comma decimal without dot: 12,5 or 0,75
  if (/^[+-]?\d+,\d{1,2}$/.test(trimmed) || /^[+-]?\d+,\d{4,}$/.test(trimmed)) {
    const normalized = trimmed.replace(',', '.');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
  }

  // US / standard format: 1,000.50 or 1,250,000
  if (/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(trimmed)) {
    const normalized = trimmed.replace(/,/g, '');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
  }

  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) {
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }

  return null;
}

type FormulaVal = number | string | boolean;

function toNumber(v: FormulaVal): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const parsed = parseSheetNumericValue(String(v));
  if (parsed !== null) return parsed;
  if (String(v).trim() === '') return 0;
  throw new Error('#VALUE!');
}

function toBool(v: FormulaVal): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = String(v).trim().toUpperCase();
  if (s === 'TRUE' || s === 'BENAR') return true;
  if (s === 'FALSE' || s === 'SALAH' || s === '' || s === '0') return false;
  return true;
}

function splitTopLevelArgs(argsRaw: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let inQuote = false;
  let current = '';
  for (let i = 0; i < argsRaw.length; i++) {
    const ch = argsRaw[i];
    if (ch === '"') {
      if (inQuote && argsRaw[i + 1] === '"') {
        current += '""';
        i++;
      } else {
        inQuote = !inQuote;
        current += ch;
      }
      continue;
    }
    if (!inQuote) {
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      else if ((ch === ',' || ch === ';') && depth === 0) {
        args.push(current.trim());
        current = '';
        continue;
      }
    }
    current += ch;
  }
  if (current.trim().length > 0 || args.length > 0) {
    args.push(current.trim());
  }
  return args;
}

function matchCriteria(cellVal: FormulaVal, criteriaRaw: FormulaVal): boolean {
  const critStr = String(criteriaRaw).trim();
  const opMatch = /^(>=|<=|<>|!=|=|>|<)\s*(.+)$/.exec(critStr);
  if (opMatch) {
    const op = opMatch[1];
    const rhsRaw = opMatch[2].trim();
    const rhsNum = parseSheetNumericValue(rhsRaw);
    const lhsNum = typeof cellVal === 'number' ? cellVal : parseSheetNumericValue(String(cellVal));
    if (rhsNum !== null && lhsNum !== null) {
      if (op === '>=') return lhsNum >= rhsNum;
      if (op === '<=') return lhsNum <= rhsNum;
      if (op === '<>' || op === '!=') return lhsNum !== rhsNum;
      if (op === '=') return lhsNum === rhsNum;
      if (op === '>') return lhsNum > rhsNum;
      if (op === '<') return lhsNum < rhsNum;
    }
    const a = String(cellVal).toLowerCase();
    const b = rhsRaw.toLowerCase();
    if (op === '=' ) return a === b;
    if (op === '<>' || op === '!=') return a !== b;
    if (op === '>') return a > b;
    if (op === '<') return a < b;
    if (op === '>=') return a >= b;
    if (op === '<=') return a <= b;
  }
  const critNum = parseSheetNumericValue(critStr);
  const lhsNum = typeof cellVal === 'number' ? cellVal : parseSheetNumericValue(String(cellVal));
  if (critNum !== null && lhsNum !== null) return lhsNum === critNum;
  return String(cellVal).trim().toLowerCase() === critStr.toLowerCase();
}

function isRangeExpr(arg: string): [string, string] | null {
  const m = /^\$?([A-Z]+\d+)\s*:\s*\$?([A-Z]+\d+)$/i.exec(arg.trim());
  if (!m) return null;
  return [m[1].toUpperCase(), m[2].toUpperCase()];
}

function formatNumberDisplay(resultNum: number): string {
  if (!Number.isFinite(resultNum)) return '#NUM!';
  return Number.isInteger(resultNum)
    ? resultNum.toLocaleString('en-US')
    : Number(resultNum.toFixed(4)).toLocaleString('en-US', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 4,
      });
}

export function evaluateCellValue(
  ref: string,
  cells: Record<string, string>,
  visiting: Set<string> = new Set(),
  memo: Map<string, EvaluatedCell> = new Map()
): EvaluatedCell {
  const key = ref.toUpperCase();
  const cached = memo.get(key);
  if (cached) return cached;

  const raw = cells[key] ?? '';
  const trimmed = raw.trim();

  if (!trimmed.startsWith('=')) {
    const numeric = parseSheetNumericValue(trimmed);
    const res: EvaluatedCell = {
      raw,
      display: raw,
      numeric,
      isFormula: false,
      error: null,
    };
    memo.set(key, res);
    return res;
  }

  if (visiting.has(key)) {
    return {
      raw,
      display: '#CYCLE!',
      numeric: null,
      isFormula: true,
      error: '#CYCLE!',
    };
  }

  const nextVisiting = new Set(visiting);
  nextVisiting.add(key);

  const evalRefCell = (cellRef: string): EvaluatedCell => {
    const clean = cellRef.replace(/\$/g, '').toUpperCase();
    return evaluateCellValue(clean, cells, nextVisiting, memo);
  };

  const resolveCellVal = (cellRef: string): FormulaVal => {
    const ev = evalRefCell(cellRef);
    if (ev.error) throw new Error(ev.error);
    if (ev.numeric !== null) return ev.numeric;
    return ev.display;
  };

  const collectNumericArgs = (args: string[]): number[] => {
    const nums: number[] = [];
    for (const arg of args) {
      if (!arg) continue;
      const rng = isRangeExpr(arg);
      if (rng) {
        for (const r of expandRange(rng[0], rng[1])) {
          const ev = evalRefCell(r);
          if (ev.error) throw new Error(ev.error);
          if (ev.numeric !== null) nums.push(ev.numeric);
        }
      } else {
        const val = evalFormulaExpr(arg);
        if (typeof val === 'number') nums.push(val);
        else if (typeof val === 'boolean') nums.push(val ? 1 : 0);
        else {
          const parsed = parseSheetNumericValue(val);
          if (parsed !== null) nums.push(parsed);
        }
      }
    }
    return nums;
  };

  const collectAllValues = (args: string[]): FormulaVal[] => {
    const vals: FormulaVal[] = [];
    for (const arg of args) {
      if (!arg) continue;
      const rng = isRangeExpr(arg);
      if (rng) {
        for (const r of expandRange(rng[0], rng[1])) {
          vals.push(resolveCellVal(r));
        }
      } else {
        vals.push(evalFormulaExpr(arg));
      }
    }
    return vals;
  };

  const evaluateFunction = (fnNameRaw: string, argsRaw: string): FormulaVal => {
    const fn = fnNameRaw.toUpperCase();
    const args = argsRaw.trim() === '' ? [] : splitTopLevelArgs(argsRaw);

    if (fn === 'IFERROR' || fn === 'IFNA') {
      try {
        return evalFormulaExpr(args[0] ?? '0');
      } catch (err) {
        if (fn === 'IFNA' && err instanceof Error && err.message !== '#N/A') {
          throw err;
        }
        return evalFormulaExpr(args[1] ?? '""');
      }
    }

    if (fn === 'IF') {
      const cond = toBool(evalFormulaExpr(args[0] ?? 'FALSE'));
      return cond
        ? evalFormulaExpr(args[1] ?? 'TRUE')
        : evalFormulaExpr(args[2] ?? 'FALSE');
    }

    if (fn === 'IFS') {
      for (let i = 0; i + 1 < args.length; i += 2) {
        if (toBool(evalFormulaExpr(args[i]))) {
          return evalFormulaExpr(args[i + 1]);
        }
      }
      throw new Error('#N/A');
    }

    if (fn === 'SWITCH') {
      if (args.length < 3) throw new Error('#VALUE!');
      const target = evalFormulaExpr(args[0]);
      let i = 1;
      while (i + 1 < args.length) {
        if (String(evalFormulaExpr(args[i])).toLowerCase() === String(target).toLowerCase()) {
          return evalFormulaExpr(args[i + 1]);
        }
        i += 2;
      }
      if (i < args.length) return evalFormulaExpr(args[i]);
      throw new Error('#N/A');
    }

    if (fn === 'AND') {
      return args.every((a) => toBool(evalFormulaExpr(a)));
    }
    if (fn === 'OR') {
      return args.some((a) => toBool(evalFormulaExpr(a)));
    }
    if (fn === 'XOR') {
      const truthCount = args.filter((a) => toBool(evalFormulaExpr(a))).length;
      return truthCount % 2 === 1;
    }
    if (fn === 'NOT') {
      return !toBool(evalFormulaExpr(args[0] ?? 'FALSE'));
    }

    if (fn === 'SUM') {
      return collectNumericArgs(args).reduce((a, b) => a + b, 0);
    }
    if (fn === 'PRODUCT') {
      const nums = collectNumericArgs(args);
      return nums.length === 0 ? 0 : nums.reduce((a, b) => a * b, 1);
    }
    if (fn === 'AVERAGE' || fn === 'AVG') {
      const nums = collectNumericArgs(args);
      if (nums.length === 0) throw new Error('#DIV/0!');
      return nums.reduce((a, b) => a + b, 0) / nums.length;
    }
    if (fn === 'MEDIAN') {
      const nums = collectNumericArgs(args).sort((a, b) => a - b);
      if (nums.length === 0) return 0;
      const mid = Math.floor(nums.length / 2);
      return nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
    }
    if (fn === 'MODE' || fn === 'MODE.SNGL') {
      const nums = collectNumericArgs(args);
      if (nums.length === 0) throw new Error('#N/A');
      const counts = new Map<number, number>();
      let best = nums[0];
      let bestCount = 0;
      for (const n of nums) {
        const c = (counts.get(n) || 0) + 1;
        counts.set(n, c);
        if (c > bestCount) {
          bestCount = c;
          best = n;
        }
      }
      return best;
    }
    if (fn === 'MIN') {
      const nums = collectNumericArgs(args);
      return nums.length === 0 ? 0 : Math.min(...nums);
    }
    if (fn === 'MAX') {
      const nums = collectNumericArgs(args);
      return nums.length === 0 ? 0 : Math.max(...nums);
    }
    if (fn === 'LARGE' || fn === 'SMALL') {
      const nums = collectNumericArgs([args[0] ?? '']);
      const k = Math.round(toNumber(evalFormulaExpr(args[1] ?? '1')));
      if (k < 1 || k > nums.length) throw new Error('#NUM!');
      const sorted = nums.sort((a, b) => (fn === 'LARGE' ? b - a : a - b));
      return sorted[k - 1];
    }
    if (fn === 'COUNT') {
      return collectNumericArgs(args).length;
    }
    if (fn === 'COUNTA') {
      return collectAllValues(args).filter((v) => String(v).trim() !== '').length;
    }
    if (fn === 'COUNTBLANK') {
      return collectAllValues(args).filter((v) => String(v).trim() === '').length;
    }
    if (fn === 'STDEV' || fn === 'STDEV.S' || fn === 'STDEV.P' || fn === 'VAR' || fn === 'VAR.S' || fn === 'VAR.P') {
      const nums = collectNumericArgs(args);
      const isPop = fn.endsWith('.P');
      if (nums.length < (isPop ? 1 : 2)) throw new Error('#DIV/0!');
      const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
      const variance =
        nums.reduce((a, b) => a + Math.pow(b - mean, 2), 0) /
        (isPop ? nums.length : nums.length - 1);
      return fn.startsWith('VAR') ? variance : Math.sqrt(variance);
    }

    if (fn === 'COUNTIF' || fn === 'SUMIF' || fn === 'AVERAGEIF') {
      const rng = isRangeExpr(args[0] ?? '');
      if (!rng) throw new Error('#VALUE!');
      const criteria = evalFormulaExpr(args[1] ?? '""');
      const evalRefs = expandRange(rng[0], rng[1]);
      const sumRng = args[2] ? isRangeExpr(args[2]) : null;
      const sumRefs = sumRng ? expandRange(sumRng[0], sumRng[1]) : evalRefs;
      let count = 0;
      let sum = 0;
      for (let i = 0; i < evalRefs.length; i++) {
        const val = resolveCellVal(evalRefs[i]);
        if (matchCriteria(val, criteria)) {
          count++;
          const targetRef = sumRefs[i];
          if (targetRef) {
            const ev = evalRefCell(targetRef);
            if (ev.numeric !== null) sum += ev.numeric;
          }
        }
      }
      if (fn === 'COUNTIF') return count;
      if (fn === 'SUMIF') return sum;
      if (count === 0) throw new Error('#DIV/0!');
      return sum / count;
    }

    // Math functions
    if (fn === 'ROUND' || fn === 'ROUNDUP' || fn === 'ROUNDDOWN') {
      const num = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const digits = args[1] ? Math.max(-6, Math.min(8, Math.round(toNumber(evalFormulaExpr(args[1]))))) : 0;
      const factor = Math.pow(10, digits);
      if (fn === 'ROUNDUP') return (num >= 0 ? Math.ceil(num * factor) : Math.floor(num * factor)) / factor;
      if (fn === 'ROUNDDOWN') return (num >= 0 ? Math.floor(num * factor) : Math.ceil(num * factor)) / factor;
      return Math.round(num * factor) / factor;
    }
    if (fn === 'FLOOR') {
      const n = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const sig = args[1] ? toNumber(evalFormulaExpr(args[1])) : 1;
      if (sig === 0) throw new Error('#DIV/0!');
      return Math.floor(n / sig) * sig;
    }
    if (fn === 'CEILING') {
      const n = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const sig = args[1] ? toNumber(evalFormulaExpr(args[1])) : 1;
      if (sig === 0) throw new Error('#DIV/0!');
      return Math.ceil(n / sig) * sig;
    }
    if (fn === 'ABS') return Math.abs(toNumber(evalFormulaExpr(args[0] ?? '0')));
    if (fn === 'SIGN') return Math.sign(toNumber(evalFormulaExpr(args[0] ?? '0')));
    if (fn === 'INT') return Math.floor(toNumber(evalFormulaExpr(args[0] ?? '0')));
    if (fn === 'TRUNC') {
      const num = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const digits = args[1] ? Math.max(-6, Math.min(8, Math.round(toNumber(evalFormulaExpr(args[1]))))) : 0;
      const factor = Math.pow(10, digits);
      return Math.trunc(num * factor) / factor;
    }
    if (fn === 'SQRT') {
      const n = toNumber(evalFormulaExpr(args[0] ?? '0'));
      if (n < 0) throw new Error('#NUM!');
      return Math.sqrt(n);
    }
    if (fn === 'POWER') {
      return Math.pow(toNumber(evalFormulaExpr(args[0] ?? '0')), toNumber(evalFormulaExpr(args[1] ?? '1')));
    }
    if (fn === 'MOD') {
      const a = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const b = toNumber(evalFormulaExpr(args[1] ?? '1'));
      if (b === 0) throw new Error('#DIV/0!');
      return ((a % b) + b) % b;
    }
    if (fn === 'QUOTIENT') {
      const a = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const b = toNumber(evalFormulaExpr(args[1] ?? '1'));
      if (b === 0) throw new Error('#DIV/0!');
      return Math.trunc(a / b);
    }
    if (fn === 'PI') return Math.PI;
    if (fn === 'DEGREES') return (toNumber(evalFormulaExpr(args[0] ?? '0')) * 180) / Math.PI;
    if (fn === 'RADIANS') return (toNumber(evalFormulaExpr(args[0] ?? '0')) * Math.PI) / 180;
    if (fn === 'FACT') {
      const n = Math.floor(toNumber(evalFormulaExpr(args[0] ?? '0')));
      if (n < 0 || n > 170) throw new Error('#NUM!');
      let res = 1;
      for (let k = 2; k <= n; k++) res *= k;
      return res;
    }
    if (fn === 'RAND') return 0.5;
    if (fn === 'RANDBETWEEN') {
      const low = Math.ceil(toNumber(evalFormulaExpr(args[0] ?? '0')));
      const high = Math.floor(toNumber(evalFormulaExpr(args[1] ?? '100')));
      if (low > high) throw new Error('#NUM!');
      return Math.floor((low + high) / 2);
    }
    if (fn === 'LOG') {
      const x = toNumber(evalFormulaExpr(args[0] ?? '1'));
      const base = args[1] ? toNumber(evalFormulaExpr(args[1])) : 10;
      if (x <= 0 || base <= 0 || base === 1) throw new Error('#NUM!');
      return Math.log(x) / Math.log(base);
    }
    if (fn === 'LOG10') {
      const x = toNumber(evalFormulaExpr(args[0] ?? '1'));
      if (x <= 0) throw new Error('#NUM!');
      return Math.log10(x);
    }
    if (fn === 'LN') {
      const x = toNumber(evalFormulaExpr(args[0] ?? '1'));
      if (x <= 0) throw new Error('#NUM!');
      return Math.log(x);
    }
    if (fn === 'EXP') return Math.exp(toNumber(evalFormulaExpr(args[0] ?? '0')));
    if (fn === 'SIN') return Math.sin(toNumber(evalFormulaExpr(args[0] ?? '0')));
    if (fn === 'COS') return Math.cos(toNumber(evalFormulaExpr(args[0] ?? '0')));
    if (fn === 'TAN') return Math.tan(toNumber(evalFormulaExpr(args[0] ?? '0')));

    // Text functions
    if (fn === 'CONCAT' || fn === 'CONCATENATE') {
      return collectAllValues(args).map((v) => String(v)).join('');
    }
    if (fn === 'TEXTJOIN') {
      const delim = String(evalFormulaExpr(args[0] ?? '""'));
      const ignoreEmpty = toBool(evalFormulaExpr(args[1] ?? 'TRUE'));
      const vals = collectAllValues(args.slice(2)).map((v) => String(v));
      return (ignoreEmpty ? vals.filter((s) => s.trim() !== '') : vals).join(delim);
    }
    if (fn === 'LEFT') {
      const s = String(evalFormulaExpr(args[0] ?? '""'));
      const n = args[1] ? Math.max(0, Math.round(toNumber(evalFormulaExpr(args[1])))) : 1;
      return s.slice(0, n);
    }
    if (fn === 'RIGHT') {
      const s = String(evalFormulaExpr(args[0] ?? '""'));
      const n = args[1] ? Math.max(0, Math.round(toNumber(evalFormulaExpr(args[1])))) : 1;
      return n === 0 ? '' : s.slice(-n);
    }
    if (fn === 'MID') {
      const s = String(evalFormulaExpr(args[0] ?? '""'));
      const start = Math.max(1, Math.round(toNumber(evalFormulaExpr(args[1] ?? '1')))) - 1;
      const len = Math.max(0, Math.round(toNumber(evalFormulaExpr(args[2] ?? '0'))));
      return s.slice(start, start + len);
    }
    if (fn === 'LEN') return String(evalFormulaExpr(args[0] ?? '""')).length;
    if (fn === 'UPPER') return String(evalFormulaExpr(args[0] ?? '""')).toUpperCase();
    if (fn === 'LOWER') return String(evalFormulaExpr(args[0] ?? '""')).toLowerCase();
    if (fn === 'TRIM') return String(evalFormulaExpr(args[0] ?? '""')).trim().replace(/\s+/g, ' ');
    if (fn === 'PROPER') {
      return String(evalFormulaExpr(args[0] ?? '""')).replace(/\b\w/g, (c) => c.toUpperCase());
    }
    if (fn === 'SUBSTITUTE') {
      const src = String(evalFormulaExpr(args[0] ?? '""'));
      const oldText = String(evalFormulaExpr(args[1] ?? '""'));
      const newText = String(evalFormulaExpr(args[2] ?? '""'));
      if (!oldText) return src;
      return src.split(oldText).join(newText);
    }
    if (fn === 'REPLACE') {
      const src = String(evalFormulaExpr(args[0] ?? '""'));
      const start = Math.max(1, Math.round(toNumber(evalFormulaExpr(args[1] ?? '1')))) - 1;
      const count = Math.max(0, Math.round(toNumber(evalFormulaExpr(args[2] ?? '0'))));
      const newText = String(evalFormulaExpr(args[3] ?? '""'));
      return src.slice(0, start) + newText + src.slice(start + count);
    }
    if (fn === 'REPT') {
      const txt = String(evalFormulaExpr(args[0] ?? '""'));
      const times = Math.max(0, Math.min(200, Math.round(toNumber(evalFormulaExpr(args[1] ?? '0')))));
      return txt.repeat(times);
    }
    if (fn === 'VALUE') {
      return toNumber(evalFormulaExpr(args[0] ?? '0'));
    }
    if (fn === 'FIND' || fn === 'SEARCH') {
      const needle = String(evalFormulaExpr(args[0] ?? '""'));
      const hay = String(evalFormulaExpr(args[1] ?? '""'));
      const startPos = args[2] ? Math.max(1, Math.round(toNumber(evalFormulaExpr(args[2])))) - 1 : 0;
      const idx =
        fn === 'SEARCH'
          ? hay.toLowerCase().indexOf(needle.toLowerCase(), startPos)
          : hay.indexOf(needle, startPos);
      if (idx === -1) throw new Error('#VALUE!');
      return idx + 1;
    }
    if (fn === 'TEXT') {
      const val = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const fmt = String(evalFormulaExpr(args[1] ?? '"0"'));
      if (fmt.includes('%')) return `${(val * 100).toFixed(1)}%`;
      const decMatch = /\.(0+)/.exec(fmt);
      const dec = decMatch ? decMatch[1].length : 0;
      return val.toFixed(dec);
    }

    // Date functions
    if (fn === 'TODAY') return new Date().toISOString().slice(0, 10);
    if (fn === 'NOW') return new Date().toISOString().replace('T', ' ').slice(0, 16);
    if (fn === 'DATE') {
      const y = Math.round(toNumber(evalFormulaExpr(args[0] ?? '2026')));
      const m = Math.round(toNumber(evalFormulaExpr(args[1] ?? '1')));
      const d = Math.round(toNumber(evalFormulaExpr(args[2] ?? '1')));
      const dt = new Date(Date.UTC(y, m - 1, d));
      if (Number.isNaN(dt.getTime())) throw new Error('#VALUE!');
      return dt.toISOString().slice(0, 10);
    }
    if (fn === 'DAYS') {
      const dEnd = new Date(String(evalFormulaExpr(args[0] ?? '""')));
      const dStart = new Date(String(evalFormulaExpr(args[1] ?? '""')));
      if (Number.isNaN(dEnd.getTime()) || Number.isNaN(dStart.getTime())) throw new Error('#VALUE!');
      return Math.round((dEnd.getTime() - dStart.getTime()) / 86_400_000);
    }
    if (fn === 'YEAR' || fn === 'MONTH' || fn === 'DAY' || fn === 'WEEKDAY') {
      const rawDate = String(evalFormulaExpr(args[0] ?? '""'));
      const d = new Date(rawDate);
      if (Number.isNaN(d.getTime())) throw new Error('#VALUE!');
      if (fn === 'YEAR') return d.getUTCFullYear();
      if (fn === 'MONTH') return d.getUTCMonth() + 1;
      if (fn === 'WEEKDAY') return d.getUTCDay() + 1;
      return d.getUTCDate();
    }

    // Lookup functions
    if (fn === 'VLOOKUP') {
      const lookupVal = evalFormulaExpr(args[0] ?? '""');
      const rng = isRangeExpr(args[1] ?? '');
      if (!rng) throw new Error('#REF!');
      const colIdx = Math.round(toNumber(evalFormulaExpr(args[2] ?? '1')));
      const matrix = expandRangeMatrix(rng[0], rng[1]);
      if (colIdx < 1 || (matrix[0] && colIdx > matrix[0].length)) throw new Error('#REF!');
      const needle = String(lookupVal).trim().toLowerCase();
      for (const row of matrix) {
        const firstVal = resolveCellVal(row[0]);
        if (String(firstVal).trim().toLowerCase() === needle) {
          return resolveCellVal(row[colIdx - 1]);
        }
      }
      throw new Error('#N/A');
    }

    if (fn === 'HLOOKUP') {
      const lookupVal = evalFormulaExpr(args[0] ?? '""');
      const rng = isRangeExpr(args[1] ?? '');
      if (!rng) throw new Error('#REF!');
      const rowIdx = Math.round(toNumber(evalFormulaExpr(args[2] ?? '1')));
      const matrix = expandRangeMatrix(rng[0], rng[1]);
      if (rowIdx < 1 || rowIdx > matrix.length || !matrix[0]) throw new Error('#REF!');
      const needle = String(lookupVal).trim().toLowerCase();
      for (let c = 0; c < matrix[0].length; c++) {
        const topVal = resolveCellVal(matrix[0][c]);
        if (String(topVal).trim().toLowerCase() === needle) {
          return resolveCellVal(matrix[rowIdx - 1][c]);
        }
      }
      throw new Error('#N/A');
    }

    if (fn === 'XLOOKUP') {
      const lookupVal = evalFormulaExpr(args[0] ?? '""');
      const searchRng = isRangeExpr(args[1] ?? '');
      const returnRng = isRangeExpr(args[2] ?? '');
      if (!searchRng || !returnRng) throw new Error('#REF!');
      const searchRefs = expandRange(searchRng[0], searchRng[1]);
      const returnRefs = expandRange(returnRng[0], returnRng[1]);
      const needle = String(lookupVal).trim().toLowerCase();
      for (let i = 0; i < searchRefs.length; i++) {
        if (String(resolveCellVal(searchRefs[i])).trim().toLowerCase() === needle) {
          return returnRefs[i] ? resolveCellVal(returnRefs[i]) : '';
        }
      }
      if (args[3] !== undefined) return evalFormulaExpr(args[3]);
      throw new Error('#N/A');
    }

    if (fn === 'CHOOSE') {
      const idx = Math.round(toNumber(evalFormulaExpr(args[0] ?? '1')));
      if (idx < 1 || idx >= args.length) throw new Error('#VALUE!');
      return evalFormulaExpr(args[idx]);
    }

    if (fn === 'INDEX') {
      const rng = isRangeExpr(args[0] ?? '');
      if (!rng) throw new Error('#REF!');
      const matrix = expandRangeMatrix(rng[0], rng[1]);
      const rIdx = Math.round(toNumber(evalFormulaExpr(args[1] ?? '1'))) - 1;
      const cIdx = args[2] ? Math.round(toNumber(evalFormulaExpr(args[2]))) - 1 : 0;
      const refAt = matrix[rIdx]?.[cIdx];
      if (!refAt) throw new Error('#REF!');
      return resolveCellVal(refAt);
    }

    if (fn === 'MATCH') {
      const lookupVal = evalFormulaExpr(args[0] ?? '""');
      const rng = isRangeExpr(args[1] ?? '');
      if (!rng) throw new Error('#N/A');
      const refs = expandRange(rng[0], rng[1]);
      const needle = String(lookupVal).trim().toLowerCase();
      for (let i = 0; i < refs.length; i++) {
        if (String(resolveCellVal(refs[i])).trim().toLowerCase() === needle) {
          return i + 1;
        }
      }
      throw new Error('#N/A');
    }

    // Financial functions
    if (fn === 'PMT') {
      const rate = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const nper = toNumber(evalFormulaExpr(args[1] ?? '1'));
      const pv = toNumber(evalFormulaExpr(args[2] ?? '0'));
      const fv = args[3] ? toNumber(evalFormulaExpr(args[3])) : 0;
      if (nper === 0) throw new Error('#DIV/0!');
      if (rate === 0) return -(pv + fv) / nper;
      const pvif = Math.pow(1 + rate, nper);
      return (-rate * (pv * pvif + fv)) / (pvif - 1);
    }

    if (fn === 'FV') {
      const rate = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const nper = toNumber(evalFormulaExpr(args[1] ?? '0'));
      const pmt = toNumber(evalFormulaExpr(args[2] ?? '0'));
      const pv = args[3] ? toNumber(evalFormulaExpr(args[3])) : 0;
      if (rate === 0) return -(pv + pmt * nper);
      const pvif = Math.pow(1 + rate, nper);
      return -(pv * pvif + (pmt * (pvif - 1)) / rate);
    }

    if (fn === 'PV') {
      const rate = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const nper = toNumber(evalFormulaExpr(args[1] ?? '0'));
      const pmt = toNumber(evalFormulaExpr(args[2] ?? '0'));
      const fv = args[3] ? toNumber(evalFormulaExpr(args[3])) : 0;
      if (rate === 0) return -(fv + pmt * nper);
      const pvif = Math.pow(1 + rate, nper);
      return -(fv + (pmt * (pvif - 1)) / rate) / pvif;
    }

    if (fn === 'NPV') {
      const rate = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const cashflows = collectNumericArgs(args.slice(1));
      return cashflows.reduce((acc, cf, idx) => acc + cf / Math.pow(1 + rate, idx + 1), 0);
    }

    if (fn === 'IRR') {
      const cashflows = collectNumericArgs(args);
      if (cashflows.length < 2) throw new Error('#NUM!');
      let guess = 0.1;
      for (let iter = 0; iter < 50; iter++) {
        let npv = 0;
        let dNpv = 0;
        for (let t = 0; t < cashflows.length; t++) {
          const denom = Math.pow(1 + guess, t);
          npv += cashflows[t] / denom;
          if (t > 0) dNpv -= (t * cashflows[t]) / Math.pow(1 + guess, t + 1);
        }
        if (Math.abs(npv) < 1e-7) return guess;
        if (Math.abs(dNpv) < 1e-9) break;
        guess -= npv / dNpv;
      }
      return guess;
    }

    if (fn === 'SLN') {
      const cost = toNumber(evalFormulaExpr(args[0] ?? '0'));
      const salvage = toNumber(evalFormulaExpr(args[1] ?? '0'));
      const life = toNumber(evalFormulaExpr(args[2] ?? '1'));
      if (life === 0) throw new Error('#DIV/0!');
      return (cost - salvage) / life;
    }

    throw new Error('#NAME?');
  };

  // Safe recursive-descent formula parser (supports strings, booleans, comparisons, arithmetic, cell refs, functions)
  const evalFormulaExpr = (source: string): FormulaVal => {
    const src = source.trim();
    if (!src) return 0;

    type Tok =
      | { kind: 'num'; val: number }
      | { kind: 'str'; val: string }
      | { kind: 'bool'; val: boolean }
      | { kind: 'ref'; val: string }
      | { kind: 'fn'; name: string; rawArgs: string }
      | { kind: 'op'; val: string };

    const tokens: Tok[] = [];
    let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      // String literal
      if (ch === '"') {
        i++;
        let s = '';
        while (i < src.length) {
          if (src[i] === '"' && src[i + 1] === '"') {
            s += '"';
            i += 2;
          } else if (src[i] === '"') {
            i++;
            break;
          } else {
            s += src[i++];
          }
        }
        tokens.push({ kind: 'str', val: s });
        continue;
      }
      // Two-char comparison operators
      const two = src.slice(i, i + 2);
      if (two === '>=' || two === '<=' || two === '<>' || two === '!=') {
        tokens.push({ kind: 'op', val: two });
        i += 2;
        continue;
      }
      if ('+-*/^()=<>&'.includes(ch)) {
        tokens.push({ kind: 'op', val: ch });
        i++;
        continue;
      }
      // Number
      if (/[0-9.]/.test(ch)) {
        let numStr = '';
        while (i < src.length && /[0-9.]/.test(src[i])) numStr += src[i++];
        const n = Number(numStr);
        if (Number.isNaN(n)) throw new Error('#VALUE!');
        tokens.push({ kind: 'num', val: n });
        continue;
      }
      // Identifier (function call, cell ref, or TRUE/FALSE)
      if (/[A-Za-z_$]/.test(ch)) {
        let ident = '';
        while (i < src.length && /[A-Za-z0-9_.$]/.test(src[i])) ident += src[i++];
        // Skip optional whitespace before '('
        let look = i;
        while (look < src.length && /\s/.test(src[look])) look++;
        if (src[look] === '(') {
          let depth = 0;
          let inQ = false;
          let j = look + 1;
          while (j < src.length) {
            if (src[j] === '"') {
              if (inQ && src[j + 1] === '"') {
                j += 2;
                continue;
              }
              inQ = !inQ;
            } else if (!inQ) {
              if (src[j] === '(') depth++;
              else if (src[j] === ')') {
                if (depth === 0) break;
                depth--;
              }
            }
            j++;
          }
          if (src[j] !== ')') throw new Error('#ERR!');
          const rawArgs = src.slice(look + 1, j);
          tokens.push({ kind: 'fn', name: ident, rawArgs });
          i = j + 1;
          continue;
        }
        const upper = ident.toUpperCase();
        if (upper === 'TRUE') {
          tokens.push({ kind: 'bool', val: true });
        } else if (upper === 'FALSE') {
          tokens.push({ kind: 'bool', val: false });
        } else if (parseCellRef(ident)) {
          tokens.push({ kind: 'ref', val: ident.replace(/\$/g, '').toUpperCase() });
        } else {
          throw new Error('#NAME?');
        }
        continue;
      }
      throw new Error('#NAME?');
    }

    let pos = 0;

    const parseComparison = (): FormulaVal => {
      let left = parseConcat();
      while (
        pos < tokens.length &&
        tokens[pos].kind === 'op' &&
        ['=', '<>', '!=', '<', '>', '<=', '>='].includes((tokens[pos] as { kind: 'op'; val: string }).val)
      ) {
        const op = (tokens[pos++] as { kind: 'op'; val: string }).val;
        const right = parseConcat();
        const lNum = typeof left === 'number' ? left : parseSheetNumericValue(String(left));
        const rNum = typeof right === 'number' ? right : parseSheetNumericValue(String(right));
        if (lNum !== null && rNum !== null) {
          if (op === '=') left = lNum === rNum;
          else if (op === '<>' || op === '!=') left = lNum !== rNum;
          else if (op === '<') left = lNum < rNum;
          else if (op === '>') left = lNum > rNum;
          else if (op === '<=') left = lNum <= rNum;
          else if (op === '>=') left = lNum >= rNum;
        } else {
          const ls = String(left).toLowerCase();
          const rs = String(right).toLowerCase();
          if (op === '=') left = ls === rs;
          else if (op === '<>' || op === '!=') left = ls !== rs;
          else if (op === '<') left = ls < rs;
          else if (op === '>') left = ls > rs;
          else if (op === '<=') left = ls <= rs;
          else if (op === '>=') left = ls >= rs;
        }
      }
      return left;
    };

    const parseConcat = (): FormulaVal => {
      let left = parseAddSub();
      while (pos < tokens.length && tokens[pos].kind === 'op' && (tokens[pos] as { kind: 'op'; val: string }).val === '&') {
        pos++;
        const right = parseAddSub();
        left = `${String(left)}${String(right)}`;
      }
      return left;
    };

    const parseAddSub = (): FormulaVal => {
      let left = parseMulDiv();
      while (
        pos < tokens.length &&
        tokens[pos].kind === 'op' &&
        ((tokens[pos] as { kind: 'op'; val: string }).val === '+' ||
          (tokens[pos] as { kind: 'op'; val: string }).val === '-')
      ) {
        const op = (tokens[pos++] as { kind: 'op'; val: string }).val;
        const right = parseMulDiv();
        left = op === '+' ? toNumber(left) + toNumber(right) : toNumber(left) - toNumber(right);
      }
      return left;
    };

    const parseMulDiv = (): FormulaVal => {
      let left = parsePower();
      while (
        pos < tokens.length &&
        tokens[pos].kind === 'op' &&
        ((tokens[pos] as { kind: 'op'; val: string }).val === '*' ||
          (tokens[pos] as { kind: 'op'; val: string }).val === '/')
      ) {
        const op = (tokens[pos++] as { kind: 'op'; val: string }).val;
        const right = parsePower();
        const rNum = toNumber(right);
        if (op === '/') {
          if (rNum === 0) throw new Error('#DIV/0!');
          left = toNumber(left) / rNum;
        } else {
          left = toNumber(left) * rNum;
        }
      }
      return left;
    };

    const parsePower = (): FormulaVal => {
      let left = parseUnary();
      while (
        pos < tokens.length &&
        tokens[pos].kind === 'op' &&
        (tokens[pos] as { kind: 'op'; val: string }).val === '^'
      ) {
        pos++;
        const right = parseUnary();
        left = Math.pow(toNumber(left), toNumber(right));
      }
      return left;
    };

    const parseUnary = (): FormulaVal => {
      const tok = tokens[pos];
      if (!tok) throw new Error('#ERR!');
      if (tok.kind === 'op' && tok.val === '+') {
        pos++;
        return toNumber(parseUnary());
      }
      if (tok.kind === 'op' && tok.val === '-') {
        pos++;
        return -toNumber(parseUnary());
      }
      if (tok.kind === 'op' && tok.val === '(') {
        pos++;
        const val = parseComparison();
        const closing = tokens[pos];
        if (!closing || closing.kind !== 'op' || closing.val !== ')') throw new Error('#ERR!');
        pos++;
        return val;
      }
      pos++;
      if (tok.kind === 'num') return tok.val;
      if (tok.kind === 'str') return tok.val;
      if (tok.kind === 'bool') return tok.val;
      if (tok.kind === 'ref') return resolveCellVal(tok.val);
      if (tok.kind === 'fn') return evaluateFunction(tok.name, tok.rawArgs);
      throw new Error('#ERR!');
    };

    const out = parseComparison();
    if (pos !== tokens.length) throw new Error('#ERR!');
    return out;
  };

  try {
    const formula = trimmed.slice(1).trim();
    const val = evalFormulaExpr(formula);
    if (typeof val === 'number') {
      const evaluated: EvaluatedCell = {
        raw,
        display: formatNumberDisplay(val),
        numeric: Number.isFinite(val) ? val : null,
        isFormula: true,
        error: Number.isFinite(val) ? null : '#NUM!',
      };
      memo.set(key, evaluated);
      return evaluated;
    }
    if (typeof val === 'boolean') {
      const evaluated: EvaluatedCell = {
        raw,
        display: val ? 'TRUE' : 'FALSE',
        numeric: null,
        isFormula: true,
        error: null,
      };
      memo.set(key, evaluated);
      return evaluated;
    }
    const evaluated: EvaluatedCell = {
      raw,
      display: String(val),
      numeric: parseSheetNumericValue(String(val)),
      isFormula: true,
      error: null,
    };
    memo.set(key, evaluated);
    return evaluated;
  } catch (err) {
    const code = err instanceof Error && err.message.startsWith('#') ? err.message : '#ERR!';
    const failed: EvaluatedCell = {
      raw,
      display: code,
      numeric: null,
      isFormula: true,
      error: code,
    };
    memo.set(key, failed);
    return failed;
  }
}

export function evaluateSheet(sheet: SheetData): Record<string, EvaluatedCell> {
  const memo = new Map<string, EvaluatedCell>();
  const output: Record<string, EvaluatedCell> = {};
  for (let r = 0; r < sheet.rows; r++) {
    for (let c = 0; c < sheet.columns; c++) {
      const ref = formatCellRef(c, r);
      if (sheet.cells[ref] !== undefined) {
        output[ref] = evaluateCellValue(ref, sheet.cells, new Set(), memo);
      }
    }
  }
  return output;
}

export function sheetToCsv(sheet: SheetData, useEvaluated = true): string {
  const evaluated = useEvaluated ? evaluateSheet(sheet) : null;
  const lines: string[] = [];
  for (let r = 0; r < sheet.rows; r++) {
    const rowValues: string[] = [];
    let hasValue = false;
    for (let c = 0; c < sheet.columns; c++) {
      const ref = formatCellRef(c, r);
      const raw = sheet.cells[ref] ?? '';
      const val =
        useEvaluated && evaluated?.[ref]
          ? evaluated[ref].numeric !== null && evaluated[ref].isFormula
            ? String(evaluated[ref].numeric)
            : evaluated[ref].display
          : raw;
      if (val !== '') hasValue = true;
      const escaped = /[",\n]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val;
      rowValues.push(escaped);
    }
    if (hasValue || r < 5) {
      lines.push(rowValues.join(','));
    }
  }
  return lines.join('\n');
}

export function parseCsvToSheet(csvText: string): SheetData {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentField);
        currentField = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  const maxCols = Math.max(6, ...rows.map((r) => r.length));
  const totalRows = Math.max(12, rows.length + 2);
  const cells: Record<string, string> = {};

  rows.forEach((row, rIdx) => {
    row.forEach((val, cIdx) => {
      if (val !== '') {
        cells[formatCellRef(cIdx, rIdx)] = val;
      }
    });
  });

  return {
    columns: Math.min(26, maxCols),
    rows: Math.min(100, totalRows),
    cells,
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function sheetToExcelXml(title: string, sheet: SheetData): string {
  const evaluated = evaluateSheet(sheet);
  const rowsXml: string[] = [];

  for (let r = 0; r < sheet.rows; r++) {
    const cellsXml: string[] = [];
    for (let c = 0; c < sheet.columns; c++) {
      const ref = formatCellRef(c, r);
      const ev = evaluated[ref];
      if (!ev || ev.raw === '') {
        cellsXml.push('<Cell><Data ss:Type="String"></Data></Cell>');
      } else if (ev.numeric !== null && !ev.error) {
        cellsXml.push(`<Cell><Data ss:Type="Number">${ev.numeric}</Data></Cell>`);
      } else {
        cellsXml.push(`<Cell><Data ss:Type="String">${escapeXml(ev.display)}</Data></Cell>`);
      }
    }
    rowsXml.push(`<Row>${cellsXml.join('')}</Row>`);
  }

  const safeSheetName = escapeXml(title.slice(0, 31) || 'VZ Sheet');
  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="${safeSheetName}">
    <Table>
      ${rowsXml.join('\n      ')}
    </Table>
  </Worksheet>
</Workbook>`;
}
