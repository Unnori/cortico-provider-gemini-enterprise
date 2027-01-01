import type { PriceDefinition } from 'cortico/providers/pricebook.ts';
import { LOCATION_PATTERN } from './locations.ts';

/** Public, standard on-demand prices. This is a dated declaration, not an account balance or live quote. */
export const PRICING_SOURCE = 'https://cloud.google.com/model-garden/pricing';
export const PRICING_CHECKED_AT = '2026-11-17';

export interface TokenRates {
  input: number;
  output: number;
  cachedInput: number;
}
export interface PricingMultipliers {
  region: number;
  serviceTier: number;
  combined: number;
}
export interface ModelPricing {
  model: string;
  location: string;
  serviceTier?: 'standard' | 'priority';
  status: 'available' | 'unavailable';
  currency: 'USD';
  unit: 'perMillionTokens';
  source: string;
  checkedAt: string;
  pricingOrigin?: 'live' | 'snapshot';
  liveFetchedAt?: number | null;
  multipliers?: PricingMultipliers;
  baseGlobalRates?: TokenRates;
  /** Account credits, negotiated discounts and taxes are deliberately excluded. */
  rates?: TokenRates;
  /** Published > 200K input token band rates when distinct from <= 200K rates. */
  over200kRates?: TokenRates;
  promotion?: { kind: 'credits-back'; endsAt: string; rates: TokenRates };
  reason?: 'unknown-model' | 'invalid-location' | 'invalid-date' | 'historical-date';
  /** Language-neutral facts for the panel to localize. */
  notes: string[];
}

export interface DeclaredPrice {
  multimodalInput?: boolean;
  global: TokenRates;
  regional?: TokenRates;
  priorityGlobal?: TokenRates;
  priorityRegional?: TokenRates;
  over200k?: {
    global?: TokenRates;
    regional?: TokenRates;
    priorityGlobal?: TokenRates;
    priorityRegional?: TokenRates;
  };
  checkedAt?: string;
  promotion?: {
    endsAt: string;
    global: TokenRates;
    regional?: TokenRates;
    priorityGlobal?: TokenRates;
    priorityRegional?: TokenRates;
  };
}

let liveCatalog: Record<string, DeclaredPrice> | null = null;
let liveCheckedAt: string | null = null;
let liveFetchedAtMs: number | null = null;

/** Future-dated caches must not pin the shared price table. */
export function isValidLivePricingFetchedAt(fetchedAt: unknown, referenceNow: number = Date.now()): fetchedAt is number {
  return typeof fetchedAt === 'number'
    && Number.isFinite(fetchedAt)
    && fetchedAt > 0
    && Number.isFinite(referenceNow)
    && fetchedAt <= referenceNow;
}

export function listsMultimodalInput(model: string): boolean {
  return (liveCatalog?.[model] ?? PRICES[model])?.multimodalInput === true;
}

export function setLivePricingCatalog(
  models: Record<string, DeclaredPrice>,
  checkedAt: string,
  fetchedAt: number,
  referenceNow: number = Date.now(),
): void {
  // Only the newest valid fetch of the shared public price table may become the live catalog.
  if (!isValidLivePricingFetchedAt(fetchedAt, referenceNow)) return;
  const currentFetchedAt = liveFetchedAtMs;
  if (liveCatalog && isValidLivePricingFetchedAt(currentFetchedAt, referenceNow) && fetchedAt <= currentFetchedAt) return;
  liveCatalog = structuredClone(models);
  liveCheckedAt = checkedAt;
  liveFetchedAtMs = fetchedAt;
}

export function clearLivePricingCatalog(): void {
  liveCatalog = null;
  liveCheckedAt = null;
  liveFetchedAtMs = null;
}

export function livePricingStatus(): { active: boolean; checkedAt: string | null; fetchedAt: number | null; count: number } {
  return {
    active: Boolean(liveCatalog),
    checkedAt: liveCheckedAt,
    fetchedAt: liveFetchedAtMs,
    count: liveCatalog ? Object.keys(liveCatalog).length : 0,
  };
}
/**
 * Exact IDs only: tuned, preview, cyber, Live and version-suffixed models have separate SKUs.
 * Both <=200K and >200K columns state the same rates for the declared Flash model.
 * Gemini 4's input column covers text/image/video/audio without a context-price band.
 * Priority PayGo public rates (1.8x standard) verified from https://cloud.google.com/model-garden/pricing on 2026-12-10.
 * The page marks the reduced Flash/Argon/Carbon prices as 50% credits back on net spend;
 * those are displayed separately and never subtracted from the request's public-price estimate.
 */
const PRICES: Readonly<Record<string, DeclaredPrice>> = {
  'gemini-titanium': {
    checkedAt: '2026-12-21', multimodalInput: true,
    global: { input: 6, output: 30, cachedInput: 0.3 },
    regional: { input: 6.6, output: 33, cachedInput: 0.33 },
    priorityGlobal: { input: 10.8, output: 54, cachedInput: 0.54 },
    priorityRegional: { input: 11.88, output: 59.4, cachedInput: 0.594 },
  },
  'gemini-helium': {
    checkedAt: '2026-12-21', multimodalInput: true,
    global: { input: 1.5, output: 7.5, cachedInput: 0.075 },
    regional: { input: 1.65, output: 8.25, cachedInput: 0.0825 },
    priorityGlobal: { input: 2.7, output: 13.5, cachedInput: 0.135 },
    priorityRegional: { input: 2.97, output: 14.85, cachedInput: 0.1485 },
  },
  'gemini-3.8-flash': {
    global: { input: 1.5, output: 7.5, cachedInput: 0.15 },
    regional: { input: 1.65, output: 8.25, cachedInput: 0.165 },
    priorityGlobal: { input: 2.7, output: 13.5, cachedInput: 0.27 },
    priorityRegional: { input: 2.97, output: 14.85, cachedInput: 0.297 },
    promotion: { endsAt: '2026-12-31',
      global: { input: 0.75, output: 3.75, cachedInput: 0.075 },
      regional: { input: 0.825, output: 4.125, cachedInput: 0.0825 },
      priorityGlobal: { input: 1.35, output: 6.75, cachedInput: 0.135 },
      priorityRegional: { input: 1.485, output: 7.425, cachedInput: 0.1485 } },
  },
  'gemini-4-argon': {
    global: { input: 4, output: 20, cachedInput: 0.2 },
    regional: { input: 4.4, output: 22, cachedInput: 0.22 },
    priorityGlobal: { input: 7.2, output: 36, cachedInput: 0.36 },
    priorityRegional: { input: 7.92, output: 39.6, cachedInput: 0.396 },
    promotion: { endsAt: '2026-11-30',
      global: { input: 2, output: 10, cachedInput: 0.1 },
      regional: { input: 2.2, output: 11, cachedInput: 0.11 },
      priorityGlobal: { input: 3.6, output: 18, cachedInput: 0.18 },
      priorityRegional: { input: 3.96, output: 19.8, cachedInput: 0.198 } },
  },
  'gemini-4-carbon': {
    global: { input: 4, output: 20, cachedInput: 0.2 },
    regional: { input: 4.4, output: 22, cachedInput: 0.22 },
    priorityGlobal: { input: 7.2, output: 36, cachedInput: 0.36 },
    priorityRegional: { input: 7.92, output: 39.6, cachedInput: 0.396 },
    promotion: { endsAt: '2026-11-30',
      global: { input: 2, output: 10, cachedInput: 0.1 },
      regional: { input: 2.2, output: 11, cachedInput: 0.11 },
      priorityGlobal: { input: 3.6, output: 18, cachedInput: 0.18 },
      priorityRegional: { input: 3.96, output: 19.8, cachedInput: 0.198 } },
  },
  'gemini-4-hydrogen': {
    global: { input: 1.5, output: 7.5, cachedInput: 0.075 },
    regional: { input: 1.65, output: 8.25, cachedInput: 0.0825 },
    priorityGlobal: { input: 2.7, output: 13.5, cachedInput: 0.135 },
    priorityRegional: { input: 2.97, output: 14.85, cachedInput: 0.1485 },
  },
  'gemini-4-neon': {
    checkedAt: '2026-11-19',
    global: { input: 3, output: 15, cachedInput: 0.15 },
    regional: { input: 3.3, output: 16.5, cachedInput: 0.165 },
    priorityGlobal: { input: 5.4, output: 27, cachedInput: 0.27 },
    priorityRegional: { input: 5.94, output: 29.7, cachedInput: 0.297 },
  },
};

function rateRules(rates: TokenRates): PriceDefinition['rules'] {
  return [
    { meter: 'uncachedInput', perMillion: rates.input },
    { meter: 'cachedInput', perMillion: rates.cachedInput },
    { meter: 'output', perMillion: rates.output },
  ];
}

function ratesDiffer(a: TokenRates, b: TokenRates): boolean {
  return a.input !== b.input || a.output !== b.output || a.cachedInput !== b.cachedInput;
}

function priceSchedule(
  rates: TokenRates,
  over200k?: TokenRates,
): { rules: PriceDefinition['rules']; inputBands?: PriceDefinition['inputBands'] } {
  return {
    rules: rateRules(rates),
    ...(over200k && ratesDiffer(rates, over200k)
      ? { inputBands: [{ from: 200_001, rules: rateRules(over200k) }] }
      : {}),
  };
}

function roundFactor(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Selecting a model and location is enough; this read does not log in or send a model request. */
export function modelPricing(
  model: string,
  location = 'global',
  now: Date | string | number = Date.now(),
  serviceTier?: string | null,
): ModelPricing {
  const tier: 'standard' | 'priority' = serviceTier === 'priority' ? 'priority' : 'standard';
  const result: ModelPricing = { model, location, serviceTier: tier, status: 'unavailable', currency: 'USD', unit: 'perMillionTokens',
    source: PRICING_SOURCE, checkedAt: PRICING_CHECKED_AT, pricingOrigin: 'snapshot', liveFetchedAt: liveFetchedAtMs, notes: [] };
  if (!LOCATION_PATTERN.test(location)) return { ...result, reason: 'invalid-location' };
  const liveDeclared = liveCatalog && Object.hasOwn(liveCatalog, model) ? liveCatalog[model] : undefined;
  const staticDeclared = Object.hasOwn(PRICES, model) ? PRICES[model] : undefined;
  const isGlobal = location === 'global';
  const select = (price: DeclaredPrice | undefined) => tier === 'priority'
    ? (isGlobal ? price?.priorityGlobal : price?.priorityRegional)
    : (isGlobal ? price?.global : price?.regional);
  const isLive = Boolean(select(liveDeclared));
  const declared = isLive ? liveDeclared : staticDeclared;
  if (!declared) return { ...result, reason: 'unknown-model' };
  result.pricingOrigin = isLive ? 'live' : 'snapshot';
  result.checkedAt = declared.checkedAt ?? (isLive ? (liveCheckedAt ?? PRICING_CHECKED_AT) : PRICING_CHECKED_AT);
  const timestamp = new Date(now).getTime();
  if (!Number.isFinite(timestamp)) return { ...result, reason: 'invalid-date' };
  const day = new Date(timestamp).toISOString().slice(0, 10);
  if (!isLive && day < result.checkedAt) return { ...result, reason: 'historical-date' };
  const selectedRates = select(declared);
  if (!selectedRates) return { ...result, reason: 'unknown-model' };
  result.status = 'available';
  result.rates = { ...selectedRates };
  const over200kSelected = tier === 'priority'
    ? (isGlobal ? declared.over200k?.priorityGlobal : declared.over200k?.priorityRegional)
    : (isGlobal ? declared.over200k?.global : declared.over200k?.regional);
  if (over200kSelected && ratesDiffer(selectedRates, over200kSelected)) {
    result.over200kRates = { ...over200kSelected };
  }
  result.baseGlobalRates = { ...declared.global };
  const standard = isGlobal ? declared.global : declared.regional;
  if (standard && standard.input > 0 && declared.global.input > 0) {
    result.multipliers = {
      region: roundFactor(standard.input / declared.global.input),
      serviceTier: roundFactor(selectedRates.input / standard.input),
      combined: roundFactor(selectedRates.input / declared.global.input),
    };
  }
  result.notes = ['public-price-snapshot', tier === 'priority' ? 'priority-paygo' : 'standard-on-demand', 'all-declared-input-modalities',
    'output-includes-reasoning', 'excludes-credits-discounts-tax', 'excludes-explicit-cache-storage-and-grounding'];
  if (declared.promotion && day <= declared.promotion.endsAt) {
    const promoRates = tier === 'priority'
      ? (isGlobal ? declared.promotion.priorityGlobal : declared.promotion.priorityRegional)
      : (isGlobal ? declared.promotion.global : declared.promotion.regional);
    if (promoRates) {
      result.promotion = { kind: 'credits-back', endsAt: declared.promotion.endsAt, rates: { ...promoRates } };
      result.notes.push('promotional-credits-not-deducted');
    }
  }
  return result;
}

/** Estimate on-demand charges before credits; the final Google Cloud invoice can differ. */
export function providerPrices(
  model: string,
  location = 'global',
  startedAt: Date | string | number = Date.now(),
  requestedServiceTier?: string | null,
): PriceDefinition[] {
  const standard = modelPricing(model, location, startedAt, 'standard');
  if (!standard.rates) return [];
  if (requestedServiceTier === 'priority') {
    const priority = modelPricing(model, location, startedAt, 'priority');
    if (!priority.rates) return [];
    return [{
      models: [model],
      currency: standard.currency,
      basis: 'marginal',
      source: `${standard.source} (checked ${standard.checkedAt}; ${location}; priority/standard on-demand; before account credits)`,
      ...priceSchedule(standard.rates, standard.over200kRates),
      serviceTiers: {
        standard: priceSchedule(standard.rates, standard.over200kRates),
        priority: priceSchedule(priority.rates, priority.over200kRates),
      },
    }];
  }
  return [{
    models: [model],
    currency: standard.currency,
    basis: 'marginal',
    source: `${standard.source} (checked ${standard.checkedAt}; ${location}; standard on-demand; before account credits)`,
    ...priceSchedule(standard.rates, standard.over200kRates),
  }];
}
