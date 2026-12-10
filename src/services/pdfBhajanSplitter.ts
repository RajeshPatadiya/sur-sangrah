export interface ExtractedPdfPage {
  pageNumber: number;
  text: string;
  ocrUsed: boolean;
}

export interface ParsedPdfBhajanCandidate {
  id: string;
  pageNumber: number;
  title: string;
  saakhiDoha: string;
  lyrics: string;
  entryType: 'bhajan' | 'santvani' | 'song';
  suggestedCategorySlug: string;
  poetWriter: string;
  raagName: string;
  taal: string;
  selected: boolean;
}

const KNOWN_POETS = [
  'નરસિંહ',
  'નરસિંહ મહેતા',
  'મીરાં',
  'મીરાંબાઈ',
  'કબીર',
  'દાસી જીવણ',
  'ગંગાસતી',
  'પાનબાઈ',
  'ભોજા ભગત',
  'સુરદાસ',
  'તુલસીદાસ',
  'રવિ સાહેબ',
  'ભાણ સાહેબ',
  'મોરાર સાહેબ',
  'જેસલ',
  'તોરલ',
  'રામદેવ',
  'મૂળદાસ',
  'Narsinh',
  'Meera',
  'Kabir',
  'Dasi Jivan',
  'Gangasati',
];

function detectCategoryAndEntryType(text: string): {
  entryType: ParsedPdfBhajanCandidate['entryType'];
  suggestedCategorySlug: string;
} {
  const lower = text.toLowerCase();
  if (lower.includes('સંતવાણી') || lower.includes('santvani') || lower.includes('વાણી')) {
    return { entryType: 'santvani', suggestedCategorySlug: 'santvani' };
  }
  if (lower.includes('આરતી') || lower.includes('aarti')) {
    return { entryType: 'bhajan', suggestedCategorySlug: 'aarti' };
  }
  if (lower.includes('ધૂન') || lower.includes('dhun')) {
    return { entryType: 'bhajan', suggestedCategorySlug: 'dhun' };
  }
  if (lower.includes('પ્રભાતિ') || lower.includes('prabhatiy')) {
    return { entryType: 'bhajan', suggestedCategorySlug: 'prabhatiya' };
  }
  if (lower.includes('ગરબ') || lower.includes('garba')) {
    return { entryType: 'song', suggestedCategorySlug: 'garba' };
  }
  if (lower.includes('ગઝલ') || lower.includes('gazal') || lower.includes('ghazal')) {
    return { entryType: 'song', suggestedCategorySlug: 'gazal' };
  }
  if (lower.includes('લોકગીત') || lower.includes('lokgeet')) {
    return { entryType: 'song', suggestedCategorySlug: 'lokgeet' };
  }
  return { entryType: 'bhajan', suggestedCategorySlug: 'bhajan' };
}

function cleanHeadingPrefix(line: string): string {
  return line
    .replace(/^---+\s*Page\s*\d+\s*---+$/i, '')
    .replace(/^(?:ક્રમ|ભજન|bhajan|song|no\.?)\s*[-:.]?\s*[૦-૯0-9]+\s*[-:.)]*\s*/i, '')
    .replace(/^\(?[૦-૯0-9]{1,3}[.)\-:\]]\s*/, '')
    .trim();
}

function extractMetadataAndSaakhi(blockLines: string[], fallbackTitle: string): {
  title: string;
  saakhiDoha: string;
  lyrics: string;
  poetWriter: string;
  raagName: string;
  taal: string;
} {
  const cleanLines = blockLines.map((l) => l.trim()).filter((l) => Boolean(l));
  if (cleanLines.length === 0) {
    return { title: fallbackTitle, saakhiDoha: '', lyrics: '', poetWriter: '', raagName: '', taal: '' };
  }

  let title = cleanHeadingPrefix(cleanLines[0]);
  let bodyStartIdx = 1;
  if (!title && cleanLines.length > 1) {
    title = cleanHeadingPrefix(cleanLines[1]);
    bodyStartIdx = 2;
  }
  if (!title || title.length > 90) {
    title = cleanLines[0].slice(0, 72);
  }

  let raagName = '';
  let taal = '';
  let poetWriter = '';

  const remaining: string[] = [];
  for (let i = bodyStartIdx; i < cleanLines.length; i++) {
    const line = cleanLines[i];
    const raagMatch = line.match(/^(?:રાગ|raag|raga)\s*[:-]\s*(.+)$/i);
    if (raagMatch) {
      raagName = raagMatch[1].trim();
      continue;
    }
    const taalMatch = line.match(/^(?:તાલ|taal)\s*[:-]\s*(.+)$/i);
    if (taalMatch) {
      taal = taalMatch[1].trim();
      continue;
    }
    const poetMatch = line.match(/^(?:કવિ|રચયિતા|poet|writer|author)\s*[:-]\s*(.+)$/i);
    if (poetMatch) {
      poetWriter = poetMatch[1].trim();
      continue;
    }
    remaining.push(line);
  }

  // Detect poet Chhap in last few lines
  if (!poetWriter) {
    const tailText = remaining.slice(-3).join(' ');
    const foundPoet = KNOWN_POETS.find((p) => tailText.toLowerCase().includes(p.toLowerCase()));
    if (foundPoet) poetWriter = foundPoet;
  }

  // Extract explicit or structural Saakhi / Doha intro before Bhajan Tek/Mukhda
  let saakhiDoha = '';
  let lyricsLines = remaining;

  const saakhiHeaderIdx = remaining.findIndex((l) =>
    /^(?:સાખી|દોહો|દોહા|छंद|दोहा|साखी|saakhi|doha)\s*[:-]?/i.test(l)
  );
  const tekIdx = remaining.findIndex((l) =>
    /^(?:ટેક|ધ્રુવપદ|ભજન|મુખડું|tek|bhajan|mukhda)\s*[:-]?/i.test(l)
  );

  if (saakhiHeaderIdx >= 0 && saakhiHeaderIdx < 3) {
    const endIdx =
      tekIdx > saakhiHeaderIdx
        ? tekIdx
        : Math.min(remaining.length, saakhiHeaderIdx + 3);
    saakhiDoha = remaining
      .slice(saakhiHeaderIdx, endIdx)
      .join('\n')
      .replace(/^(?:સાખી|દોહો|દોહા|छंद|दोहा|साखी|saakhi|doha)\s*[:-]?\s*/i, '')
      .trim();
    const afterStart = tekIdx > saakhiHeaderIdx ? tekIdx : endIdx;
    lyricsLines = remaining
      .slice(afterStart)
      .map((l) => l.replace(/^(?:ટેક|ધ્રુવપદ|ભજન|મુખડું|tek|bhajan|mukhda)\s*[:-]?\s*/i, '').trim())
      .filter(Boolean);
  } else if (tekIdx > 0 && tekIdx <= 5) {
    saakhiDoha = remaining.slice(0, tekIdx).join('\n').trim();
    lyricsLines = remaining
      .slice(tekIdx)
      .map((l) => l.replace(/^(?:ટેક|ધ્રુવપદ|ભજન|મુખડું|tek|bhajan|mukhda)\s*[:-]?\s*/i, '').trim())
      .filter(Boolean);
  } else if (remaining.length >= 6 && /[॥।]{1,2}\s*$/.test(remaining[1] || '')) {
    saakhiDoha = remaining.slice(0, 2).join('\n').trim();
    lyricsLines = remaining.slice(2);
  }

  const lyrics = lyricsLines.join('\n').trim() || saakhiDoha;
  return { title, saakhiDoha, lyrics, poetWriter, raagName, taal };
}

/**
 * Splits extracted PDF / OCR text into individual separated Bhajan candidates
 * ready for review and import into Sur Sangrah.
 */
export function parseExtractedPdfTextToBhajans(
  pages: ExtractedPdfPage[] | string,
  bookTitle = 'PDF Book'
): ParsedPdfBhajanCandidate[] {
  const normalizedPages: ExtractedPdfPage[] =
    typeof pages === 'string'
      ? [{ pageNumber: 1, text: pages, ocrUsed: false }]
      : pages;

  const candidates: ParsedPdfBhajanCandidate[] = [];
  let runningIdx = 1;

  for (const pg of normalizedPages) {
    const raw = pg.text.replace(/\r\n/g, '\n').trim();
    if (!raw) continue;

    // Split by explicit separators (***, ===, ---) OR numbered headings OR triple newlines before short headings
    const lines = raw.split('\n');
    const chunks: string[][] = [];
    let current: string[] = [];

    const isBoundaryLine = (line: string, prevLineBlank: boolean): boolean => {
      const trimmed = line.trim();
      if (!trimmed) return false;
      if (/^([=\-*_]{3,}|[॥]{2,})$/.test(trimmed)) return true;
      if (/^(?:\(?[૦-૯0-9]{1,3}[.)\]]\s+\S+|(?:ભજન|bhajan|ક્રમ|દોહા|સાખી)\s*[૦-૯0-9]+\b)/i.test(trimmed)) {
        return true;
      }
      if (prevLineBlank && current.length >= 4 && trimmed.length <= 52 && !/[.,;!?।]$/.test(trimmed)) {
        return true;
      }
      return false;
    };

    let prevBlank = false;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        if (current.length > 0) current.push('');
        prevBlank = true;
        continue;
      }
      if (isBoundaryLine(trimmed, prevBlank) && current.filter(Boolean).length >= 2) {
        chunks.push(current);
        current = [];
        if (!/^([=\-*_]{3,}|[॥]{2,})$/.test(trimmed)) {
          current.push(trimmed);
        }
      } else {
        if (!/^([=\-*_]{3,}|[॥]{2,})$/.test(trimmed)) {
          current.push(trimmed);
        }
      }
      prevBlank = false;
    }
    if (current.filter(Boolean).length > 0) {
      chunks.push(current);
    }

    for (const chunkLines of chunks) {
      const parsed = extractMetadataAndSaakhi(
        chunkLines,
        `${bookTitle} • Page ${pg.pageNumber} (#${runningIdx})`
      );
      if (!parsed.lyrics && !parsed.saakhiDoha) continue;
      const detected = detectCategoryAndEntryType(`${parsed.title}\n${parsed.lyrics}`);
      candidates.push({
        id: `pdf_bhajan_${pg.pageNumber}_${runningIdx}`,
        pageNumber: pg.pageNumber,
        title: parsed.title,
        saakhiDoha: parsed.saakhiDoha,
        lyrics: parsed.lyrics,
        entryType: detected.entryType,
        suggestedCategorySlug: detected.suggestedCategorySlug,
        poetWriter: parsed.poetWriter,
        raagName: parsed.raagName,
        taal: parsed.taal,
        selected: true,
      });
      runningIdx += 1;
    }
  }

  return candidates;
}

export function formatExtractedPdfExport(
  pages: ExtractedPdfPage[],
  bookTitle: string,
  format: 'txt' | 'md' | 'json' | 'csv'
): { fileName: string; mimeType: string; content: string } {
  const safeBase =
    bookTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '_')
      .replace(/^_+|_+$/g, '') || 'pdf_extract';

  if (format === 'json') {
    const parsedBhajans = parseExtractedPdfTextToBhajans(pages, bookTitle);
    return {
      fileName: `${safeBase}_extracted.json`,
      mimeType: 'application/json',
      content: JSON.stringify(
        {
          title: bookTitle,
          extractedAt: new Date().toISOString(),
          totalPages: pages.length,
          pages,
          detectedBhajans: parsedBhajans,
        },
        null,
        2
      ),
    };
  }

  if (format === 'csv') {
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const rows = [
      ['Page', 'OCR Used', 'Extracted Text'].join(','),
      ...pages.map((p) => [String(p.pageNumber), p.ocrUsed ? 'yes' : 'no', esc(p.text)].join(',')),
    ];
    return {
      fileName: `${safeBase}_extracted.csv`,
      mimeType: 'text/csv',
      content: rows.join('\n'),
    };
  }

  if (format === 'md') {
    const md = [
      `# ${bookTitle}`,
      `_Extracted via Sur Sangrah PDF Reader (${new Date().toISOString()})_`,
      '',
      ...pages.map(
        (p) =>
          `## Page ${p.pageNumber}${p.ocrUsed ? ' (OCR)' : ''}\n\n${p.text || '_Empty page_'}\n`
      ),
    ].join('\n');
    return {
      fileName: `${safeBase}_extracted.md`,
      mimeType: 'text/markdown',
      content: md,
    };
  }

  const txt = pages
    .map((p) => `--- Page ${p.pageNumber}${p.ocrUsed ? ' [OCR]' : ''} ---\n${p.text}`)
    .join('\n\n');
  return {
    fileName: `${safeBase}_extracted.txt`,
    mimeType: 'text/plain',
    content: txt,
  };
}
