import { describe, expect, it } from 'vitest';
import type { LLMProviderEntry } from 'cortico/core/types.ts';
import { priceUsage } from 'cortico/core/generation.ts';
import { quotePrices } from 'cortico/providers/pricebook.ts';
import { message } from 'cortico/protocol/open-responses/context.ts';
import { responseRequest } from 'cortico/protocol/open-responses/context-helpers.ts';
import { parseGeminiResponse } from '../src/gemini-codec.ts';
import { clearLivePricingCatalog, setLivePricingCatalog } from '../src/pricing.ts';
import GEMINI_ENTERPRISE from '../src/index.ts';

const spec = { model: 'gemini-4-hydrogen', thinking: true };
const entry: LLMProviderEntry = {
  kind: 'gemini-enterprise',
  baseUrl: 'https://aiplatform.googleapis.com',
  spec,
  options: { location: 'global', project: 'fixture-project' },
};
const at = { startedAt: '2026-11-17T12:00:00Z', requestedServiceTier: null };
const usage = { promptTokenCount: 20, candidatesTokenCount: 4, thoughtsTokenCount: 2, totalTokenCount: 26 };

/** Exercises the real Gemini decoder, host token meters, module prices and host cost calculation. */
function priced(metadata: Record<string, unknown> | undefined, current = entry) {
  const request = responseRequest(spec, [message('user', 'Fixture')]);
  const result = parseGeminiResponse({
    candidates: [{ content: { role: 'model', parts: [{ text: 'OK' }] }, finishReason: 'STOP' }],
    ...(metadata ? { usageMetadata: metadata } : {}),
  }, request);
  const quotes = quotePrices(current, request, at, GEMINI_ENTERPRISE.prices(current, request, at));
  return { meters: result.meters, charges: priceUsage(result.meters, quotes) };
}

describe('Gemini usage to host pricing', () => {
  it('prices uncached input when the zero-valued cache field is omitted', () => {
    const result = priced(usage);
    expect(result.meters).toMatchObject({ input: 20, output: 6, reasoning: 2, cachedInput: 0, uncachedInput: 20 });
    expect(result.charges[0]).toMatchObject({ missing: [], quote: { basis: 'marginal' } });
    expect(result.charges[0].amount).toBeCloseTo((20 * 1.5 + 6 * 7.5) / 1e6, 12);
  });

  it('prices explicit cached input once and includes reasoning in the output rate', () => {
    const result = priced({ ...usage, cachedContentTokenCount: 5 });
    expect(result.meters).toMatchObject({ input: 20, output: 6, reasoning: 2, cachedInput: 5, uncachedInput: 15 });
    expect(result.charges[0].missing).toEqual([]);
    expect(result.charges[0].amount).toBeCloseTo((15 * 1.5 + 5 * 0.075 + 6 * 7.5) / 1e6, 12);
  });

  it('accepts the ProtoJSON null cache value as unset without hiding malformed values', () => {
    expect(priced({ ...usage, cachedContentTokenCount: null }).meters.cachedInput).toBe(0);
    for (const invalid of ['invalid', Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = priced({ ...usage, cachedContentTokenCount: invalid });
      expect(result.meters.cachedInput).toBeNull();
      expect(result.charges[0].amount).toBeNull();
      expect(result.charges[0].missing).toEqual(['uncachedInput', 'cachedInput']);
    }
  });

  it('keeps a wholly absent usage record unknown', () => {
    const result = priced(undefined);
    expect(result.meters).toMatchObject({ input: null, output: null, cachedInput: null, uncachedInput: null });
    expect(result.charges[0].amount).toBeNull();
  });

  it('lets the host three-rate custom marginal price replace the public estimate', () => {
    const result = priced(usage, {
      ...entry,
      pricing: [{
        models: ['*'],
        currency: 'USD',
        basis: 'marginal',
        source: 'webui',
        rules: [{ meter: 'uncachedInput', perMillion: 2 }, { meter: 'cachedInput', perMillion: 0.1 }, { meter: 'output', perMillion: 3 }],
      }],
    });
    expect(result.charges).toHaveLength(1);
    expect(result.charges[0]).toMatchObject({ missing: [], quote: { basis: 'marginal', source: 'webui' } });
    expect(result.charges[0].amount).toBeCloseTo((20 * 2 + 6 * 3) / 1e6, 12);
  });

  it('prices Priority PayGo at 1.8x when served as ON_DEMAND_PRIORITY and drops to 1.0x when downgraded to ON_DEMAND', () => {
    const priorityEntry: LLMProviderEntry = { ...entry, serviceTier: 'priority' };
    const request = responseRequest(spec, [message('user', 'Fixture')]);
    const priorityAt = { startedAt: at.startedAt, requestedServiceTier: 'priority' };
    const quotes = quotePrices(priorityEntry, request, priorityAt, GEMINI_ENTERPRISE.prices(priorityEntry, request, priorityAt));

    const servedPriority = parseGeminiResponse({
      candidates: [{ content: { role: 'model', parts: [{ text: 'OK' }] }, finishReason: 'STOP' }],
      usageMetadata: { ...usage, cachedContentTokenCount: 5, trafficType: 'ON_DEMAND_PRIORITY' },
    }, request);
    expect(servedPriority.serviceTier).toBe('priority');
    const priorityCharges = priceUsage(servedPriority.meters, quotes, servedPriority.serviceTier);
    expect(priorityCharges[0].missing).toEqual([]);
    expect(priorityCharges[0].amount).toBeCloseTo((15 * 2.7 + 5 * 0.135 + 6 * 13.5) / 1e6, 12);

    const downgraded = parseGeminiResponse({
      candidates: [{ content: { role: 'model', parts: [{ text: 'OK' }] }, finishReason: 'STOP' }],
      usageMetadata: { ...usage, cachedContentTokenCount: 5, trafficType: 'ON_DEMAND' },
    }, request);
    expect(downgraded.serviceTier).toBe('standard');
    const standardCharges = priceUsage(downgraded.meters, quotes, downgraded.serviceTier);
    expect(standardCharges[0].missing).toEqual([]);
    expect(standardCharges[0].amount).toBeCloseTo((15 * 1.5 + 5 * 0.075 + 6 * 7.5) / 1e6, 12);
  });

  it('bills thoughts-only responses when candidatesTokenCount is omitted as proto3 zero and includes toolUsePromptTokenCount in input', () => {
    const thoughtsOnly = priced({ promptTokenCount: 20, thoughtsTokenCount: 50, totalTokenCount: 70 });
    expect(thoughtsOnly.meters).toMatchObject({ input: 20, output: 50, reasoning: 50, cachedInput: 0, uncachedInput: 20 });
    expect(thoughtsOnly.charges[0].missing).toEqual([]);
    expect(thoughtsOnly.charges[0].amount).toBeCloseTo((20 * 1.5 + 50 * 7.5) / 1e6, 12);

    const withToolUse = priced({ promptTokenCount: 20, toolUsePromptTokenCount: 10, candidatesTokenCount: 4, totalTokenCount: 34 });
    expect(withToolUse.meters).toMatchObject({ input: 30, output: 4, uncachedInput: 30, cachedInput: 0 });
    expect(withToolUse.charges[0].amount).toBeCloseTo((30 * 1.5 + 4 * 7.5) / 1e6, 12);
  });

  it('applies > 200K inputBands above 200,000 input tokens for both Standard and Priority tiers', () => {
    setLivePricingCatalog({
      'gemini-3.1-pro-preview': {
        checkedAt: '2026-12-25',
        multimodalInput: true,
        global: { input: 2, output: 12, cachedInput: 0.2 },
        priorityGlobal: { input: 3.6, output: 21.6, cachedInput: 0.36 },
        over200k: {
          global: { input: 4, output: 18, cachedInput: 0.4 },
          priorityGlobal: { input: 7.2, output: 32.4, cachedInput: 0.72 },
        },
      },
    }, '2026-12-25', Date.now());
    try {
      const proSpec = { model: 'gemini-3.1-pro-preview', thinking: true };
      const proEntry: LLMProviderEntry = { ...entry, spec: proSpec, serviceTier: 'priority' };
      const req = responseRequest(proSpec, [message('user', 'Long prompt')]);
      const quoteAt = { startedAt: '2026-12-25T12:00:00Z', requestedServiceTier: 'priority' };
      const quotes = quotePrices(proEntry, req, quoteAt, GEMINI_ENTERPRISE.prices(proEntry, req, quoteAt));

      // Exactly 200,000 input tokens stays in <= 200K band.
      const at200k = parseGeminiResponse({
        candidates: [{ content: { role: 'model', parts: [{ text: 'OK' }] }, finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 200_000, candidatesTokenCount: 1000, totalTokenCount: 201_000, trafficType: 'ON_DEMAND' },
      }, req);
      expect(priceUsage(at200k.meters, quotes, 'standard')[0].amount)
        .toBeCloseTo((200_000 * 2 + 1000 * 12) / 1e6, 10);

      // 200,001 input tokens switches to > 200K band for Standard and Priority alike.
      const over200k = parseGeminiResponse({
        candidates: [{ content: { role: 'model', parts: [{ text: 'OK' }] }, finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 200_001, cachedContentTokenCount: 50_000, candidatesTokenCount: 1000, totalTokenCount: 201_001, trafficType: 'ON_DEMAND_PRIORITY' },
      }, req);
      expect(priceUsage(over200k.meters, quotes, 'priority')[0].amount)
        .toBeCloseTo((150_001 * 7.2 + 50_000 * 0.72 + 1000 * 32.4) / 1e6, 10);
      expect(priceUsage(over200k.meters, quotes, 'standard')[0].amount)
        .toBeCloseTo((150_001 * 4 + 50_000 * 0.4 + 1000 * 18) / 1e6, 10);
    } finally {
      clearLivePricingCatalog();
    }
  });
});
