import { auxiliarySignal, readLimitedText } from './http.ts';
import type { StateStore } from './state.ts';
import { PRICING_SOURCE, type DeclaredPrice, type TokenRates, isValidLivePricingFetchedAt, setLivePricingCatalog } from './pricing.ts';

export const LIVE_PRICING_TTL_MS = 24 * 60 * 60 * 1000;
export const LIVE_PRICING_BACKOFF_MS = 5 * 60 * 1000;
// Older cache entries could contain extrapolated rates, indistinguishable from parsed ones.
const LIVE_PRICING_FILE = 'pricing-cache-v2.json';
const MAX_PRICING_HTML_BYTES = 4 * 1024 * 1024;
const MIN_PARSED_MODELS = 3;

const MONTHS: Readonly<Record<string, string>> = {
  january: '01',
  february: '02',
  march: '03',
  april: '04',
  may: '05',
  june: '06',
  july: '07',
  august: '08',
  september: '09',
  october: '10',
  november: '11',
  december: '12',
};

export interface StoredLivePricing {
  fetchedAt: number;
  checkedAt: string;
  source: string;
  models: Record<string, DeclaredPrice>;
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<sup\b[^>]*>[\s\S]*?<\/sup>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseUsd(cell: string | undefined): number | null {
  if (!cell) return null;
  const match = /\$\s*(\d+(?:\.\d+)?)/.exec(cell);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value < 0 || value > 10_000) return null;
  return value;
}

function parseMonthDayYear(text: string): string | null {
  const match = /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),?\s+(20\d{2})\b/i.exec(text);
  if (!match) return null;
  const month = MONTHS[match[1].toLowerCase()];
  if (!month) return null;
  const day = match[2].padStart(2, '0');
  return `${match[3]}-${month}-${day}`;
}

interface ParsedModelLabel {
  ids: string[];
  promoEndsAt?: string;
}

function normalizeSingleModelName(segment: string): string | null {
  let clean = segment
    .replace(/\*+/g, ' ')
    .replace(/\((?:Starting|Through|Effective)[^)]*\)/gi, ' ')
    .replace(/\(\s*preview\s*\)/gi, ' preview ')
    .replace(/\b(?:through|starting|effective)\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+20\d{2}\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!/^Gemini\s+/i.test(clean)) return null;
  if (/(?:Live\s*API|Image|TTS|Transcribe|Translate|Computer\s*Use|Nano\s*Banana|Embedding|Robotics)/i.test(clean)) {
    return null;
  }
  const lower = clean.toLowerCase();
  if (lower === 'gemini 4 neon cyber') return 'gemini-4-neon-cyber-permissive';
  const slug = lower
    .replace(/^gemini\s+/, 'gemini-')
    .replace(/\s+flash\s+lite\b/, '-flash-lite')
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9.-]+/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return /^gemini-(?:[0-9][a-z0-9.-]*|[a-z]{3,32})$/.test(slug) ? slug : null;
}

function parseModelLabelCell(cell: string): ParsedModelLabel {
  const promoMatch = /\bthrough\s+((?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+20\d{2})/i.exec(cell);
  const promoEndsAt = promoMatch ? parseMonthDayYear(promoMatch[1]) ?? undefined : undefined;
  const parts = cell.split(/,\s*(?=Gemini\s+)/i);
  const ids: string[] = [];
  for (const part of parts) {
    const id = normalizeSingleModelName(part);
    if (id && !ids.includes(id)) ids.push(id);
  }
  return { ids, ...(promoEndsAt ? { promoEndsAt } : {}) };
}

interface PartialRates {
  input?: number;
  output?: number;
  cachedInput?: number;
}

interface WorkingModel {
  multimodalInput?: boolean;
  hasImageVideoInput?: boolean;
  hasAudioInput?: boolean;
  global: PartialRates;
  regional: PartialRates;
  priorityGlobal: PartialRates;
  priorityRegional: PartialRates;
  overGlobal: PartialRates;
  overRegional: PartialRates;
  overPriorityGlobal: PartialRates;
  overPriorityRegional: PartialRates;
  promoEndsAt?: string;
  promoGlobal: PartialRates;
  promoRegional: PartialRates;
  promoPriorityGlobal: PartialRates;
  promoPriorityRegional: PartialRates;
}

function emptyWorking(): WorkingModel {
  return {
    global: {},
    regional: {},
    priorityGlobal: {},
    priorityRegional: {},
    overGlobal: {},
    overRegional: {},
    overPriorityGlobal: {},
    overPriorityRegional: {},
    promoGlobal: {},
    promoRegional: {},
    promoPriorityGlobal: {},
    promoPriorityRegional: {},
  };
}

function finalizeRates(partial: PartialRates): TokenRates | undefined {
  if (partial.input === undefined || partial.output === undefined || partial.cachedInput === undefined) return undefined;
  return {
    input: partial.input,
    output: partial.output,
    cachedInput: partial.cachedInput,
  };
}

function distinctOver200k(base: TokenRates | undefined, over: TokenRates | undefined): TokenRates | undefined {
  if (!base || !over) return undefined;
  return base.input !== over.input || base.output !== over.output || base.cachedInput !== over.cachedInput
    ? over
    : undefined;
}

function expandTableBodyRows(tbodyHtml: string): string[][] {
  const activeSpans: Array<{ text: string; remaining: number } | undefined> = [];
  const expandedRows: string[][] = [];
  const rowMatches = [...tbodyHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];

  for (const rowMatch of rowMatches) {
    const rawCells: Array<{ text: string; rowspan: number }> = [];
    for (const cellMatch of rowMatch[1].matchAll(/<td\b([^>]*)>([\s\S]*?)<\/td>/gi)) {
      const spanMatch = /\browspan\s*=\s*(?:"(\d+)"|'(\d+)'|(\d+))/i.exec(cellMatch[1]);
      const span = spanMatch ? Number(spanMatch[1] ?? spanMatch[2] ?? spanMatch[3]) : 1;
      rawCells.push({
        text: stripHtml(cellMatch[2]),
        rowspan: Number.isFinite(span) && span > 1 ? span : 1,
      });
    }

    const row: string[] = [];
    let rawIndex = 0;
    let col = 0;
    while ((rawIndex < rawCells.length || col < activeSpans.length) && col < 32) {
      const span = activeSpans[col];
      if (span) {
        row[col] = span.text;
        span.remaining -= 1;
        if (span.remaining <= 0) activeSpans[col] = undefined;
        col += 1;
        continue;
      }
      if (rawIndex >= rawCells.length) {
        row[col] = '';
        col += 1;
        continue;
      }
      const raw = rawCells[rawIndex];
      rawIndex += 1;
      row[col] = raw.text;
      if (raw.rowspan > 1) activeSpans[col] = { text: raw.text, remaining: raw.rowspan - 1 };
      col += 1;
    }
    expandedRows.push(row);
  }
  return expandedRows;
}

/**
 * Parses official Google Cloud Model Garden pricing HTML into structured Standard & Priority
 * token rates across Gemini 4, Gemini 3, and Gemini 2.5 models.
 */
export function parseOfficialPricingHtml(html: string, checkedAt: string): Record<string, DeclaredPrice> {
  const tables = [...html.matchAll(/<table\b[^>]*>([\s\S]*?)<\/table>/gi)];
  const work = new Map<string, WorkingModel>();
  const ensure = (id: string): WorkingModel => {
    let item = work.get(id);
    if (!item) {
      item = emptyWorking();
      work.set(id, item);
    }
    return item;
  };

  let gemini4TableOrdinal = 0;

  for (const match of tables) {
    const tableHtml = match[1];
    const headers = [...tableHtml.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map(h => stripHtml(h[1]));
    if (headers.length < 4 || !/^Model$/i.test(headers[0])) continue;
    const headerJoined = headers.join(' | ');
    if (/Flex\/Batch|Batch API|Grounding|\/1,000|per 1 count/i.test(headerJoined)) continue;

    const tbodyMatch = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i.exec(tableHtml);
    if (!tbodyMatch) continue;
    const rows = expandTableBodyRows(tbodyMatch[1]);
    if (!rows.length) continue;

    const hasRegionCol = headers.some(h => /^Region$/i.test(h));
    const isGemini4Layout = hasRegionCol && headers.some(h => /Cache write/i.test(h));
    let isPriority = /\bwith Priority\b/i.test(headerJoined);
    if (isGemini4Layout) {
      const ordinal = gemini4TableOrdinal++;
      if (ordinal === 0) isPriority = false;
      else if (ordinal === 1) isPriority = true;
      else continue; // Table 2 is Batch / Deferred (0.5x)
    }

    const regionColIdx = hasRegionCol ? headers.findIndex(h => /^Region$/i.test(h)) : -1;
    const priceColIdx = regionColIdx >= 0 ? regionColIdx + 1 : 2;
    const over200kPriceColIdx = priceColIdx + 1 < headers.length
      && />\s*200K\b/i.test(headers[priceColIdx + 1])
      && !/cached?/i.test(headers[priceColIdx + 1])
      ? priceColIdx + 1
      : -1;
    const cacheColIdx = headers.findIndex(h => /cached? (?:input|read)/i.test(h));
    const over200kCacheColIdx = cacheColIdx >= 0
      && cacheColIdx + 1 < headers.length
      && />\s*200K\b/i.test(headers[cacheColIdx + 1])
      ? cacheColIdx + 1
      : -1;

    let currentLabel: ParsedModelLabel = { ids: [] };
    let currentModelText = '';
    let currentType = '';

    for (const cells of rows) {
      if (cells.length <= priceColIdx) continue;
      const modelText = cells[0] ?? '';
      if (modelText && modelText !== currentModelText) {
        currentModelText = modelText;
        currentLabel = parseModelLabelCell(modelText);
        currentType = '';
      }
      if (cells[1]) currentType = cells[1];
      if (!currentLabel.ids.length || !currentType) continue;

      const isAudioInputRow = /^Audio\s+Input\b/i.test(currentType);
      const isInputRow = /^Input\s*\(text/i.test(currentType);
      const isOutputRow = /^Text output/i.test(currentType);
      if (isAudioInputRow) {
        if (!isPriority && !currentLabel.promoEndsAt) {
          for (const id of currentLabel.ids) ensure(id).hasAudioInput = true;
        }
        continue;
      }
      if (!isInputRow && !isOutputRow) continue;

      const price = parseUsd(cells[priceColIdx]);
      if (price === null) continue;
      const cachePrice = isInputRow && cacheColIdx >= 0 ? parseUsd(cells[cacheColIdx]) : null;
      const overPrice = over200kPriceColIdx >= 0 ? parseUsd(cells[over200kPriceColIdx]) : null;
      const overCachePrice = isInputRow && over200kCacheColIdx >= 0 ? parseUsd(cells[over200kCacheColIdx]) : null;

      const regionCell = regionColIdx >= 0 ? (cells[regionColIdx] ?? '') : '';
      const targetRegions: Array<'global' | 'regional'> = !hasRegionCol
        ? ['global', 'regional']
        : /^Non-global/i.test(regionCell)
          ? ['regional']
          : /^Global/i.test(regionCell)
            ? ['global']
            : [];
      if (!targetRegions.length) continue;

      for (const id of currentLabel.ids) {
        const entry = ensure(id);
        if (isInputRow && !isPriority && !currentLabel.promoEndsAt) {
          if (/\bimage\b/i.test(currentType) && /\bvideo\b/i.test(currentType)) {
            entry.hasImageVideoInput = true;
            if (/\baudio\b/i.test(currentType)) entry.hasAudioInput = true;
          }
        }
        if (currentLabel.promoEndsAt) {
          if (!entry.promoEndsAt || currentLabel.promoEndsAt > entry.promoEndsAt) {
            entry.promoEndsAt = currentLabel.promoEndsAt;
          }
        }
        for (const region of targetRegions) {
          const bucket = currentLabel.promoEndsAt
            ? (isPriority
                ? (region === 'global' ? entry.promoPriorityGlobal : entry.promoPriorityRegional)
                : (region === 'global' ? entry.promoGlobal : entry.promoRegional))
            : (isPriority
                ? (region === 'global' ? entry.priorityGlobal : entry.priorityRegional)
                : (region === 'global' ? entry.global : entry.regional));

          if (isInputRow) {
            bucket.input = price;
            if (cachePrice !== null) bucket.cachedInput = cachePrice;
          } else {
            bucket.output = price;
          }

          if (!currentLabel.promoEndsAt && overPrice !== null) {
            const overBucket = isPriority
              ? (region === 'global' ? entry.overPriorityGlobal : entry.overPriorityRegional)
              : (region === 'global' ? entry.overGlobal : entry.overRegional);
            if (isInputRow) {
              overBucket.input = overPrice;
              if (overCachePrice !== null) overBucket.cachedInput = overCachePrice;
            } else {
              overBucket.output = overPrice;
            }
          }
        }
      }
    }
  }

  const result: Record<string, DeclaredPrice> = {};
  for (const [id, item] of work.entries()) {
    const stdGlobal = finalizeRates(item.global);
    if (!stdGlobal) continue;
    const stdRegional = finalizeRates(item.regional);
    const prioGlobal = finalizeRates(item.priorityGlobal);
    const prioRegional = finalizeRates(item.priorityRegional);
    const overGlobal = distinctOver200k(stdGlobal, finalizeRates(item.overGlobal));
    const overRegional = distinctOver200k(stdRegional, finalizeRates(item.overRegional));
    const overPriorityGlobal = distinctOver200k(prioGlobal, finalizeRates(item.overPriorityGlobal));
    const overPriorityRegional = distinctOver200k(prioRegional, finalizeRates(item.overPriorityRegional));
    const hasOver200k = Boolean(overGlobal || overRegional || overPriorityGlobal || overPriorityRegional);
    const promoGlobal = finalizeRates(item.promoGlobal);
    const promoRegional = finalizeRates(item.promoRegional);
    const promoPriorityGlobal = finalizeRates(item.promoPriorityGlobal);
    const promoPriorityRegional = finalizeRates(item.promoPriorityRegional);
    const multimodalInput = item.multimodalInput || (item.hasImageVideoInput && item.hasAudioInput);

    result[id] = {
      ...(multimodalInput ? { multimodalInput: true } : {}),
      global: stdGlobal,
      regional: stdRegional,
      priorityGlobal: prioGlobal,
      priorityRegional: prioRegional,
      ...(hasOver200k
        ? {
            over200k: {
              ...(overGlobal ? { global: overGlobal } : {}),
              ...(overRegional ? { regional: overRegional } : {}),
              ...(overPriorityGlobal ? { priorityGlobal: overPriorityGlobal } : {}),
              ...(overPriorityRegional ? { priorityRegional: overPriorityRegional } : {}),
            },
          }
        : {}),
      checkedAt,
      ...(item.promoEndsAt && promoGlobal
        ? {
            promotion: {
              endsAt: item.promoEndsAt,
              global: promoGlobal,
              regional: promoRegional,
              ...(promoPriorityGlobal ? { priorityGlobal: promoPriorityGlobal } : {}),
              ...(promoPriorityRegional ? { priorityRegional: promoPriorityRegional } : {}),
            },
          }
        : {}),
    };
  }
  return result;
}

export class LivePricingCatalog {
  private cached: StoredLivePricing | null = null;
  private inFlight: Promise<StoredLivePricing> | null = null;
  private backoffUntil = 0;

  constructor(
    private readonly store: StateStore,
    private readonly request: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {
    const stored = store.read<StoredLivePricing>(LIVE_PRICING_FILE);
    const current = this.now();
    if (stored && typeof stored === 'object' && stored.models && typeof stored.models === 'object'
      && Object.keys(stored.models).length >= MIN_PARSED_MODELS
      && isValidLivePricingFetchedAt(stored.fetchedAt, current)) {
      this.cached = stored;
      setLivePricingCatalog(stored.models, stored.checkedAt, stored.fetchedAt, current);
    }
  }

  snapshot(): StoredLivePricing | null {
    return this.cached;
  }

  isFresh(): boolean {
    return Boolean(this.cached && (this.now() - this.cached.fetchedAt) < LIVE_PRICING_TTL_MS);
  }

  async refresh(options: { force?: boolean; signal?: AbortSignal } = {}): Promise<{
    live: boolean;
    fetchedAt: number | null;
    checkedAt: string | null;
    modelCount: number;
    error?: string;
  }> {
    const current = this.now();
    if (!options.force && this.cached && current - this.cached.fetchedAt < LIVE_PRICING_TTL_MS) {
      setLivePricingCatalog(this.cached.models, this.cached.checkedAt, this.cached.fetchedAt, current);
      return {
        live: true,
        fetchedAt: this.cached.fetchedAt,
        checkedAt: this.cached.checkedAt,
        modelCount: Object.keys(this.cached.models).length,
      };
    }
    if (!options.force && current < this.backoffUntil) {
      return {
        live: Boolean(this.cached),
        fetchedAt: this.cached?.fetchedAt ?? null,
        checkedAt: this.cached?.checkedAt ?? null,
        modelCount: this.cached ? Object.keys(this.cached.models).length : 0,
      };
    }
    if (this.inFlight) {
      try {
        const done = await this.inFlight;
        return {
          live: true,
          fetchedAt: done.fetchedAt,
          checkedAt: done.checkedAt,
          modelCount: Object.keys(done.models).length,
        };
      } catch (error) {
        return {
          live: Boolean(this.cached),
          fetchedAt: this.cached?.fetchedAt ?? null,
          checkedAt: this.cached?.checkedAt ?? null,
          modelCount: this.cached ? Object.keys(this.cached.models).length : 0,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }

    const task = (async (): Promise<StoredLivePricing> => {
      const rep = await this.request(PRICING_SOURCE, {
        method: 'GET',
        headers: { Accept: 'text/html' },
        redirect: 'error',
        signal: auxiliarySignal(options.signal, 15_000),
      });
      if (!rep.ok) throw new Error(`Google Cloud pricing HTTP ${rep.status}`);
      const html = await readLimitedText(rep, MAX_PRICING_HTML_BYTES, 'Google Cloud pricing');
      // A slower response from an earlier request cannot supersede a later request.
      const fetchedAt = current;
      const received = this.now();
      if (!isValidLivePricingFetchedAt(fetchedAt, received)) {
        throw new Error('Google Cloud pricing clock returned an invalid timestamp');
      }
      const checkedAt = new Date(fetchedAt).toISOString().slice(0, 10);
      const models = parseOfficialPricingHtml(html, checkedAt);
      if (Object.keys(models).length < MIN_PARSED_MODELS) {
        throw new Error('Google Cloud pricing page did not contain expected model pricing tables');
      }
      const stored: StoredLivePricing = {
        fetchedAt,
        checkedAt,
        source: PRICING_SOURCE,
        models,
      };
      this.cached = stored;
      this.backoffUntil = 0;
      this.store.write(LIVE_PRICING_FILE, stored);
      setLivePricingCatalog(stored.models, stored.checkedAt, stored.fetchedAt, received);
      return stored;
    })();

    this.inFlight = task;
    try {
      const done = await task;
      return {
        live: true,
        fetchedAt: done.fetchedAt,
        checkedAt: done.checkedAt,
        modelCount: Object.keys(done.models).length,
      };
    } catch (error) {
      this.backoffUntil = this.now() + LIVE_PRICING_BACKOFF_MS;
      return {
        live: Boolean(this.cached),
        fetchedAt: this.cached?.fetchedAt ?? null,
        checkedAt: this.cached?.checkedAt ?? null,
        modelCount: this.cached ? Object.keys(this.cached.models).length : 0,
        error: error instanceof Error ? error.message : String(error),
      };
    } finally {
      if (this.inFlight === task) this.inFlight = null;
    }
  }
}
