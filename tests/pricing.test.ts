import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PRICING_SOURCE, clearLivePricingCatalog, listsMultimodalInput, livePricingStatus, modelPricing, providerPrices, setLivePricingCatalog, type DeclaredPrice } from '../src/pricing.ts';
import { inputProfile } from '../src/catalog.ts';
import { LivePricingCatalog, parseOfficialPricingHtml } from '../src/live-pricing.ts';
import { StateStore } from '../src/state.ts';
import { quotePrices, validatePrices } from 'cortico/providers/pricebook.ts';

const dirs: string[] = [];
afterEach(() => {
  clearLivePricingCatalog();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const NOVEMBER = '2026-11-17T12:00:00Z';
const NEON_SNAPSHOT = '2026-11-19T12:00:00Z';

describe('official model price declarations', () => {
  it('uses the UTC day of the public price snapshot even after local midnight', () => {
    for (const model of ['gemini-helium', 'gemini-titanium']) {
      expect(modelPricing(model, 'global', '2026-12-22T00:01:00+08:00')).toMatchObject({
        pricingOrigin: 'snapshot', status: 'available', checkedAt: '2026-12-21',
      });
      expect(modelPricing(model, 'global', '2026-12-20T23:59:59Z').reason).toBe('historical-date');
    }
  });

  it('reads names without version digits and never extrapolates missing tiers or MIME declarations', () => {
    const html = `<table><thead><tr><th>Model</th><th>Type</th><th>Region</th><th>Price</th><th>Cache read</th><th>Cache write</th></tr></thead>
      <tbody>${['Helium', 'Krypton'].map(name => `<tr><td>Gemini ${name}</td><td>Input (text, image, video, audio)</td><td>Global</td><td>$1.50</td><td>$0.075</td><td>$1.875</td></tr>
      <tr><td></td><td>Text output (response and reasoning)</td><td>Global</td><td>$7.50</td><td>$7.50</td><td>$7.50</td></tr>`).join('')}</tbody></table>`;
    const parsed = parseOfficialPricingHtml(html, '2026-12-22');
    setLivePricingCatalog(parsed, '2026-12-22', Date.now());
    expect(modelPricing('gemini-helium')).toMatchObject({ pricingOrigin: 'live', rates: { input: 1.5, cachedInput: 0.075, output: 7.5 } });
    expect(inputProfile('gemini-helium').mode).toBe('verified');
    expect(inputProfile('gemini-krypton').mode).toBe('priceTable');
    expect(inputProfile('gemini-krypton').input).not.toContain('application/msword');
    expect(inputProfile('gemini-krypton', ['text']).input).toEqual([]);
    expect(providerPrices('gemini-krypton', 'global', Date.now(), 'priority')).toEqual([]);
    expect(modelPricing('gemini-krypton', 'us').status).toBe('unavailable');
    expect(modelPricing('gemini-4-helium').status).toBe('unavailable');
  });
  it('quotes all input modalities and combined response/reasoning output without double-counting cached input', () => {
    const state = modelPricing('gemini-4-hydrogen', 'global', NOVEMBER);
    expect(state).toMatchObject({ status: 'available', currency: 'USD', checkedAt: '2026-11-17',
      rates: { input: 1.5, output: 7.5, cachedInput: 0.075 } });
    const definitions = providerPrices(state.model, state.location, NOVEMBER);
    expect(validatePrices(definitions)).toHaveLength(1);
    const [quote] = quotePrices({ kind: 'gemini-enterprise', baseUrl: 'https://aiplatform.googleapis.com' }, { model: state.model }, { startedAt: NOVEMBER, requestedServiceTier: null }, definitions);
    expect(quote.basis).toBe('marginal');
    expect(quote.rules.map(rule => rule.meter)).toEqual(['uncachedInput', 'cachedInput', 'output']);
    expect(quote.rules.some(rule => rule.meter === 'reasoning')).toBe(false);
  });

  it('uses the explicitly published non-global prices including two-digit regions', () => {
    expect(modelPricing('gemini-4-carbon', 'asia-east1', NOVEMBER).rates).toEqual({ input: 4.4, output: 22, cachedInput: 0.22 });
    expect(modelPricing('gemini-4-carbon', 'europe-west10', NOVEMBER).rates).toEqual({ input: 4.4, output: 22, cachedInput: 0.22 });
    expect(modelPricing('gemini-4-carbon', 'europe-west12', NOVEMBER).rates).toEqual({ input: 4.4, output: 22, cachedInput: 0.22 });
    expect(modelPricing('gemini-3.8-flash', 'us', NOVEMBER)).toMatchObject({ rates: { input: 1.65, output: 8.25, cachedInput: 0.165 },
      promotion: { rates: { input: 0.825, output: 4.125, cachedInput: 0.0825 } } });
  });

  it('uses the Neon standard rates with a separate verification date', () => {
    expect(modelPricing('gemini-4-neon', 'global', NEON_SNAPSHOT)).toMatchObject({ status: 'available', checkedAt: '2026-11-19',
      rates: { input: 3, output: 15, cachedInput: 0.15 } });
    expect(modelPricing('gemini-4-neon', 'eu', NEON_SNAPSHOT).rates).toEqual({ input: 3.3, output: 16.5, cachedInput: 0.165 });
    expect(providerPrices('gemini-4-neon', 'global', NOVEMBER)).toEqual([]);
  });

  it('keeps promotional credits separate from the request price and expires their display', () => {
    const before = modelPricing('gemini-4-argon', 'global', NOVEMBER);
    expect(before.rates).toEqual({ input: 4, output: 20, cachedInput: 0.2 });
    expect(before.promotion).toMatchObject({ kind: 'credits-back', endsAt: '2026-11-30', rates: { input: 2, output: 10, cachedInput: 0.1 } });
    expect(modelPricing('gemini-4-argon', 'global', '2026-12-01T00:00:00Z').promotion).toBeUndefined();
    expect(modelPricing('gemini-3.8-flash', 'global', '2026-12-31T23:00:00Z').promotion).toBeDefined();
    const after = modelPricing('gemini-3.8-flash', 'global', '2027-01-01T00:00:00Z');
    expect(after.promotion).toBeUndefined(); expect(after.rates).toEqual(modelPricing('gemini-3.8-flash', 'global', NOVEMBER).rates);
  });

  it('does not guess prices for unknown models, aliases, endpoint variants, or invalid dates/regions', () => {
    for (const model of ['gemini-4-carbon-cyber-permissive', 'gemini-4-hydrogen-001', 'gemini-unpublished', '__proto__', 'constructor']) {
      expect(modelPricing(model, 'global', NOVEMBER)).toMatchObject({ status: 'unavailable', reason: 'unknown-model' });
      expect(providerPrices(model, 'global', NOVEMBER)).toEqual([]);
    }
    expect(modelPricing('gemini-4-hydrogen', 'global/../', NOVEMBER)).toMatchObject({ status: 'unavailable', reason: 'invalid-location' });
    expect(modelPricing('gemini-4-hydrogen', 'global', 'not-a-date')).toMatchObject({ status: 'unavailable', reason: 'invalid-date' });
    expect(modelPricing('gemini-4-hydrogen', 'global', '2026-10-01')).toMatchObject({ status: 'unavailable', reason: 'historical-date' });
  });

  it('returns independent values and does not invent explicit cache write or storage prices', () => {
    const modified = modelPricing('gemini-4-hydrogen', 'global', NOVEMBER);
    modified.rates!.input = 0; modified.notes.push('mutated');
    const next = modelPricing('gemini-4-hydrogen', 'global', NOVEMBER);
    expect(next.rates!.input).toBe(1.5); expect(next.notes).not.toContain('mutated');
    expect(next.rates).not.toHaveProperty('cacheWrite'); expect(next.rates).not.toHaveProperty('cacheStorage');
  });

  it('provides verified 1.8x Priority PayGo rates and dual-tier pricebook schedules', () => {
    const priority = modelPricing('gemini-4-neon', 'global', NEON_SNAPSHOT, 'priority');
    expect(priority).toMatchObject({
      status: 'available',
      serviceTier: 'priority',
      rates: { input: 5.4, output: 27, cachedInput: 0.27 },
    });
    expect(priority.notes).toContain('priority-paygo');
    const regionalPriority = modelPricing('gemini-3.8-flash', 'eu', NOVEMBER, 'priority');
    expect(regionalPriority).toMatchObject({
      status: 'available',
      serviceTier: 'priority',
      rates: { input: 2.97, output: 14.85, cachedInput: 0.297 },
      promotion: { rates: { input: 1.485, output: 7.425, cachedInput: 0.1485 } },
    });
    const defs = providerPrices('gemini-4-hydrogen', 'global', NOVEMBER, 'priority');
    expect(validatePrices(defs)).toHaveLength(1);
    expect(defs[0].serviceTiers?.priority?.rules).toEqual([
      { meter: 'uncachedInput', perMillion: 2.7 },
      { meter: 'cachedInput', perMillion: 0.135 },
      { meter: 'output', perMillion: 13.5 },
    ]);
    expect(defs[0].serviceTiers?.standard?.rules).toEqual([
      { meter: 'uncachedInput', perMillion: 1.5 },
      { meter: 'cachedInput', perMillion: 0.075 },
      { meter: 'output', perMillion: 7.5 },
    ]);
  });

  it('parses live Google Cloud pricing HTML tables, caches for 24h, and applies region x tier multipliers', async () => {
    const sampleHtml = `
      <table>
        <thead><tr><th>Model</th><th>Type</th><th>Region</th><th>Price (/1M tokens)</th><th>Cache read</th><th>Cache write</th></tr></thead>
        <tbody>
          <tr><td>Gemini 4 Neon</td><td>Input (text, image, video, audio)</td><td>Global</td><td>$3.50</td><td>$0.175</td><td>$4.375</td></tr>
          <tr><td></td><td></td><td>Non-global</td><td>$3.85</td><td>$0.1925</td><td>$4.8125</td></tr>
          <tr><td></td><td>Text output (response and reasoning)</td><td>Global</td><td>$17.50</td><td>$17.50</td><td>$17.50</td></tr>
          <tr><td></td><td></td><td>Non-global</td><td>$19.25</td><td>$19.25</td><td>$19.25</td></tr>
          <tr><td>Gemini 4 Hydrogen</td><td>Input (text, image, video, audio)</td><td>Global</td><td>$1.50</td><td>$0.075</td><td>$1.875</td></tr>
          <tr><td></td><td>Text output (response and reasoning)</td><td>Global</td><td>$7.50</td><td>$7.50</td><td>$7.50</td></tr>
        </tbody>
      </table>
      <table>
        <thead><tr><th>Model</th><th>Type</th><th>Region</th><th>Price (/1M tokens)</th><th>Cache read</th><th>Cache write</th></tr></thead>
        <tbody>
          <tr><td>Gemini 4 Neon</td><td>Input (text, image, video, audio)</td><td>Global</td><td>$6.30</td><td>$0.315</td><td>$7.875</td></tr>
          <tr><td></td><td></td><td>Non-global</td><td>$6.93</td><td>$0.3465</td><td>$8.6625</td></tr>
          <tr><td></td><td>Text output (response and reasoning)</td><td>Global</td><td>$31.50</td><td>$31.50</td><td>$31.50</td></tr>
          <tr><td></td><td></td><td>Non-global</td><td>$34.65</td><td>$34.65</td><td>$34.65</td></tr>
          <tr><td>Gemini 4 Hydrogen</td><td>Input (text, image, video, audio)</td><td>Global</td><td>$2.70</td><td>$0.135</td><td>$3.375</td></tr>
          <tr><td></td><td>Text output (response and reasoning)</td><td>Global</td><td>$13.50</td><td>$13.50</td><td>$13.50</td></tr>
        </tbody>
      </table>
      <table>
        <thead><tr><th>Model</th><th>Type</th><th>Region</th><th>Price &lt;= 200K input tokens</th><th>&gt; 200K</th><th>&lt;= 200K cached input tokens</th><th>&gt; 200K</th></tr></thead>
        <tbody>
          <tr><td>Gemini 3.8 Flash* through December 31, 2026</td><td>Input (text, image, video, audio)</td><td>Global</td><td>$0.75</td><td>$0.75</td><td>$0.075</td><td>$0.075</td></tr>
          <tr><td></td><td>Text output (response and reasoning)</td><td>Global</td><td>$3.75</td><td>$3.75</td><td>N/A</td><td>N/A</td></tr>
          <tr><td>Gemini 3.8 Flash Starting January 1, 2027</td><td>Input (text, image, video, audio)</td><td>Global</td><td>$1.50</td><td>$1.50</td><td>$0.15</td><td>$0.15</td></tr>
          <tr><td></td><td>Text output (response and reasoning)</td><td>Global</td><td>$7.50</td><td>$7.50</td><td>N/A</td><td>N/A</td></tr>
        </tbody>
      </table>
    `;
    const parsed = parseOfficialPricingHtml(sampleHtml, '2026-12-10');
    expect(parsed['gemini-4-neon']?.global).toEqual({ input: 3.5, output: 17.5, cachedInput: 0.175 });
    expect(parsed['gemini-4-neon']?.priorityRegional).toEqual({ input: 6.93, output: 34.65, cachedInput: 0.3465 });
    expect(parsed['gemini-3.8-flash']?.promotion?.endsAt).toBe('2026-12-31');

    const dir = mkdtempSync(join(tmpdir(), 'geap-live-price-')); dirs.push(dir);
    let clock = Date.parse('2026-12-10T12:00:00Z');
    const req = vi.fn(async () => new Response(sampleHtml, { status: 200, headers: { 'Content-Type': 'text/html' } }));
    const catalog = new LivePricingCatalog(new StateStore(dir), req, () => clock);
    const refreshed = await catalog.refresh();
    expect(refreshed).toMatchObject({ live: true, modelCount: 3, checkedAt: '2026-12-10' });
    expect(req).toHaveBeenCalledTimes(1);

    // Live pricing takes precedence and computes exact combined regional x priority multiplier (1.1 x 1.8 = 1.98)
    const liveNeon = modelPricing('gemini-4-neon', 'eu', clock, 'priority');
    expect(liveNeon).toMatchObject({
      status: 'available',
      pricingOrigin: 'live',
      rates: { input: 6.93, output: 34.65, cachedInput: 0.3465 },
      multipliers: { region: 1.1, serviceTier: 1.8, combined: 1.98 },
    });

    // Cached within 24h TTL without refetching
    clock += 60_000;
    await catalog.refresh();
    expect(req).toHaveBeenCalledTimes(1);
  });

  it('expands real rowspan body rows per model, ignores footnote superscripts, and keeps preview ids exact', () => {
    const sampleHtml = `
      <table>
        <thead><tr><th>Model</th><th>Type</th><th>Region</th><th>Price (/1M tokens)</th><th>Cache read</th><th>Cache write</th></tr></thead>
        <tbody>
          <tr><td rowspan="4">Gemini 4 Helium<sup>1</sup></td><td rowspan="2">Input (text, image, video, audio)</td><td>Global</td><td>$1.20</td><td>$0.12</td><td>$1.50</td></tr>
          <tr><td>Non-global</td><td>$1.32</td><td>$0.132</td><td>$1.65</td></tr>
          <tr><td rowspan="2">Text output (response and reasoning)</td><td>Global</td><td>$6.00</td><td>$6.00</td><td>$6.00</td></tr>
          <tr><td>Non-global</td><td>$6.60</td><td>$6.60</td><td>$6.60</td></tr>
          <tr><td rowspan="4">Gemini 4 Neon</td><td>Input (text, image, video, audio)</td><td>Global</td><td>$3.00</td><td>$0.30</td><td>$3.75</td></tr>
          <tr><td></td><td>Non-global</td><td>$3.30</td><td>$0.33</td><td>$4.125</td></tr>
          <tr><td>Text output (response and reasoning)</td><td>Global</td><td>$15.00</td><td>$15.00</td><td>$15.00</td></tr>
          <tr><td></td><td>Non-global</td><td>$16.50</td><td>$16.50</td><td>$16.50</td></tr>
          <tr><td>Gemini 4 Carbon (Preview)<sup>2</sup></td><td>Input (text, image, video, audio)</td><td>Global</td><td>$4.00</td><td>$0.40</td><td>$5.00</td></tr>
          <tr><td></td><td>Text output (response and reasoning)</td><td>Global</td><td>$20.00</td><td>$20.00</td><td>$20.00</td></tr>
          <tr><td>Gemini 4 Argon</td><td></td><td>Global</td><td>$9.99</td><td>$9.99</td><td>$9.99</td></tr>
          <tr><td></td><td>Input (text, image, video, audio)</td><td>Global</td><td>$5.00</td><td>$0.50</td><td>$6.25</td></tr>
        </tbody>
      </table>
    `;
    const parsed = parseOfficialPricingHtml(sampleHtml, '2026-12-10');

    expect(parsed['gemini-4-helium']).toMatchObject({
      global: { input: 1.2, output: 6, cachedInput: 0.12 },
      regional: { input: 1.32, output: 6.6, cachedInput: 0.132 },
    });
    expect(parsed['gemini-4-helium-1']).toBeUndefined();

    // Rowspan cells are repeated across rows; literal empty td cells stay empty and carry the previous type.
    expect(parsed['gemini-4-neon']).toMatchObject({
      global: { input: 3, output: 15, cachedInput: 0.3 },
      regional: { input: 3.3, output: 16.5, cachedInput: 0.33 },
    });

    expect(parsed['gemini-4-carbon-preview']).toMatchObject({
      global: { input: 4, output: 20, cachedInput: 0.4 },
    });
    expect(parsed['gemini-4-carbon']).toBeUndefined();
    expect(parsed['gemini-4-carbon-preview-2']).toBeUndefined();

    // A new model with an empty type cell must not inherit the previous model's output row (and alone cannot produce rates).
    expect(parsed['gemini-4-argon']).toBeUndefined();
  });
});

describe('live pricing freshness across cached profiles', () => {
  const CACHE_FILE = 'pricing-cache-v2.json';
  const NOW = Date.parse('2026-12-22T12:00:00Z');
  const MINUTE = 60_000;

  function priceTable(input: number): Record<string, DeclaredPrice> {
    const entry = (output: number): DeclaredPrice => ({
      checkedAt: '2026-12-22',
      global: { input, output, cachedInput: input / 10 },
    });
    return {
      'gemini-helium': entry(9),
      'gemini-titanium': entry(30),
      'gemini-4-neon': entry(15),
    };
  }

  function seededStore(fetchedAt: number, input: number): StateStore {
    const dir = mkdtempSync(join(tmpdir(), 'geap-price-profile-'));
    dirs.push(dir);
    const store = new StateStore(dir);
    store.write(CACHE_FILE, {
      fetchedAt,
      checkedAt: '2026-12-22',
      source: PRICING_SOURCE,
      models: priceTable(input),
    });
    return store;
  }

  function pricingHtml(input: number): string {
    const rows = ['Helium', 'Krypton', 'Neon'].map(name => `
      <tr><td>Gemini ${name}</td><td>Input (text, image, video, audio)</td><td>Global</td><td>$${input.toFixed(2)}</td><td>$0.10</td><td>$0.20</td></tr>
      <tr><td></td><td>Text output (response and reasoning)</td><td>Global</td><td>$9.00</td><td>$9.00</td><td>$9.00</td></tr>`).join('');
    return `<table><thead><tr><th>Model</th><th>Type</th><th>Region</th><th>Price</th><th>Cache read</th><th>Cache write</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  it('keeps the newer public quote when an older cached profile is loaded afterwards', async () => {
    const req = vi.fn(async () => new Response('', { status: 500 }));
    const a = new LivePricingCatalog(seededStore(NOW - 2 * MINUTE, 2), req, () => NOW);
    expect(modelPricing('gemini-helium', 'global', NOW)).toMatchObject({
      pricingOrigin: 'live', rates: { input: 2 }, liveFetchedAt: NOW - 2 * MINUTE,
    });

    const b = new LivePricingCatalog(seededStore(NOW - 360 * MINUTE, 1), req, () => NOW);
    expect(modelPricing('gemini-helium', 'global', NOW)).toMatchObject({
      pricingOrigin: 'live', rates: { input: 2 }, liveFetchedAt: NOW - 2 * MINUTE,
    });

    const refreshed = await a.refresh();
    expect(refreshed).toMatchObject({ live: true, fetchedAt: NOW - 2 * MINUTE, checkedAt: '2026-12-22', modelCount: 3 });
    expect(modelPricing('gemini-helium', 'global', NOW)).toMatchObject({
      pricingOrigin: 'live', rates: { input: 2 }, liveFetchedAt: NOW - 2 * MINUTE,
    });

    // A late reload of the old profile or its cached refresh still cannot masquerade as newer.
    new LivePricingCatalog(seededStore(NOW - 360 * MINUTE, 1), req, () => NOW);
    await b.refresh();
    expect(modelPricing('gemini-helium', 'global', NOW)).toMatchObject({ rates: { input: 2 }, liveFetchedAt: NOW - 2 * MINUTE });
    expect(req).not.toHaveBeenCalled();
  });

  it('keeps the newer public quote when the profiles are loaded in the reverse order', async () => {
    const req = vi.fn(async () => new Response('', { status: 500 }));
    const b = new LivePricingCatalog(seededStore(NOW - 360 * MINUTE, 1), req, () => NOW);
    expect(modelPricing('gemini-helium', 'global', NOW)).toMatchObject({ pricingOrigin: 'live', rates: { input: 1 } });

    const a = new LivePricingCatalog(seededStore(NOW - 2 * MINUTE, 2), req, () => NOW);
    expect(modelPricing('gemini-helium', 'global', NOW)).toMatchObject({
      pricingOrigin: 'live', rates: { input: 2 }, liveFetchedAt: NOW - 2 * MINUTE,
    });

    await a.refresh();
    await b.refresh();
    expect(modelPricing('gemini-helium', 'global', NOW)).toMatchObject({ rates: { input: 2 }, liveFetchedAt: NOW - 2 * MINUTE });
    expect(req).not.toHaveBeenCalled();
  });

  it('selects the newest valid fetch time directly and ignores stale or abnormal timestamps', () => {
    const now = Date.now();
    setLivePricingCatalog(priceTable(2), '2026-12-22', now - 2 * MINUTE);
    setLivePricingCatalog(priceTable(1), '2026-12-22', now - 360 * MINUTE);
    expect(modelPricing('gemini-helium', 'global', now)).toMatchObject({ pricingOrigin: 'live', rates: { input: 2 }, liveFetchedAt: now - 2 * MINUTE });

    const abnormal: unknown[] = [
      Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, 0, null, undefined, '1700000000000',
      now + 365 * 24 * 60 * MINUTE,
    ];
    for (const bad of abnormal) {
      setLivePricingCatalog(priceTable(9), '2026-12-22', bad as number);
      expect(modelPricing('gemini-helium', 'global', now)).toMatchObject({
        pricingOrigin: 'live', rates: { input: 2 }, liveFetchedAt: now - 2 * MINUTE,
      });
    }

    setLivePricingCatalog(priceTable(3), '2026-12-22', now - MINUTE);
    expect(modelPricing('gemini-helium', 'global', now)).toMatchObject({ rates: { input: 3 }, liveFetchedAt: now - MINUTE });
  });

  it('lets a genuinely newer manual refresh replace the shared quote and keeps clear working', async () => {
    let clock = NOW;
    const req = vi.fn(async () => new Response(pricingHtml(4), { status: 200, headers: { 'Content-Type': 'text/html' } }));
    const catalog = new LivePricingCatalog(seededStore(NOW - 360 * MINUTE, 1), req, () => clock);
    expect(modelPricing('gemini-helium', 'global', clock)).toMatchObject({ rates: { input: 1 } });

    clock = NOW + MINUTE;
    const refreshed = await catalog.refresh({ force: true });
    expect(refreshed).toMatchObject({ live: true, fetchedAt: clock, checkedAt: '2026-12-22', modelCount: 3 });
    expect(modelPricing('gemini-helium', 'global', clock)).toMatchObject({
      pricingOrigin: 'live', rates: { input: 4 }, liveFetchedAt: clock,
    });

    // A profile whose cached snapshot is now older cannot pull the refreshed price back.
    new LivePricingCatalog(seededStore(NOW - 2 * MINUTE, 2), req, () => clock);
    expect(modelPricing('gemini-helium', 'global', clock)).toMatchObject({ rates: { input: 4 }, liveFetchedAt: clock });

    clearLivePricingCatalog();
    expect(livePricingStatus()).toEqual({ active: false, checkedAt: null, fetchedAt: null, count: 0 });
    expect(modelPricing('gemini-helium', 'global', clock).pricingOrigin).toBe('snapshot');

    // After clearing, an older cached profile may seed the shared catalog again.
    new LivePricingCatalog(seededStore(clock - 60 * MINUTE, 6), req, () => clock);
    expect(modelPricing('gemini-helium', 'global', clock)).toMatchObject({ pricingOrigin: 'live', rates: { input: 6 }, liveFetchedAt: clock - 60 * MINUTE });
  });

  it('ignores a cached profile with an abnormal fetch time and lets a manual refresh recover', async () => {
    setLivePricingCatalog(priceTable(2), '2026-12-22', NOW - 2 * MINUTE, NOW);
    const dir = mkdtempSync(join(tmpdir(), 'geap-price-profile-'));
    dirs.push(dir);
    const store = new StateStore(dir);
    store.write(CACHE_FILE, { fetchedAt: Number.NaN, checkedAt: '2026-12-22', source: PRICING_SOURCE, models: priceTable(9) });

    const req = vi.fn(async () => new Response(pricingHtml(5), { status: 200, headers: { 'Content-Type': 'text/html' } }));
    const catalog = new LivePricingCatalog(store, req, () => NOW);
    expect(catalog.snapshot()).toBeNull();
    expect(modelPricing('gemini-helium', 'global', NOW)).toMatchObject({
      pricingOrigin: 'live', rates: { input: 2 }, liveFetchedAt: NOW - 2 * MINUTE,
    });

    const refreshed = await catalog.refresh();
    expect(req).toHaveBeenCalledTimes(1);
    expect(refreshed).toMatchObject({ live: true, fetchedAt: NOW, checkedAt: '2026-12-22', modelCount: 3 });
    expect(modelPricing('gemini-helium', 'global', NOW)).toMatchObject({ rates: { input: 5 }, liveFetchedAt: NOW });
  });

  it('does not roll back a newer refresh if the first request finishes last', async () => {
    let clock = NOW;
    let finish!: (response: Response) => void;
    const delayed = new Promise<Response>(resolve => { finish = resolve; });
    const a = new LivePricingCatalog(seededStore(NOW - MINUTE, 1), () => delayed, () => clock);
    const b = new LivePricingCatalog(seededStore(NOW + MINUTE, 9), async () => new Response(pricingHtml(3)), () => clock);
    expect(b.snapshot()).toBeNull();
    const first = a.refresh({ force: true });
    clock += 100;
    await b.refresh({ force: true });
    clock += 100;
    finish(new Response(pricingHtml(2)));
    expect((await first).live).toBe(true);
    expect(modelPricing('gemini-helium', 'global', clock).rates?.input).toBe(3);
  });

  it('parses > 200K bands, detects split Audio Input multimodal models, marks static Helium multimodal, and degrades concurrent refresh errors gracefully', async () => {
    expect(listsMultimodalInput('gemini-helium')).toBe(true);
    const html = `
      <table>
        <thead><tr>
          <th>Model</th><th>Type</th><th>Region</th>
          <th>Price (/1M tokens) &lt;= 200K input tokens</th>
          <th>Price (/1M tokens) &gt; 200K input tokens</th>
          <th>Price (/1M tokens) &lt;= 200K cached input tokens</th>
          <th>Price (/1M tokens) &gt; 200K cached input tokens</th>
        </tr></thead>
        <tbody>
          <tr><td>Gemini 3.1 Pro Preview</td><td>Input (text, image, video, audio)</td><td>Global</td><td>$2.00</td><td>$4.00</td><td>$0.20</td><td>$0.40</td></tr>
          <tr><td></td><td>Text output (response and reasoning)</td><td>Global</td><td>$12.00</td><td>$18.00</td><td>N/A</td><td>N/A</td></tr>
          <tr><td>Gemini 3.8 Flash</td><td>Input (text, image, video, audio)</td><td>Global</td><td>$1.50</td><td>$1.50</td><td>$0.15</td><td>$0.15</td></tr>
          <tr><td></td><td>Text output (response and reasoning)</td><td>Global</td><td>$7.50</td><td>$7.50</td><td>N/A</td><td>N/A</td></tr>
        </tbody>
      </table>
      <table>
        <thead><tr>
          <th>Model</th><th>Type</th>
          <th>Token Price &lt;= 200K tokens</th><th>Price &gt; 200K tokens</th>
          <th>Price &lt;= 200K cached input tokens</th><th>Price &gt; 200K cached input tokens</th>
        </tr></thead>
        <tbody>
          <tr><td>Gemini 2.5 Flash</td><td>Input (text, image, video)</td><td>$0.30</td><td>$0.30</td><td>$0.03</td><td>$0.03</td></tr>
          <tr><td></td><td>Audio Input</td><td>$1.00</td><td>$0.30</td><td>$0.10</td><td>$0.10</td></tr>
          <tr><td></td><td>Text output (response and reasoning)</td><td>$2.50</td><td>$2.50</td><td>N/A</td><td>N/A</td></tr>
        </tbody>
      </table>
    `;
    const parsed = parseOfficialPricingHtml(html, '2026-12-25');
    expect(parsed['gemini-3.1-pro-preview']?.over200k?.global).toEqual({ input: 4, output: 18, cachedInput: 0.4 });
    // Flat <=200K / >200K rates omit redundant over200k band.
    expect(parsed['gemini-3.8-flash']?.over200k).toBeUndefined();
    // Separate Audio Input row still marks multimodalInput without overwriting text input rate.
    expect(parsed['gemini-2.5-flash']?.multimodalInput).toBe(true);
    expect(parsed['gemini-2.5-flash']?.global).toEqual({ input: 0.3, output: 2.5, cachedInput: 0.03 });

    setLivePricingCatalog(parsed, '2026-12-25', NOW, NOW);
    const defs = providerPrices('gemini-3.1-pro-preview', 'global', NOW);
    expect(validatePrices(defs)).toHaveLength(1);
    expect(defs[0].inputBands).toEqual([{
      from: 200_001,
      rules: [
        { meter: 'uncachedInput', perMillion: 4 },
        { meter: 'cachedInput', perMillion: 0.4 },
        { meter: 'output', perMillion: 18 },
      ],
    }]);

    // Concurrent refresh() callers joining inFlight must both degrade gracefully when fetch fails.
    const dir = mkdtempSync(join(tmpdir(), 'geap-price-concurrent-')); dirs.push(dir);
    let rejectFetch!: (err: Error) => void;
    const failing = new Promise<Response>((_res, rej) => { rejectFetch = rej; });
    const catalog = new LivePricingCatalog(new StateStore(dir), () => failing, () => NOW);
    const p1 = catalog.refresh();
    const p2 = catalog.refresh();
    rejectFetch(new Error('network down'));
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toMatchObject({ live: false, error: 'network down' });
    expect(r2).toMatchObject({ live: false, error: 'network down' });
  });
});
