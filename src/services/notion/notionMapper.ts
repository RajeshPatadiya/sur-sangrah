import type {
  Bhajan,
  Category,
  EventBooking,
  PerformanceList,
  Raag,
} from '@/types/models';
import type {
  NotionBlockNode,
  NotionPageSummary,
  NotionRichText,
  NotionSyncEntityKind,
} from '@/types/notion';
import { parseExtractedPdfTextToBhajans } from '@/services/pdfBhajanSplitter';

export interface NotionExtractedAttachment {
  fileName: string;
  url: string;
  kind: 'pdf' | 'audio' | 'video' | 'image' | 'file' | 'bookmark';
  mimeType: string;
}

export function richTextToPlain(items?: NotionRichText[]): string {
  if (!items || items.length === 0) return '';
  return items.map((r) => r.plain_text || '').join('');
}

export function extractPropertyString(
  properties: Record<string, unknown>,
  candidateNames: string[]
): string {
  const lowerEntries = Object.entries(properties).map(([k, v]) => [k.toLowerCase(), v] as const);
  for (const name of candidateNames) {
    const match = lowerEntries.find(([k]) => k === name.toLowerCase());
    if (!match) continue;
    const val = match[1] as Record<string, unknown> | null;
    if (!val) continue;
    const type = String(val.type || '');
    if (type === 'title' && Array.isArray(val.title)) {
      return richTextToPlain(val.title as NotionRichText[]).trim();
    }
    if (type === 'rich_text' && Array.isArray(val.rich_text)) {
      return richTextToPlain(val.rich_text as NotionRichText[]).trim();
    }
    if (type === 'select' && (val.select as { name?: string } | null)?.name) {
      return String((val.select as { name: string }).name);
    }
    if (type === 'status' && (val.status as { name?: string } | null)?.name) {
      return String((val.status as { name: string }).name);
    }
    if (type === 'multi_select' && Array.isArray(val.multi_select)) {
      return (val.multi_select as { name: string }[]).map((o) => o.name).join(', ');
    }
    if (type === 'number' && typeof val.number === 'number') {
      return String(val.number);
    }
    if (type === 'url' && typeof val.url === 'string') {
      return val.url;
    }
    if (type === 'date' && (val.date as { start?: string } | null)?.start) {
      return String((val.date as { start: string }).start);
    }
  }
  return '';
}

export function extractPropertyTags(properties: Record<string, unknown>): string[] {
  for (const [key, raw] of Object.entries(properties)) {
    const v = raw as { type?: string; multi_select?: { name: string }[] } | null;
    if (
      v?.type === 'multi_select' &&
      Array.isArray(v.multi_select) &&
      ['tags', 'tag', 'keywords', 'labels'].includes(key.toLowerCase())
    ) {
      return v.multi_select.map((o) => o.name).filter(Boolean);
    }
  }
  return [];
}

export function blocksToPlainLyrics(blocks: NotionBlockNode[], indent = 0): string {
  const lines: string[] = [];
  const prefix = indent > 0 ? '  '.repeat(indent) : '';

  for (const b of blocks) {
    const txt = richTextToPlain(b.richText).trim();
    switch (b.type) {
      case 'heading_1':
        if (txt) lines.push(`# ${txt}`);
        break;
      case 'heading_2':
        if (txt) lines.push(`## ${txt}`);
        break;
      case 'heading_3':
        if (txt) lines.push(`### ${txt}`);
        break;
      case 'bulleted_list_item':
        if (txt) lines.push(`${prefix}• ${txt}`);
        break;
      case 'numbered_list_item':
        if (txt) lines.push(`${prefix}- ${txt}`);
        break;
      case 'to_do':
        if (txt) lines.push(`${prefix}[${b.checked ? 'x' : ' '}] ${txt}`);
        break;
      case 'quote':
      case 'callout':
        if (txt) lines.push(`${prefix}> ${b.iconEmoji ? `${b.iconEmoji} ` : ''}${txt}`);
        break;
      case 'code':
        if (txt) lines.push(`\`\`\`${b.language || ''}\n${txt}\n\`\`\``);
        break;
      case 'equation':
        if (b.expression) lines.push(`$$${b.expression}$$`);
        break;
      case 'divider':
        lines.push('---');
        break;
      case 'table_row':
        if (b.cells && b.cells.length > 0) {
          lines.push(`| ${b.cells.map((c) => richTextToPlain(c).trim()).join(' | ')} |`);
        }
        break;
      case 'child_page':
      case 'child_database':
        if (b.title) lines.push(`${prefix}[${b.type === 'child_page' ? 'Subpage' : 'Database'}: ${b.title}]`);
        break;
      default:
        if (txt) lines.push(`${prefix}${txt}`);
        break;
    }

    if (b.children && b.children.length > 0) {
      const childText = blocksToPlainLyrics(b.children, indent + 1);
      if (childText) lines.push(childText);
    }
  }

  return lines.join('\n\n').trim();
}

export function splitChunkText(input: string, maxLen = 1900): string[] {
  const clean = input.trim();
  if (!clean) return [];
  const out: string[] = [];
  let idx = 0;
  while (idx < clean.length) {
    out.push(clean.slice(idx, idx + maxLen));
    idx += maxLen;
  }
  return out;
}

export function plainLyricsToNotionBlocks(text: string, metadataLines?: string[]): Record<string, unknown>[] {
  const blocks: Record<string, unknown>[] = [];

  if (metadataLines && metadataLines.length > 0) {
    const cleanMeta = metadataLines.filter(Boolean).join(' • ');
    if (cleanMeta) {
      blocks.push({
        object: 'block',
        type: 'callout',
        callout: {
          icon: { type: 'emoji', emoji: '🎵' },
          rich_text: [{ type: 'text', text: { content: cleanMeta.slice(0, 1950) } }],
        },
      });
    }
  }

  const paragraphs = text
    .split(/\r?\n\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const para of paragraphs) {
    if (para.startsWith('## ')) {
      blocks.push({
        object: 'block',
        type: 'heading_2',
        heading_2: { rich_text: [{ type: 'text', text: { content: para.slice(3, 1950) } }] },
      });
    } else if (para.startsWith('# ')) {
      blocks.push({
        object: 'block',
        type: 'heading_1',
        heading_1: { rich_text: [{ type: 'text', text: { content: para.slice(2, 1950) } }] },
      });
    } else if (para === '---') {
      blocks.push({ object: 'block', type: 'divider', divider: {} });
    } else {
      for (const chunk of splitChunkText(para, 1900)) {
        blocks.push({
          object: 'block',
          type: 'paragraph',
          paragraph: { rich_text: [{ type: 'text', text: { content: chunk } }] },
        });
      }
    }
  }

  return blocks.slice(0, 100);
}

export function extractAttachmentsFromPageAndBlocks(
  page: NotionPageSummary,
  blocks: NotionBlockNode[]
): NotionExtractedAttachment[] {
  const attachments: NotionExtractedAttachment[] = [];

  // Extract Notion page file properties
  for (const propVal of Object.values(page.properties || {})) {
    const p = propVal as {
      type?: string;
      files?: { name?: string; type?: string; file?: { url?: string }; external?: { url?: string } }[];
    } | null;
    if (p?.type === 'files' && Array.isArray(p.files)) {
      for (const f of p.files) {
        const url = f.type === 'external' ? f.external?.url : f.file?.url;
        if (url) {
          const name = f.name || 'attachment';
          const lower = name.toLowerCase();
          const kind = lower.endsWith('.pdf')
            ? 'pdf'
            : /\.(mp3|wav|m4a|aac|ogg)$/i.test(lower)
              ? 'audio'
              : /\.(mp4|mov|webm)$/i.test(lower)
                ? 'video'
                : /\.(png|jpg|jpeg|webp)$/i.test(lower)
                  ? 'image'
                  : 'file';
          attachments.push({
            fileName: name,
            url,
            kind,
            mimeType:
              kind === 'pdf'
                ? 'application/pdf'
                : kind === 'audio'
                  ? 'audio/mpeg'
                  : kind === 'video'
                    ? 'video/mp4'
                    : 'application/octet-stream',
          });
        }
      }
    }
  }

  const walk = (list: NotionBlockNode[]) => {
    for (const b of list) {
      if (b.url && ['pdf', 'file', 'image', 'audio', 'video', 'bookmark'].includes(b.type)) {
        const fallbackName = b.fileName || b.url.split('/').pop()?.split('?')[0] || `${b.type}_asset`;
        const isPdf = b.type === 'pdf' || fallbackName.toLowerCase().endsWith('.pdf');
        const isAudio = b.type === 'audio' || /\.(mp3|wav|m4a|aac)$/i.test(fallbackName);
        attachments.push({
          fileName: fallbackName,
          url: b.url,
          kind: isPdf
            ? 'pdf'
            : isAudio
              ? 'audio'
              : (b.type as NotionExtractedAttachment['kind']),
          mimeType: isPdf
            ? 'application/pdf'
            : isAudio
              ? 'audio/mpeg'
              : b.type === 'image'
                ? 'image/png'
                : 'application/octet-stream',
        });
      }
      if (b.children?.length) walk(b.children);
    }
  };
  walk(blocks);
  return attachments;
}

export function detectNotionSourceEntityType(
  sourceTitle: string,
  properties?: Record<string, unknown>
): NotionSyncEntityKind {
  const lower = sourceTitle.toLowerCase();
  if (lower.includes('raag') || lower.includes('rag')) return 'raag';
  if (lower.includes('pdf') || lower.includes('book')) return 'pdf_book';
  if (lower.includes('music') || lower.includes('audio') || lower.includes('album')) return 'music_track';
  if (lower.includes('performance') || lower.includes('setlist') || lower.includes('program list')) {
    return 'performance_list';
  }
  if (lower.includes('event') || lower.includes('booking') || lower.includes('calendar')) {
    return 'event_booking';
  }
  if (properties && ('Thaat' in properties || 'Aaroh' in properties || 'Vadi' in properties)) {
    return 'raag';
  }
  if (properties && ('Venue' in properties || 'Event Date' in properties)) {
    return 'event_booking';
  }
  return 'bhajan';
}

export function suggestCategoryMapping(
  notionName: string,
  categories: Category[]
): Category | null {
  if (categories.length === 0) return null;
  const n = notionName.toLowerCase();
  const exact = categories.find(
    (c) =>
      c.name.toLowerCase() === n ||
      c.slug.toLowerCase() === n ||
      n.includes(c.name.toLowerCase()) ||
      c.name.toLowerCase().includes(n)
  );
  if (exact) return exact;

  if (n.includes('santvani')) return categories.find((c) => c.slug.includes('santvani')) ?? categories[0];
  if (n.includes('pdf') || n.includes('book')) return categories.find((c) => c.kind === 'pdf') ?? categories[0];
  if (n.includes('performance') || n.includes('setlist')) {
    return categories.find((c) => c.kind === 'performance') ?? categories[0];
  }
  if (n.includes('music')) return categories.find((c) => c.kind === 'music') ?? categories[0];
  return categories.find((c) => c.kind === 'bhajan') ?? categories[0];
}

function hasGujaratiChars(text: string): boolean {
  return /[\u0A80-\u0AFF]/.test(text);
}

function hasDevanagariChars(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

export function notionPageToBhajanInput(
  page: NotionPageSummary,
  blocks: NotionBlockNode[],
  categoryId: string | null
): {
  entryType: Bhajan['entryType'];
  title: string;
  alternateTitle: string;
  saakhiDoha: string;
  gujaratiLyrics: string;
  hindiLyrics: string;
  otherLyrics: string;
  categoryId: string | null;
  poetWriter: string;
  singer: string;
  traditionalSource: string;
  raagName: string;
  thaat: string;
  prahar: string;
  scaleSur: string;
  taal: string;
  laya: string;
  notes: string;
  tags: string[];
} {
  const props = page.properties || {};

  let saakhiDoha = extractPropertyString(props, ['Saakhi', 'Doha', 'Saakhi Doha', 'Opening Saakhi']);
  let propGujarati = extractPropertyString(props, ['Gujarati Lyrics', 'Gujarati']);
  let propHindi = extractPropertyString(props, ['Hindi Lyrics', 'Hindi']);
  let propOther = extractPropertyString(props, ['Other Lyrics', 'English Lyrics', 'Transliteration']);
  const propLyricsFallback = extractPropertyString(props, ['Lyrics', 'Content', 'Pad']);

  let raagName = extractPropertyString(props, ['Raag', 'Raga', 'Raag Name']);
  let poetWriter = extractPropertyString(props, ['Poet', 'Writer', 'Author', 'Poet/Writer', 'Kavi']);
  let singer = extractPropertyString(props, ['Singer', 'Artist']);
  let thaat = extractPropertyString(props, ['Thaat']);
  let prahar = extractPropertyString(props, ['Prahar', 'Time']);
  let scaleSur = extractPropertyString(props, ['Scale', 'Sur', 'Scale/Sur']);
  let taal = extractPropertyString(props, ['Taal']);
  let laya = extractPropertyString(props, ['Laya']);
  const extraNotes: string[] = [];

  type SectionTarget = 'auto' | 'saakhi' | 'gujarati' | 'hindi' | 'other' | 'notes';
  const buckets: Record<SectionTarget, string[]> = {
    auto: [],
    saakhi: [],
    gujarati: [],
    hindi: [],
    other: [],
    notes: [],
  };

  const detectSectionHeading = (headingText: string): SectionTarget | null => {
    const h = headingText.trim().toLowerCase();
    if (!h) return null;
    if (/^(?:સાખી|દુહો|દુહા|દોહા|છંદ|साखी|दोहा|छंद|saakhi|doha|chhaand)\b/.test(h)) return 'saakhi';
    if (/^(?:ગુજરાતી|gujarati(?:\s+lyrics)?)\b/.test(h)) return 'gujarati';
    if (/^(?:હિન્દી|हिन्दी|हिंदी|hindi(?:\s+lyrics)?)\b/.test(h)) return 'hindi';
    if (/^(?:english|other(?:\s+lyrics)?|transliteration|roman)\b/.test(h)) return 'other';
    if (/^(?:notes?|meaning|bhavarth|સમજૂતી|નોંધ|भावार्थ)\b/.test(h)) return 'notes';
    if (/^(?:ભજન|પદ|ભજન\s*પદ|lyrics|bhajan(?:\s+lyrics)?|tek|ટેક)\b/.test(h)) return 'auto';
    return null;
  };

  const absorbMetadataSegment = (segment: string): boolean => {
    const trimmed = segment.trim();
    if (!trimmed) return true;
    // Skip exported callout metadata and extract fields cleanly
    const parts = trimmed.split(/\s*[•|]\s*/);
    let matchedAny = false;
    for (const part of parts) {
      const m = part.match(
        /^(Raag|Raga|રાગ|Poet|Writer|Kavi|કવિ|Singer|Scale|Sur|સ્કેલ|સૂર|Taal|તાલ|Laya|લય|Thaat|થાટ|Prahar|પ્રહર|Sur Sangrah ID)\s*[:-]\s*(.+)$/i
      );
      if (!m) continue;
      matchedAny = true;
      const key = m[1].toLowerCase();
      const val = m[2].trim();
      if (!val) continue;
      if ((key === 'raag' || key === 'raga' || key === 'રાગ') && !raagName) raagName = val;
      else if ((key === 'poet' || key === 'writer' || key === 'kavi' || key === 'કવિ') && !poetWriter) poetWriter = val;
      else if (key === 'singer' && !singer) singer = val;
      else if ((key === 'scale' || key === 'sur' || key === 'સ્કેલ' || key === 'સૂર') && !scaleSur) scaleSur = val;
      else if ((key === 'taal' || key === 'તાલ') && !taal) taal = val;
      else if ((key === 'laya' || key === 'લય') && !laya) laya = val;
      else if ((key === 'thaat' || key === 'થાટ') && !thaat) thaat = val;
      else if ((key === 'prahar' || key === 'પ્રહર') && !prahar) prahar = val;
    }
    return matchedAny && parts.every((p) =>
      /^(Raag|Raga|રાગ|Poet|Writer|Kavi|કવિ|Singer|Scale|Sur|સ્કેલ|સૂર|Taal|તાલ|Laya|લય|Thaat|થાટ|Prahar|પ્રહર|Sur Sangrah ID)\s*[:-]/i.test(p.trim())
    );
  };

  let currentSection: SectionTarget = 'auto';
  const pushLine = (section: SectionTarget, line: string) => {
    buckets[section].push(line);
  };

  const walkBlocksForBhajan = (nodes: NotionBlockNode[], indent = 0) => {
    const pad = indent > 0 ? '  '.repeat(indent) : '';
    for (const b of nodes) {
      const txt = richTextToPlain(b.richText).trim();
      if (b.type === 'heading_1' || b.type === 'heading_2' || b.type === 'heading_3') {
        const mapped = detectSectionHeading(txt);
        if (mapped) {
          currentSection = mapped;
        } else if (txt && !absorbMetadataSegment(txt)) {
          // Non-section subheading inside lyrics behaves as a stanza break / subtitle
          if (buckets[currentSection].length > 0) pushLine(currentSection, '');
          pushLine(currentSection, txt);
        }
      } else if (b.type === 'divider') {
        if (buckets[currentSection].length > 0) pushLine(currentSection, '');
      } else if (b.type === 'callout' || b.type === 'quote') {
        if (txt) {
          if (absorbMetadataSegment(txt)) {
            // Extracted metadata cleanly without adding to lyrics
          } else {
            const firstLine = txt.split(/\r?\n/)[0] || '';
            const sec = detectSectionHeading(firstLine);
            if (sec === 'saakhi') {
              const cleaned = txt.replace(/^(?:સાખી|દુહો|દુહા|દોહા|છંદ|साखी|दोहा|छंद|saakhi|doha)\s*[:-]?\s*/i, '').trim();
              if (cleaned) pushLine('saakhi', cleaned);
            } else {
              pushLine(currentSection, `${pad}${txt}`);
            }
          }
        }
      } else if (b.type === 'bulleted_list_item' || b.type === 'numbered_list_item' || b.type === 'to_do') {
        if (txt && !absorbMetadataSegment(txt)) {
          pushLine(currentSection, `${pad}${txt}`);
        }
      } else if (b.type === 'paragraph') {
        if (!txt) {
          // Empty paragraph in Notion preserves an explicit stanza break
          if (buckets[currentSection].length > 0 && buckets[currentSection][buckets[currentSection].length - 1] !== '') {
            pushLine(currentSection, '');
          }
        } else if (!absorbMetadataSegment(txt)) {
          pushLine(currentSection, `${pad}${txt}`);
        }
      } else if (txt && b.type !== 'child_page' && b.type !== 'child_database') {
        if (!absorbMetadataSegment(txt)) {
          pushLine(currentSection, `${pad}${txt}`);
        }
      }

      if (b.children && b.children.length > 0) {
        walkBlocksForBhajan(b.children, indent + 1);
      }
    }
  };

  walkBlocksForBhajan(blocks);

  const normalizeBlockLines = (lines: string[]): string => {
    return lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  };

  const sectionSaakhi = normalizeBlockLines(buckets.saakhi);
  if (!saakhiDoha && sectionSaakhi) {
    saakhiDoha = sectionSaakhi;
  }

  let gujaratiFromBlocks = normalizeBlockLines(buckets.gujarati);
  let hindiFromBlocks = normalizeBlockLines(buckets.hindi);
  let otherFromBlocks = normalizeBlockLines(buckets.other);
  const autoText = normalizeBlockLines(buckets.auto) || propLyricsFallback;
  const notesFromBlocks = normalizeBlockLines(buckets.notes);
  if (notesFromBlocks) extraNotes.push(notesFromBlocks);

  // When Notion body is unstructured (no explicit Gujarati/Hindi/Saakhi headings), route stanzas by script
  // and auto-detect opening Saakhi/Doha, Poet Chhap, Raag & Taal using Sur Sangrah's Bhajan splitter!
  if (autoText) {
    const parsedList = parseExtractedPdfTextToBhajans(
      [{ pageNumber: 1, text: autoText, ocrUsed: false }],
      page.title || 'Notion Bhajan'
    );
    const parsedPrimary = parsedList[0];

    let cleanAutoBody = autoText;
    if (parsedPrimary) {
      if (!saakhiDoha && parsedPrimary.saakhiDoha) {
        saakhiDoha = parsedPrimary.saakhiDoha;
      }
      if (!poetWriter && parsedPrimary.poetWriter) poetWriter = parsedPrimary.poetWriter;
      if (!raagName && parsedPrimary.raagName) raagName = parsedPrimary.raagName;
      if (!taal && parsedPrimary.taal) taal = parsedPrimary.taal;
      if (parsedList.length === 1 && parsedPrimary.lyrics) {
        cleanAutoBody = parsedPrimary.lyrics;
      }
    }

    const stanzas = cleanAutoBody
      .split(/\n{2,}/)
      .map((s) => s.trim())
      .filter(Boolean);

    const autoGuj: string[] = [];
    const autoHin: string[] = [];
    const autoOther: string[] = [];
    for (const st of stanzas) {
      if (hasGujaratiChars(st)) autoGuj.push(st);
      else if (hasDevanagariChars(st)) autoHin.push(st);
      else autoOther.push(st);
    }

    if (autoGuj.length > 0 && !gujaratiFromBlocks) gujaratiFromBlocks = autoGuj.join('\n\n');
    if (autoHin.length > 0 && !hindiFromBlocks) hindiFromBlocks = autoHin.join('\n\n');
    if (autoOther.length > 0 && !otherFromBlocks) {
      if (!gujaratiFromBlocks && !hindiFromBlocks && hasGujaratiChars(page.title || '')) {
        gujaratiFromBlocks = autoOther.join('\n\n');
      } else {
        otherFromBlocks = autoOther.join('\n\n');
      }
    }
  }

  propGujarati = gujaratiFromBlocks || propGujarati;
  propHindi = hindiFromBlocks || propHindi;
  propOther = otherFromBlocks || propOther;

  const catHint = extractPropertyString(props, ['Type', 'Entry Type', 'Category']).toLowerCase();
  const entryType: Bhajan['entryType'] =
    catHint.includes('santvani') ||
    (page.title || '').toLowerCase().includes('santvani') ||
    (page.title || '').includes('સંતવાણી')
      ? 'santvani'
      : catHint.includes('song')
        ? 'song'
        : 'bhajan';

  const sourceNote = `Imported from Notion (${page.url || page.id})`;
  const combinedNotes = [notesFromBlocks, sourceNote].filter(Boolean).join('\n\n');

  return {
    entryType,
    title: page.title || 'Untitled',
    alternateTitle: extractPropertyString(props, ['Alternate Title', 'Subtitle']),
    saakhiDoha,
    gujaratiLyrics: propGujarati,
    hindiLyrics: propHindi,
    otherLyrics: propOther,
    categoryId,
    poetWriter,
    singer,
    traditionalSource: extractPropertyString(props, ['Source', 'Tradition']) || 'Notion Workspace',
    raagName,
    thaat,
    prahar,
    scaleSur,
    taal,
    laya,
    notes: combinedNotes,
    tags: extractPropertyTags(props),
  };
}

export function bhajanToNotionPayload(
  bhajan: Bhajan,
  titlePropName = 'Name',
  availablePropNames?: Set<string>
): {
  title: string;
  properties: Record<string, unknown>;
  children: Record<string, unknown>[];
} {
  const properties: Record<string, unknown> = {
    [titlePropName]: {
      title: [{ type: 'text', text: { content: bhajan.title.slice(0, 200) } }],
    },
  };

  const setRich = (propName: string, val: string) => {
    if (!val.trim()) return;
    if (availablePropNames && !availablePropNames.has(propName)) return;
    properties[propName] = { rich_text: [{ type: 'text', text: { content: val.slice(0, 1900) } }] };
  };

  if (!availablePropNames || availablePropNames.has('Raag')) setRich('Raag', bhajan.raagName);
  if (!availablePropNames || availablePropNames.has('Poet')) setRich('Poet', bhajan.poetWriter);
  if (!availablePropNames || availablePropNames.has('Singer')) setRich('Singer', bhajan.singer);
  if (!availablePropNames || availablePropNames.has('Scale')) setRich('Scale', bhajan.scaleSur);
  if (!availablePropNames || availablePropNames.has('Taal')) setRich('Taal', bhajan.taal);
  if (availablePropNames?.has('Saakhi') && bhajan.saakhiDoha) {
    setRich('Saakhi', bhajan.saakhiDoha);
  }
  if (availablePropNames?.has('SurSangrahId')) {
    setRich('SurSangrahId', bhajan.id);
  }
  if (availablePropNames?.has('Tags') && bhajan.tags.length > 0) {
    properties.Tags = {
      multi_select: bhajan.tags.slice(0, 20).map((name) => ({ name: name.slice(0, 80) })),
    };
  }

  const meta = [
    bhajan.raagName ? `Raag: ${bhajan.raagName}` : '',
    bhajan.poetWriter ? `Poet: ${bhajan.poetWriter}` : '',
    bhajan.scaleSur ? `Scale: ${bhajan.scaleSur}` : '',
    bhajan.taal ? `Taal: ${bhajan.taal}` : '',
    `Sur Sangrah ID: ${bhajan.id}`,
  ].filter(Boolean);

  const sectionParts: string[] = [];
  if (bhajan.saakhiDoha?.trim()) {
    sectionParts.push(`## Saakhi / Doha\n\n${bhajan.saakhiDoha.trim()}`);
  }
  if (bhajan.gujaratiLyrics.trim()) {
    sectionParts.push(
      bhajan.hindiLyrics.trim() || bhajan.otherLyrics.trim()
        ? `## Gujarati Lyrics\n\n${bhajan.gujaratiLyrics.trim()}`
        : bhajan.gujaratiLyrics.trim()
    );
  }
  if (bhajan.hindiLyrics.trim()) {
    sectionParts.push(
      bhajan.gujaratiLyrics.trim()
        ? `## Hindi Lyrics\n\n${bhajan.hindiLyrics.trim()}`
        : bhajan.hindiLyrics.trim()
    );
  }
  if (bhajan.otherLyrics.trim()) {
    sectionParts.push(
      bhajan.gujaratiLyrics.trim() || bhajan.hindiLyrics.trim()
        ? `## Other Lyrics\n\n${bhajan.otherLyrics.trim()}`
        : bhajan.otherLyrics.trim()
    );
  }
  const lyrics = sectionParts.join('\n\n') || bhajan.notes;
  const children = plainLyricsToNotionBlocks(lyrics, meta);

  return { title: bhajan.title, properties, children };
}

export function eventToNotionPayload(
  evt: EventBooking,
  titlePropName = 'Name'
): { title: string; properties: Record<string, unknown>; children: Record<string, unknown>[] } {
  const properties: Record<string, unknown> = {
    [titlePropName]: {
      title: [{ type: 'text', text: { content: `${evt.title} (${evt.eventDate})` } }],
    },
  };
  const blocks = plainLyricsToNotionBlocks(
    `Date: ${evt.eventDate} ${evt.eventTime}\nVenue: ${evt.venue}\nStatus: ${evt.status}\nOrganizer: ${evt.organizerName} (${evt.organizerPhone})\n\n${evt.notes}`,
    ['Sur Sangrah Event Booking', `Status: ${evt.status}`]
  );
  return { title: evt.title, properties, children: blocks };
}

export function performanceListToNotionPayload(
  list: PerformanceList,
  itemsSummary: string,
  titlePropName = 'Name'
): { title: string; properties: Record<string, unknown>; children: Record<string, unknown>[] } {
  return {
    title: list.title,
    properties: {
      [titlePropName]: {
        title: [{ type: 'text', text: { content: list.title } }],
      },
    },
    children: plainLyricsToNotionBlocks(itemsSummary || list.description, [
      list.eventDate ? `Program Date: ${list.eventDate}` : 'Performance Setlist',
      list.venue || '',
    ]),
  };
}

export function notionPageToRaagInput(page: NotionPageSummary, blocks: NotionBlockNode[]): Partial<Raag> & { name: string } {
  const props = page.properties || {};
  return {
    name: page.title || 'Untitled Raag',
    thaat: extractPropertyString(props, ['Thaat']),
    aaroh: extractPropertyString(props, ['Aaroh']),
    avaroh: extractPropertyString(props, ['Avaroh']),
    pakad: extractPropertyString(props, ['Pakad']),
    vadi: extractPropertyString(props, ['Vadi']),
    samvadi: extractPropertyString(props, ['Samvadi']),
    praharName: extractPropertyString(props, ['Prahar', 'Time']),
    description: blocksToPlainLyrics(blocks),
  };
}

export function notionPageToPdfBookInput(
  page: NotionPageSummary,
  attachments: NotionExtractedAttachment[]
): { title: string; fileName: string; bookCategory: string; description: string; author: string } {
  const pdfAtt = attachments.find((a) => a.kind === 'pdf') ?? attachments[0];
  return {
    title: page.title || pdfAtt?.fileName.replace(/\.pdf$/i, '') || 'Notion PDF Resource',
    fileName: pdfAtt?.fileName || `${page.id}.pdf`,
    bookCategory: extractPropertyString(page.properties || {}, ['Category', 'Book Category']) || 'Other Books',
    description: `Imported from Notion (${page.url || page.id})${pdfAtt ? ` • Attachment: ${pdfAtt.url}` : ''}`,
    author: extractPropertyString(page.properties || {}, ['Author', 'Writer']),
  };
}

export function notionPageToMusicTrackInput(
  page: NotionPageSummary,
  attachments: NotionExtractedAttachment[]
): { title: string; category: string; singer: string; raagName: string; scaleSur: string; mimeType: string; notes: string } {
  const aud = attachments.find((a) => a.kind === 'audio') ?? attachments[0];
  const props = page.properties || {};
  return {
    title: page.title || aud?.fileName || 'Notion Audio Resource',
    category: extractPropertyString(props, ['Category']) || 'Audio',
    singer: extractPropertyString(props, ['Singer', 'Artist']),
    raagName: extractPropertyString(props, ['Raag', 'Raga']),
    scaleSur: extractPropertyString(props, ['Scale', 'Sur']),
    mimeType: aud?.mimeType || 'audio/mpeg',
    notes: `Imported from Notion (${page.url || page.id})${aud ? `\nSource: ${aud.url}` : ''}`,
  };
}
