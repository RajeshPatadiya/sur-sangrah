import JSZip from 'jszip';
import type { Prahar, Raag } from '@/types/models';

export interface RaagSpreadsheetColumn {
  key: keyof ParsedRaagImportRow;
  header: string;
  required?: boolean;
  example: string;
  notes: string;
}

export interface ParsedRaagImportRow {
  rowNumber: number;
  name: string;
  gujaratiName: string;
  hindiName: string;
  thaat: string;
  jaati: string;
  vadi: string;
  samvadi: string;
  aaroh: string;
  avaroh: string;
  pakad: string;
  singingTime: string;
  praharId: string | null;
  praharName: string;
  moodRasa: string;
  category: string;
  description: string;
  specialCharacteristics: string;
  riyazNotes: string;
  colorHex: string;
}

export interface RaagSpreadsheetParseResult {
  format: 'xlsx' | 'csv';
  totalRows: number;
  rows: ParsedRaagImportRow[];
  errors: string[];
  headersDetected: string[];
}

export const RAAG_IMPORT_COLUMNS: RaagSpreadsheetColumn[] = [
  {
    key: 'name',
    header: 'name',
    required: true,
    example: 'Yaman (Kalyan)',
    notes: 'Required. Exact English Raag name (updates matching existing Raag name).',
  },
  {
    key: 'gujaratiName',
    header: 'gujaratiName',
    example: 'યમન (કલ્યાણ)',
    notes: 'Gujarati title displayed in Raag & Prahar cards.',
  },
  {
    key: 'hindiName',
    header: 'hindiName',
    example: 'यमन (कल्याण)',
    notes: 'Devanagari / Hindi title.',
  },
  {
    key: 'thaat',
    header: 'thaat',
    example: 'Kalyan',
    notes: 'Parent Thaat (Bilawal, Kalyan, Bhairav, Khamaj, Kafi, Marwa, Poorvi, Todi, Bhairavi, Asavari).',
  },
  {
    key: 'jaati',
    header: 'jaati',
    example: 'Sampurna-Sampurna',
    notes: 'e.g. Audav-Audav, Shadav-Sampurna, Sampurna-Sampurna.',
  },
  {
    key: 'vadi',
    header: 'vadi',
    example: 'Ga (G)',
    notes: 'Primary king note (Vadi Swar).',
  },
  {
    key: 'samvadi',
    header: 'samvadi',
    example: 'Ni (N)',
    notes: 'Secondary note (Samvadi Swar).',
  },
  {
    key: 'aaroh',
    header: 'aaroh',
    example: "N R G M' D N S'",
    notes: 'Ascending swar scale.',
  },
  {
    key: 'avaroh',
    header: 'avaroh',
    example: "S' N D P M' G R S",
    notes: 'Descending swar scale.',
  },
  {
    key: 'pakad',
    header: 'pakad',
    example: "N R G R S, P M' G R S",
    notes: 'Signature catching phrase.',
  },
  {
    key: 'praharName',
    header: 'praharName',
    example: 'Pratham Prahar (Night)',
    notes: 'Accepts Prahar ID (prahar-1..prahar-8), English name, or Gujarati Prahar name.',
  },
  {
    key: 'singingTime',
    header: 'singingTime',
    example: '18:00 - 21:00',
    notes: '24-hr window string; auto-filled from Prahar if left blank.',
  },
  {
    key: 'moodRasa',
    header: 'moodRasa',
    example: 'Bhakti, Shringar & Serenity',
    notes: 'Emotional flavor / Rasa.',
  },
  {
    key: 'category',
    header: 'category',
    example: 'Classical',
    notes: 'Classical, Bhajan Folk, Evening, Devotional, etc.',
  },
  {
    key: 'description',
    header: 'description',
    example: 'Evening Kalyana Thaat raag featuring Teevra Madhyam.',
    notes: 'Brief classical notes.',
  },
  {
    key: 'riyazNotes',
    header: 'riyazNotes',
    example: 'Practice N R G M\' D N S\' slowly with Tanpura in C#.',
    notes: 'Practice tips shown inside Raag detail.',
  },
];

export const RAAG_SAMPLE_ROWS: Record<string, string>[] = [
  {
    name: 'Yaman (Kalyan)',
    gujaratiName: 'યમન (કલ્યાણ)',
    hindiName: 'यमन (कल्याण)',
    thaat: 'Kalyan',
    jaati: 'Sampurna-Sampurna',
    vadi: 'Ga (G)',
    samvadi: 'Ni (N)',
    aaroh: "N R G M' D N S'",
    avaroh: "S' N D P M' G R S",
    pakad: "N R G R S, P M' G R S",
    praharName: 'Pratham Prahar (Night)',
    singingTime: '18:00 - 21:00',
    moodRasa: 'Bhakti & Serenity',
    category: 'Classical',
    description: 'Signature sunset Kalyana Thaat raag using Teevra Madhyam.',
    riyazNotes: 'Emphasize sustained Nishad and Teevra Ma.',
  },
  {
    name: 'Bhairav',
    gujaratiName: 'ભૈરવ',
    hindiName: 'भैरव',
    thaat: 'Bhairav',
    jaati: 'Sampurna-Sampurna',
    vadi: 'Dha (d)',
    samvadi: 'Re (r)',
    aaroh: "S r G M P d N S'",
    avaroh: "S' N d P M G r S",
    pakad: 'G M d P, G M r S',
    praharName: 'Pratham Prahar (Morning)',
    singingTime: '06:00 - 09:00',
    moodRasa: 'Gambhir & Bhakti',
    category: 'Classical',
    description: 'Majestic dawn raag with gentle oscillation on Komal Re and Komal Dha.',
    riyazNotes: 'Hold Komal Rishabh and Komal Dhaivat with meend.',
  },
  {
    name: 'Desh',
    gujaratiName: 'દેશ',
    hindiName: 'देश',
    thaat: 'Khamaj',
    jaati: 'Audav-Sampurna',
    vadi: 'Re (R)',
    samvadi: 'Pa (P)',
    aaroh: "S R M P N S'",
    avaroh: "S' n D P M G R S",
    pakad: 'R M P N S\', R N D P, M G R',
    praharName: 'Dwitiya Prahar (Night)',
    singingTime: '21:00 - 00:00',
    moodRasa: 'Patriotic & Devotional',
    category: 'Bhajan Folk',
    description: 'Popular late-evening raag widely used in Santvani, Desh-bhakti & Prabhatiya.',
    riyazNotes: 'Use Shuddha Ni in Aaroh and Komal ni in Avaroh.',
  },
];

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function escapeXml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function columnLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    const code = letters.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      idx = idx * 26 + (code - 64);
    } else if (code >= 97 && code <= 122) {
      idx = idx * 26 + (code - 96);
    }
  }
  return Math.max(0, idx - 1);
}

function indexToColumnLetters(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function parseCsvMatrix(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/)[0] ?? '';
  const delimiter =
    firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let siMatch: RegExpExecArray | null;
  while ((siMatch = siRegex.exec(xml)) !== null) {
    const siBody = siMatch[1];
    const tRegex = /<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/g;
    let combined = '';
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(siBody)) !== null) {
      combined += decodeXmlEntities(tMatch[1]);
    }
    strings.push(combined);
  }
  return strings;
}

function parseWorksheetMatrix(sheetXml: string, sharedStrings: string[]): string[][] {
  const matrix: string[][] = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
    const rowXml = rowMatch[1];
    const rowValues: string[] = [];
    const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let cellMatch: RegExpExecArray | null;
    let fallbackCol = 0;

    while ((cellMatch = cellRegex.exec(rowXml)) !== null) {
      const attrs = cellMatch[1];
      const cellBody = cellMatch[2];
      const refMatch = attrs.match(/\br=["']([A-Za-z]+)\d+["']/);
      const colIdx = refMatch ? columnLettersToIndex(refMatch[1]) : fallbackCol;
      fallbackCol = colIdx + 1;

      const typeMatch = attrs.match(/\bt=["']([^"']+)["']/);
      const cellType = typeMatch ? typeMatch[1] : '';

      let value = '';
      if (cellType === 'inlineStr') {
        const tRegex = /<t(?:\s+[^>]*)?>([\s\S]*?)<\/t>/g;
        let tMatch: RegExpExecArray | null;
        while ((tMatch = tRegex.exec(cellBody)) !== null) {
          value += decodeXmlEntities(tMatch[1]);
        }
      } else {
        const vMatch = cellBody.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        const raw = vMatch ? decodeXmlEntities(vMatch[1]) : '';
        if (cellType === 's') {
          const idx = Number.parseInt(raw, 10);
          value = Number.isFinite(idx) && idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : '';
        } else if (cellType === 'b') {
          value = raw === '1' ? 'true' : 'false';
        } else {
          value = raw;
        }
      }

      while (rowValues.length <= colIdx) rowValues.push('');
      rowValues[colIdx] = value;
    }

    if (rowValues.some((c) => c.trim().length > 0)) {
      matrix.push(rowValues);
    }
  }

  return matrix;
}

const HEADER_ALIASES: Record<string, keyof ParsedRaagImportRow> = {
  name: 'name',
  raag: 'name',
  raagname: 'name',
  englishname: 'name',
  title: 'name',
  gujaratiname: 'gujaratiName',
  gujarati: 'gujaratiName',
  gujname: 'gujaratiName',
  hindiname: 'hindiName',
  hindi: 'hindiName',
  devanagari: 'hindiName',
  thaat: 'thaat',
  jaati: 'jaati',
  jati: 'jaati',
  vadi: 'vadi',
  vaadi: 'vadi',
  samvadi: 'samvadi',
  samvaadi: 'samvadi',
  aaroh: 'aaroh',
  aroh: 'aaroh',
  avaroh: 'avaroh',
  avroh: 'avaroh',
  pakad: 'pakad',
  chalan: 'pakad',
  singingtime: 'singingTime',
  time: 'singingTime',
  timewindow: 'singingTime',
  prahar: 'praharName',
  praharname: 'praharName',
  praharid: 'praharId',
  mood: 'moodRasa',
  moodrasa: 'moodRasa',
  rasa: 'moodRasa',
  category: 'category',
  description: 'description',
  notes: 'description',
  specialcharacteristics: 'specialCharacteristics',
  characteristics: 'specialCharacteristics',
  riyanotes: 'riyazNotes',
  riyaznotes: 'riyazNotes',
  riyaz: 'riyazNotes',
  colorhex: 'colorHex',
  color: 'colorHex',
};

function normalizeHeaderKey(rawHeader: string): keyof ParsedRaagImportRow | null {
  const cleaned = rawHeader.toLowerCase().replace(/[^a-z0-9]/g, '');
  return HEADER_ALIASES[cleaned] ?? null;
}

function matchPrahar(
  praharInput: string,
  singingTimeInput: string,
  prahars: Prahar[]
): Prahar | null {
  if (!prahars.length) return null;
  const q = praharInput.trim().toLowerCase();
  if (q) {
    const byExact = prahars.find(
      (p) =>
        p.id.toLowerCase() === q ||
        p.name.toLowerCase() === q ||
        p.gujaratiName.toLowerCase() === q
    );
    if (byExact) return byExact;

    const byPartial = prahars.find(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.gujaratiName.toLowerCase().includes(q) ||
        q.includes(p.id.toLowerCase())
    );
    if (byPartial) return byPartial;

    // Numeric shorthand like "1".."8" or "prahar 5"
    const numMatch = q.match(/([1-8])/);
    if (numMatch) {
      const pIdx = Number.parseInt(numMatch[1], 10);
      const byNum = prahars.find((p) => p.id === `prahar-${pIdx}` || p.indexNumber === pIdx);
      if (byNum) return byNum;
    }
  }

  const timeClean = singingTimeInput.trim();
  if (timeClean) {
    const startPrefix = timeClean.slice(0, 5);
    const byWindow = prahars.find((p) => p.startTime24 === startPrefix);
    if (byWindow) return byWindow;
  }

  return prahars[0] ?? null;
}

export async function parseRaagSpreadsheet(
  bytes: Uint8Array,
  fileName: string,
  prahars: Prahar[]
): Promise<RaagSpreadsheetParseResult> {
  const lower = fileName.toLowerCase();
  const isZipBytes = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  const isXlsx = lower.endsWith('.xlsx') || isZipBytes;

  let matrix: string[][] = [];
  if (isXlsx) {
    const zip = await JSZip.loadAsync(bytes);
    const sharedFile = zip.file('xl/sharedStrings.xml');
    const sharedStrings = sharedFile ? parseSharedStrings(await sharedFile.async('string')) : [];

    const sheetPath =
      Object.keys(zip.files)
        .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
        .sort()[0] ?? 'xl/worksheets/sheet1.xml';

    const sheetFile = zip.file(sheetPath);
    if (!sheetFile) {
      return {
        format: 'xlsx',
        totalRows: 0,
        rows: [],
        errors: ['Could not find xl/worksheets/sheet1.xml inside the Excel workbook.'],
        headersDetected: [],
      };
    }

    const sheetXml = await sheetFile.async('string');
    matrix = parseWorksheetMatrix(sheetXml, sharedStrings);
  } else {
    const text = new TextDecoder('utf-8').decode(bytes);
    matrix = parseCsvMatrix(text);
  }

  if (matrix.length < 2) {
    return {
      format: isXlsx ? 'xlsx' : 'csv',
      totalRows: 0,
      rows: [],
      errors: ['Sheet is empty or missing data rows beneath the header row.'],
      headersDetected: matrix[0] ?? [],
    };
  }

  const rawHeaders = matrix[0].map((h) => h.trim());
  const mappedHeaders = rawHeaders.map((h) => normalizeHeaderKey(h));
  const errors: string[] = [];

  if (!mappedHeaders.includes('name')) {
    errors.push('Missing required column "name" (Raag Name). Check the example format table.');
    return {
      format: isXlsx ? 'xlsx' : 'csv',
      totalRows: matrix.length - 1,
      rows: [],
      errors,
      headersDetected: rawHeaders,
    };
  }

  const rows: ParsedRaagImportRow[] = [];
  for (let i = 1; i < matrix.length; i += 1) {
    const rawRow = matrix[i];
    const rowNumber = i + 1;
    const record: Record<string, string> = {};

    mappedHeaders.forEach((fieldKey, colIdx) => {
      if (!fieldKey) return;
      record[fieldKey] = (rawRow[colIdx] ?? '').trim();
    });

    const name = record.name ?? '';
    if (!name) {
      errors.push(`Row ${rowNumber}: skipped because "name" is blank.`);
      continue;
    }

    const matchedPrahar = matchPrahar(
      record.praharId || record.praharName || '',
      record.singingTime || '',
      prahars
    );

    rows.push({
      rowNumber,
      name,
      gujaratiName: record.gujaratiName || '',
      hindiName: record.hindiName || '',
      thaat: record.thaat || 'Bilawal',
      jaati: record.jaati || 'Sampurna-Sampurna',
      vadi: record.vadi || '',
      samvadi: record.samvadi || '',
      aaroh: record.aaroh || "S R G M P D N S'",
      avaroh: record.avaroh || "S' N D P M G R S",
      pakad: record.pakad || '',
      singingTime:
        record.singingTime ||
        (matchedPrahar ? `${matchedPrahar.startTime24} - ${matchedPrahar.endTime24}` : ''),
      praharId: matchedPrahar?.id ?? (record.praharId || null),
      praharName: matchedPrahar?.name ?? (record.praharName || ''),
      moodRasa: record.moodRasa || 'Devotional',
      category: record.category || 'Classical',
      description: record.description || '',
      specialCharacteristics: record.specialCharacteristics || '',
      riyazNotes: record.riyazNotes || '',
      colorHex: record.colorHex || '#4338CA',
    });
  }

  return {
    format: isXlsx ? 'xlsx' : 'csv',
    totalRows: matrix.length - 1,
    rows,
    errors,
    headersDetected: rawHeaders,
  };
}

export function buildSampleRaagsCsv(): string {
  const headers = RAAG_IMPORT_COLUMNS.map((c) => c.header);
  const esc = (val: string) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const lines = [
    headers.map(esc).join(','),
    ...RAAG_SAMPLE_ROWS.map((row) => headers.map((h) => esc(row[h] ?? '')).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

export async function buildSampleRaagsXlsxBytes(customRows?: Partial<Raag>[]): Promise<Uint8Array> {
  const headers = RAAG_IMPORT_COLUMNS.map((c) => c.header);
  const dataRows: Record<string, string>[] =
    customRows && customRows.length > 0
      ? customRows.map((r) => ({
          name: r.name ?? '',
          gujaratiName: r.gujaratiName ?? '',
          hindiName: r.hindiName ?? '',
          thaat: r.thaat ?? '',
          jaati: r.jaati ?? '',
          vadi: r.vadi ?? '',
          samvadi: r.samvadi ?? '',
          aaroh: r.aaroh ?? '',
          avaroh: r.avaroh ?? '',
          pakad: r.pakad ?? '',
          praharName: r.praharName ?? '',
          singingTime: r.singingTime ?? '',
          moodRasa: r.moodRasa ?? '',
          category: r.category ?? 'Classical',
          description: r.description ?? '',
          riyazNotes: r.riyazNotes ?? '',
        }))
      : RAAG_SAMPLE_ROWS;

  const matrix = [
    headers,
    ...dataRows.map((row) => headers.map((h) => row[h] ?? '')),
  ];

  const rowsXml = matrix
    .map((cells, rIdx) => {
      const rowNum = rIdx + 1;
      const cellsXml = cells
        .map((val, cIdx) => {
          const ref = `${indexToColumnLetters(cIdx)}${rowNum}`;
          const styleAttr = rIdx === 0 ? ' s="1"' : '';
          return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${escapeXml(val)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"/></sheetViews>
  <sheetFormatPr defaultRowHeight="20"/>
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package-relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Raags_Catalog" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEEF2FF"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', rootRelsXml);
  zip.file('xl/workbook.xml', workbookXml);
  zip.file('xl/_rels/workbook.xml.rels', workbookRelsXml);
  zip.file('xl/styles.xml', stylesXml);
  zip.file('xl/worksheets/sheet1.xml', sheetXml);

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
