import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nullLogger } from 'cortico/core/util.ts';
import { message, functionCall, functionResult, responseRecords, type ContextRecord } from 'cortico/protocol/open-responses/context.ts';
import { responseRequest } from 'cortico/protocol/open-responses/context-helpers.ts';
import { ProviderRegistry } from 'cortico/providers/registry.ts';
import { quotePrices } from 'cortico/providers/pricebook.ts';
import type { LLMProviderEntry } from 'cortico/core/types.ts';
import type { StreamEvent } from 'cortico/protocol/open-responses/index.ts';
import { GeminiEnterpriseProvider, REGION_404_COOLDOWN_MS, REGION_429_COOLDOWN_MS, REGION_STICKY_MS } from '../src/native.ts';
import { AuthSessionChangedError, computeJitteredBackoffMs, parseServerRetryDelayMs, MODEL_429_COOLDOWN_MS, PRIORITY_RESCUE_COOLDOWN_MS } from '../src/resilience.ts';
import { DECLARATIONS, declaredMime, inputProfile, supportedLocationsForModel } from '../src/catalog.ts';
import { prepareAttachments } from '../src/attachments.ts';
import { buildGeminiBody, GeminiAssembly, parseGeminiResponse } from '../src/gemini-codec.ts';
import { SignatureStore } from '../src/signatures.ts';
import { StateStore } from '../src/state.ts';
import { CredentialVault, TOKENS_FILE } from '../src/credential-vault.ts';
import GEMINI_ENTERPRISE from '../src/index.ts';

const MODEL = DECLARATIONS[0].id;
const spec = { model: MODEL, thinking: true, reasoningEffort: 'medium', maxTokens: 512 };
const dirs: string[] = [];
function fixture(blobs: Record<string, Buffer> = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'geap-native-')); dirs.push(dir);
  const entry: LLMProviderEntry = {
    kind: 'gemini-enterprise',
    baseUrl: 'https://aiplatform.googleapis.com',
    spec,
    options: { project: 'fixture-project', location: 'global' },
  };
  const host = { stateDir: dir, secret: () => '', readBlob: (ref: string) => blobs[ref] ?? null, keepThinking: () => true, log: nullLogger() };
  return { entry, host, dir };
}
const payload = (parts: unknown[], finishReason = 'STOP') => ({
  candidates: [{ content: { role: 'model', parts }, finishReason }],
  usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 4, thoughtsTokenCount: 2, cachedContentTokenCount: 5, totalTokenCount: 26 },
});
afterEach(() => { vi.unstubAllGlobals(); for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

describe('native Gemini transport', () => {
  it('keeps overlapping model checks separate and leaves normal generations free of diagnostic metadata', async () => {
    const { entry, host } = fixture();
    const client = new GeminiEnterpriseProvider(() => entry, host, { accessToken: async () => 'fixture' });
    const ask = (model: string, diagnostic = true) => client.respond(
      responseRequest({ model, thinking: false }, [message('user', 'OK')]), { diagnostic });
    const reply = (modelVersion: string, totalTokenCount: number) => new Response(JSON.stringify({
      ...payload([{ text: 'OK' }]), modelVersion, usageMetadata: { totalTokenCount },
    }));
    let release!: (response: Response) => void;
    const pending = new Promise<Response>(resolve => { release = resolve; });
    const send = vi.fn(async (url: string) => url.includes('/gemini-4-argon:')
      ? pending : reply('gemini-helium', 21));
    vi.stubGlobal('fetch', send);
    const first = ask('gemini-4-argon');
    const second = await ask('gemini-helium');
    release(reply('gemini-4-carbon', 41));
    expect((await first).diagnostic).toMatchObject({ modelVersion: 'gemini-4-carbon', usage: { total: 41 } });
    expect(second.diagnostic).toMatchObject({ modelVersion: 'gemini-helium', usage: { total: 21 } });
    expect(await ask('gemini-helium', false)).not.toHaveProperty('diagnostic');
    expect(send).toHaveBeenCalledTimes(3);
  });

  it.each([404, 429, 503])('makes only one diagnostic request on HTTP %i even with recovery enabled', async status => {
    const { entry, host } = fixture();
    entry.options = { ...entry.options, failoverOn429: true, fallbackModelOn429: true, escalatePriorityOn429: true };
    const send = vi.fn(async () => new Response('fixture failure', { status }));
    vi.stubGlobal('fetch', send);
    const client = new GeminiEnterpriseProvider(() => entry, host, { accessToken: async () => 'fixture' });
    await expect(client.respond(responseRequest(spec, [message('user', 'OK')]), { diagnostic: true }))
      .rejects.toMatchObject({ status });
    expect(send).toHaveBeenCalledOnce();
  });

  it('uses the official unnumbered Helium ID, preserving LOW separately from MINIMAL', async () => {
    const { entry, host } = fixture({ sheet: Buffer.from('fixture') });
    const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(payload([{ text: 'ok' }]))));
    vi.stubGlobal('fetch', send);
    const client = new GeminiEnterpriseProvider(() => entry, host, { accessToken: async () => 'fixture' }, { post429SpacingMs: 0 });
    const context = [message('user', 'Read', { blobs: [{ handle: 'sheet', mime: 'application/vnd.ms-excel', fallbackText: '' }] })];
    for (const [thinking, effort, expected] of [[true, 'minimal', 'MINIMAL'], [false, undefined, 'LOW']] as const) {
      const helium = { model: 'gemini-helium', thinking, reasoningEffort: effort };
      entry.spec = helium;
      await client.respond({ ...responseRequest(helium, context), temperature: 0.5, top_p: 0.8 }, { context, nativeSpec: helium });
      const [url, init] = send.mock.calls.at(-1)!;
      expect(url).toContain('/models/gemini-helium:generateContent');
      const body = JSON.parse(String(init.body));
      expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: expected });
      expect(body.generationConfig).not.toHaveProperty('temperature');
      expect(body.generationConfig).not.toHaveProperty('topP');
      expect(body.contents[0].parts.at(-1).inlineData.mimeType).toBe('application/vnd.ms-excel');
    }
  });

  it('sends common inputs to a newly named chat model but never invents a thinking tier or overrides opt-outs', async () => {
    const blobs = { image: Buffer.from([255, 216, 255]), audio: Buffer.from('ID3'), video: Buffer.from('video'), pdf: Buffer.from('%PDF-1.4') };
    const { entry, host } = fixture(blobs);
    const fresh = { model: 'gemini-4-helium', thinking: true };
    entry.spec = fresh;
    const mimes = ['image/jpeg', 'audio/mpeg', 'video/mp4', 'application/pdf'];
    const context = [message('user', 'Check', { blobs: Object.keys(blobs).map((handle, i) => ({ handle, mime: mimes[i], fallbackText: '' })) })];
    const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(payload([{ text: 'ok' }]))));
    vi.stubGlobal('fetch', send);
    const client = new GeminiEnterpriseProvider(() => entry, host, { accessToken: async () => 'fixture' });
    const call = () => client.respond(responseRequest(fresh, context), { context, nativeSpec: fresh });
    await call();
    const body = JSON.parse(String(send.mock.calls[0][1].body));
    expect(body.contents[0].parts.filter((p: any) => p.inlineData).map((p: any) => p.inlineData.mimeType)).toEqual(mimes);
    expect(body.generationConfig).not.toHaveProperty('thinkingConfig');
    expect(GEMINI_ENTERPRISE.accepts(entry, fresh, 'application/msword')).toBe(false);
    expect(declaredMime(fresh.model, 'image/jpeg')).toBe(false);
    entry.multimodal = false;
    await expect(call()).rejects.toThrow(/image\/jpeg/);
    entry.multimodal = true;
    entry.options = { ...entry.options, inputAudio: false };
    await expect(call()).rejects.toThrow(/audio\/mpeg/);
    expect(send).toHaveBeenCalledOnce();
  });

  it('keeps dedicated endpoints and invalid IDs out of general compatibility mode', () => {
    for (const model of ['gemini-4-helium-preview', 'gemini-5-pro', 'gemini-3.5-flash-001']) {
      expect(inputProfile(model).mode).toBe('compatible');
    }
    for (const model of ['', 'gemini-unknown', 'gemini-4-hydrogen-unverified', 'gemini-4-image', 'gemini-4-live',
      'gemini-4-tts', 'gemini-4-embedding', 'gemini-4-robotics', 'gemini-4-audio', 'gemini-5-video', 'gemini-5-pro?test']) {
      expect(inputProfile(model).input, model).toHaveLength(0);
    }
  });

  it('sends Neon attachments as original bytes with its native XHIGH and single-segment settings', async () => {
    const blobs = {
      image: Buffer.from([0xff, 0xd8, 0xff]), audio: Buffer.from('ID3fixture'), video: Buffer.from('fixture-mp4'),
      pdf: Buffer.from('%PDF-1.7'), office: Buffer.from('fixture-docx'),
    };
    const mimes = {
      image: 'image/jpeg', audio: 'audio/mpeg', video: 'video/mp4', pdf: 'application/pdf',
      office: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
    const { entry, host } = fixture(blobs);
    const neon = { model: 'gemini-4-neon', thinking: true, reasoningEffort: 'xhigh', maxTokens: 65536 };
    const context = [message('user', 'Describe the attachments', { blobs: Object.entries(mimes).map(([handle, mime]) => ({ handle, mime, fallbackText: '' })) })];
    const request = { ...responseRequest(neon, context), temperature: 0.2, top_p: 0.5 };
    const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(payload([{ text: 'ok' }]))));
    vi.stubGlobal('fetch', send);
    const client = new GeminiEnterpriseProvider(() => ({ ...entry, spec: neon, multimodal: true }), host, { accessToken: async () => 'fixture' });
    await client.respond(request, { context, nativeSpec: neon });
    expect(send).toHaveBeenCalledOnce();
    const [url, init] = send.mock.calls[0];
    expect(url).toContain('/models/gemini-4-neon:generateContent');
    const body = JSON.parse(String(init.body));
    expect(body.generationConfig).toEqual({ maxOutputTokens: 65536, thinkingConfig: { thinkingLevel: 'XHIGH' } });
    expect(body.contents[0].parts.filter((part: { inlineData?: unknown }) => part.inlineData)).toEqual(
      Object.entries(mimes).map(([handle, mimeType]) => ({ inlineData: { mimeType, data: blobs[handle as keyof typeof blobs].toString('base64') } })),
    );
  });

  it('sends source audio/video/PDF bytes to the official project endpoint and records native usage', async () => {
    const audio = Buffer.from('ID3fixture'); const video = Buffer.from('fixture-mp4'); const pdf = Buffer.from('%PDF-1.7\nfixture');
    const { entry, host } = fixture({ a: audio, v: video, p: pdf });
    const context = [message('user', 'Describe these attachments', {
      blobs: [
        { handle: 'a', mime: 'audio/mpeg', name: 'a.mp3', fallbackText: '[audio]' },
        { handle: 'v', mime: 'video/mp4', name: 'v.mp4', fallbackText: '[video]' },
        { handle: 'p', mime: 'application/pdf', name: 'p.pdf', fallbackText: '[pdf]' },
      ],
    })];
    const original = structuredClone(context); let sent: any; let endpoint = ''; let headers: any;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => { endpoint = url; sent = JSON.parse(init.body as string); headers = init.headers; return new Response(JSON.stringify(payload([{ text: 'Files understood.' }]))); });
    const client = new GeminiEnterpriseProvider(() => entry, host, { accessToken: async () => 'fixture-token' });
    const result = await client.respond(responseRequest(spec, context), { nativeSpec: spec, context });
    expect(endpoint).toBe(`https://aiplatform.googleapis.com/v1/projects/fixture-project/locations/global/publishers/google/models/${MODEL}:generateContent`);
    expect(headers.Authorization).toBe('Bearer fixture-token');
    const media = sent.contents.flatMap((content: any) => content.parts).filter((part: any) => part.inlineData).map((part: any) => part.inlineData);
    expect(media.map((part: any) => part.mimeType)).toEqual(['audio/mpeg', 'video/mp4', 'application/pdf']);
    expect(media.map((part: any) => Buffer.from(part.data, 'base64'))).toEqual([audio, video, pdf]);
    expect(sent).not.toHaveProperty('messages'); expect(sent).not.toHaveProperty('model'); expect(sent).not.toHaveProperty('stream');
    expect(result.response.output.some(item => item.type === 'message')).toBe(true);
    expect(result.attempts[0].meters).toMatchObject({ input: 20, output: 6, cachedInput: 5, reasoning: 2 });
    expect(context).toEqual(original);
  });

  it('streams tool calls, preserves signatures and groups parallel responses ahead of tool media', async () => {
    const { entry, host } = fixture(); const context = [message('user', 'Inspect using tools')];
    const chunks = [payload([{ thought: true, text: 'Check both.' }], ''), payload([
      { functionCall: { name: 'fixture_one', args: { value: 1 } }, thoughtSignature: 'signature-one' },
      { functionCall: { name: 'fixture_two', args: { value: 2 } }, thoughtSignature: 'signature-two' },
    ])];
    delete (chunks[0].candidates[0] as any).finishReason;
    let sent: any;
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      sent = JSON.parse(init.body as string);
      const stream = chunks.map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join('');
      return new Response(new ReadableStream({ start(controller) { const bytes = new TextEncoder().encode(stream); controller.enqueue(bytes.slice(0, 31)); controller.enqueue(bytes.slice(31)); controller.close(); } }), { headers: { 'Content-Type': 'text/event-stream' } });
    });
    const client = new GeminiEnterpriseProvider(() => entry, host, { accessToken: async () => 'fixture-token' }); const events: StreamEvent[] = [];
    const first = await client.respond(responseRequest(spec, context), { context, onEvent: event => events.push(event) });
    const calls = first.response.output.filter(item => item.type === 'function_call'); expect(calls).toHaveLength(2);
    expect(events.some(event => event.type === 'response.completed')).toBe(true); expect(sent).not.toHaveProperty('stream');
    const replay: ContextRecord[] = [...context, ...responseRecords(first.response, { instance: 'fixture', module: 'gemini-enterprise', model: MODEL, compatibilityDomain: 'fixture' })];
    for (const call of calls) if (call.type === 'function_call') replay.push(functionResult(call.call_id, 'result'));
    await client.respond(responseRequest(spec, replay), { context: replay, onEvent: () => {} });
    const replayCalls = sent.contents.flatMap((content: any) => content.parts).filter((part: any) => part.functionCall);
    expect(replayCalls.map((part: any) => part.thoughtSignature)).toEqual(['signature-one', 'signature-two']);
    expect(sent.contents.find((content: any) => content.parts.some((part: any) => part.functionResponse)).parts).toHaveLength(2);
  });

  it('does not retry rejected media with text-only content even through ProviderRegistry.bind()', async () => {
    const root = mkdtempSync(join(tmpdir(), 'geap-registry-')); dirs.push(root);
    const stateRoot = join(root, 'providers'); mkdirSync(stateRoot);
    const pdf = Buffer.from('%PDF-1.7\nfixture');
    const profile = '11111111-2222-3333-4444-555555555555';
    const entry: LLMProviderEntry = {
      kind: 'gemini-enterprise',
      baseUrl: 'https://aiplatform.googleapis.com',
      spec,
      multimodal: true,
      options: { project: 'fixture-project', location: 'global', oauthProfile: profile },
    };
    new StateStore(join(stateRoot, 'main')).write('config.json', entry);
    new CredentialVault(new StateStore(join(stateRoot, 'main', '.gemini-enterprise-oauth', profile))).save(TOKENS_FILE, {
      accessToken: 'fixture-token', refreshToken: 'fixture-refresh', expiresAtMs: Date.now() + 3600_000,
    });
    const registry = new ProviderRegistry(
      () => ({ main: entry }),
      { stateRoot, readBlob: ref => (ref === 'p' ? pdf : null), keepThinking: () => true, log: nullLogger() },
      [GEMINI_ENTERPRISE],
    );
    let attempts = 0;
    vi.stubGlobal('fetch', async () => {
      attempts++;
      return new Response(JSON.stringify({ error: { message: 'Unsupported media' } }), { status: 400 });
    });
    const bound = registry.bind('main');
    const context = [message('user', 'Inspect PDF', { blobs: [{ handle: 'p', mime: 'application/pdf', name: 'p.pdf', fallbackText: '[pdf]' }] })];
    await expect(bound.respond(responseRequest(spec, context), { context, nativeSpec: spec })).rejects.toThrow('400');
    expect(attempts).toBe(1);
    await registry.stopAll();
  });

  it('keeps concurrent endpoint URLs and request bodies independent', async () => {
    const { entry, host } = fixture(); let project = 'fixture-first'; const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { urls.push(url); return new Response(JSON.stringify(payload([{ text: 'ok' }]))); });
    const client = new GeminiEnterpriseProvider(() => ({ ...entry, options: { project, location: 'global' } }), host, { accessToken: async () => { await new Promise(resolve => setTimeout(resolve, 10)); return 'fixture'; } });
    const one = client.respond(responseRequest(spec, [message('user', 'one')])); project = 'fixture-second';
    await Promise.all([one, client.respond(responseRequest(spec, [message('user', 'two')]))]);
    expect(urls[0]).toContain('/projects/fixture-first/'); expect(urls[1]).toContain('/projects/fixture-second/');
  });
});

describe('resilient HTTP 429 backoff, cross-region failover, pacing, Priority PayGo, and fallback model', () => {
  it('parses server RetryInfo delays and applies bounded equal-jitter exponential backoff', () => {
    expect(parseServerRetryDelayMs(JSON.stringify({
      error: { details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '7.5s' }] },
    }))).toBe(7500);
    expect(parseServerRetryDelayMs(JSON.stringify({
      error: { message: 'Resource exhausted. Please retry in 12s.' },
    }))).toBe(12_000);
    expect(parseServerRetryDelayMs(JSON.stringify({
      error: { details: [{ retryDelay: '999s' }] },
    }))).toBe(60_000);
    expect(parseServerRetryDelayMs('')).toBeNull();

    // Equal jitter [0.5 * cap, cap]
    expect(computeJitteredBackoffMs(0, 1000, 10_000, null, () => 0)).toBe(500);
    expect(computeJitteredBackoffMs(0, 1000, 10_000, null, () => 1)).toBe(1000);
    expect(computeJitteredBackoffMs(2, 1000, 10_000, null, () => 0.5)).toBe(3000);
    expect(computeJitteredBackoffMs(1, 1000, 10_000, 6000, () => 0)).toBe(6000);
  });

  it('does not switch regions on HTTP 429 when failoverOn429 is disabled and backs off with jitter and server hints', async () => {
    const { entry, host } = fixture();
    const locations: string[] = [];
    const sleeps: number[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      locations.push(url);
      return new Response(JSON.stringify({
        error: {
          message: 'Resource exhausted',
          details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '2.5s' }],
        },
      }), { status: 429 });
    });
    const client = new GeminiEnterpriseProvider(
      () => entry,
      host,
      { accessToken: async () => 'fixture' },
      { sleep: async ms => { sleeps.push(ms); }, random: () => 0.5, max429Attempts: 4 },
    );
    await expect(client.respond(responseRequest(spec, [message('user', 'hi')]))).rejects.toThrow('429');
    expect(locations).toHaveLength(4);
    expect(locations.every(url => url.includes('/locations/global/'))).toBe(true);
    expect(sleeps).toEqual([2500, 2500, 4500]);
  });

  it('retries the active primary region once before switching regions to preserve prompt cache on transient 429', async () => {
    const { entry, host } = fixture();
    const failoverEntry: LLMProviderEntry = {
      ...entry,
      options: { project: 'fixture-project', location: 'global', failoverOn429: true },
    };
    const hitUrls: string[] = [];
    const sleeps: number[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      hitUrls.push(url);
      if (hitUrls.length === 1) {
        return new Response(JSON.stringify({ error: { message: 'Temporary contention' } }), { status: 429 });
      }
      return new Response(JSON.stringify(payload([{ text: 'Recovered on global with cache intact.' }])));
    });
    const client = new GeminiEnterpriseProvider(
      () => failoverEntry,
      host,
      { accessToken: async () => 'fixture' },
      { sleep: async ms => { sleeps.push(ms); }, random: () => 0.5 },
    );
    const res = await client.respond(responseRequest(spec, [message('user', 'hi')]));
    expect(res.response.output.some(item => item.type === 'message')).toBe(true);
    expect(hitUrls).toHaveLength(2);
    expect(hitUrls.every(url => url.includes('/locations/global/'))).toBe(true);
    expect(sleeps).toEqual([1125]);
  });

  it('fails over across regions on 429, skips 404 fallback regions, keeps sticky affinity for cache, and reprices regional charges', async () => {
    const { entry, host } = fixture();
    const failoverEntry: LLMProviderEntry = {
      ...entry,
      spec: { model: 'gemini-4-hydrogen', thinking: true, maxTokens: 512 },
      options: {
        project: 'fixture-project',
        location: 'global',
        failoverOn429: true,
        failoverLocations: ['us-central1', 'eu'],
      },
    };
    const hydrogenSpec = { model: 'gemini-4-hydrogen', thinking: true, maxTokens: 512 };
    let now = 1_000_000;
    const hitUrls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      hitUrls.push(url);
      if (url.includes('/locations/global/')) {
        return new Response(JSON.stringify({ error: { message: 'Resource exhausted' } }), { status: 429 });
      }
      if (url.includes('/locations/us-central1/')) {
        return new Response(JSON.stringify({ error: { message: 'Model not available in region' } }), { status: 404 });
      }
      return new Response(JSON.stringify(payload([{ text: 'Recovered on EU.' }])));
    });
    const client = new GeminiEnterpriseProvider(
      () => failoverEntry,
      host,
      { accessToken: async () => 'fixture' },
      { cooldownMs: 60_000, stickyMs: REGION_STICKY_MS, now: () => now, sleep: async () => {}, random: () => 0.5 },
    );
    const req = responseRequest(hydrogenSpec, [message('user', 'hi')]);
    const quote = (at: { startedAt: string; requestedServiceTier: string | null }) =>
      quotePrices(failoverEntry, req, at, GEMINI_ENTERPRISE.prices(failoverEntry, req, at));

    const first = await client.respond(req, { nativeSpec: hydrogenSpec, quote });
    expect(first.response.output.some(item => item.type === 'message')).toBe(true);
    expect(hitUrls.some(url => url.includes('/locations/global/'))).toBe(true);
    expect(hitUrls.some(url => url.includes('/locations/us-central1/'))).toBe(true);
    expect(hitUrls.at(-1)).toContain('https://aiplatform.eu.rep.googleapis.com/v1/projects/fixture-project/locations/eu/');
    // Successful EU attempt should be priced at regional rates (1.65 / 0.0825 / 8.25) instead of global rates.
    const euAttempt = first.attempts.at(-1)!;
    expect(euAttempt.status).toBe(200);
    expect(euAttempt.charges[0]?.amount).toBeCloseTo((15 * 1.65 + 5 * 0.0825 + 6 * 8.25) / 1e6, 12);

    // Even after 60s cooldown expires, EU stays sticky for 3m to preserve warm implicit cache.
    hitUrls.length = 0;
    now += 70_000;
    await client.respond(req, { nativeSpec: hydrogenSpec });
    expect(hitUrls).toHaveLength(1);
    expect(hitUrls[0]).toContain('/locations/eu/');

    // After 3m sticky TTL expires, global is tried first again.
    hitUrls.length = 0;
    now += REGION_STICKY_MS;
    await client.respond(req, { nativeSpec: hydrogenSpec });
    expect(hitUrls[0]).toContain('/locations/global/');
  });

  it('continues multi-round exponential retries on viable regions even when trailing fallback regions return 404', async () => {
    const { entry, host } = fixture();
    const failoverEntry: LLMProviderEntry = {
      ...entry,
      options: {
        project: 'fixture-project',
        location: 'global',
        failoverOn429: true,
        failoverLocations: ['us', 'us-central1', 'asia-northeast1'],
      },
    };
    let globalHits = 0;
    const hitUrls: string[] = [];
    const sleeps: number[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      hitUrls.push(url);
      if (url.includes('/locations/us-central1/') || url.includes('/locations/asia-northeast1/')) {
        return new Response(JSON.stringify({ error: { message: 'Not deployed in region' } }), { status: 404 });
      }
      if (url.includes('/locations/global/')) {
        globalHits++;
        // Round 0 (initial + 1 grace retry) fails with 429; Round 1 recovers!
        if (globalHits <= 2) {
          return new Response(JSON.stringify({ error: { message: 'Resource exhausted' } }), { status: 429 });
        }
        return new Response(JSON.stringify(payload([{ text: 'Recovered in round 2 on global.' }])));
      }
      return new Response(JSON.stringify({ error: { message: 'Resource exhausted' } }), { status: 429 });
    });

    const client = new GeminiEnterpriseProvider(
      () => failoverEntry,
      host,
      { accessToken: async () => 'fixture' },
      { sleep: async ms => { sleeps.push(ms); }, random: () => 0.5 },
    );
    const result = await client.respond(responseRequest(spec, [message('user', 'hi')]));
    expect(result.response.output.some(item => item.type === 'message')).toBe(true);
    expect(globalHits).toBe(3);
    // 404 single regions were probed once in Round 0, dropped, and Round 1 retried global after backoff.
    expect(hitUrls.filter(url => url.includes('/locations/us-central1/'))).toHaveLength(1);
    expect(hitUrls.filter(url => url.includes('/locations/asia-northeast1/'))).toHaveLength(1);
    expect(sleeps.length).toBe(2);
    expect(sleeps[1]).toBeGreaterThan(sleeps[0]);
  });

  it('preserves the original 429 error when all remaining fallback regions return 404, and skips failover on diagnostic tests', async () => {
    const { entry, host } = fixture();
    const failoverEntry: LLMProviderEntry = {
      ...entry,
      options: { project: 'fixture-project', location: 'global', failoverOn429: true, failoverLocations: ['asia-east1'] },
    };
    const hitUrls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      hitUrls.push(url);
      if (url.includes('/locations/global/')) {
        return new Response(JSON.stringify({ error: { message: 'Resource exhausted' } }), { status: 429 });
      }
      return new Response(JSON.stringify({ error: { message: 'Not found' } }), { status: 404 });
    });
    const client = new GeminiEnterpriseProvider(
      () => failoverEntry,
      host,
      { accessToken: async () => 'fixture' },
      { sleep: async () => {}, maxRounds: 2, max429Attempts: 3 },
    );
    await expect(client.respond(responseRequest(spec, [message('user', 'hi')]))).rejects.toThrow('429');
    expect(hitUrls.some(url => url.includes('/locations/asia-east1/'))).toBe(true);

    // Diagnostic test-connection must only test the primary configured region once.
    hitUrls.length = 0;
    await expect(client.respond(responseRequest(spec, [message('user', 'hi')]), { diagnostic: true })).rejects.toThrow('429');
    expect(hitUrls).toHaveLength(1);
    expect(hitUrls[0]).toContain('/locations/global/');
  });

  it('preserves OAuth 401 refresh across failover, waits when all regions are in cooldown, and keeps 404 regions excluded longer', async () => {
    const { entry, host } = fixture();
    const failoverEntry: LLMProviderEntry = {
      ...entry,
      options: {
        project: 'fixture-project',
        location: 'global',
        failoverOn429: true,
        failoverLocations: ['us-central1', 'eu', 'europe-west4'],
      },
    };
    let now = 1_700_000_000_000;
    let phase: 'all-fail' | 'eu-recovers' | 'after-404-ttl' = 'all-fail';
    let globalAuthSent = false;
    let refreshCalls = 0;
    const hitUrls: string[] = [];
    const sleeps: number[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      hitUrls.push(url);
      if (phase === 'all-fail') {
        if (url.includes('/locations/global/') && !globalAuthSent) {
          globalAuthSent = true;
          return new Response(JSON.stringify({ error: { message: 'Token expired' } }), { status: 401 });
        }
        if (url.includes('/locations/us-central1/') || url.includes('/locations/europe-west4/')) {
          return new Response(JSON.stringify({ error: { message: 'Model not deployed in region' } }), { status: 404 });
        }
        return new Response(JSON.stringify({ error: { message: 'Resource exhausted' } }), { status: 429 });
      }
      if (phase === 'eu-recovers') {
        if (url.includes('/locations/eu/')) {
          return new Response(JSON.stringify(payload([{ text: 'OK from EU' }])));
        }
        return new Response(JSON.stringify({ error: { message: 'Still 429' } }), { status: 429 });
      }
      if (url.includes('/locations/us-central1/')) {
        return new Response(JSON.stringify(payload([{ text: 'Now deployed in us-central1' }])));
      }
      return new Response(JSON.stringify({ error: { message: 'Throttled' } }), { status: 429 });
    });

    const client = new GeminiEnterpriseProvider(
      () => failoverEntry,
      host,
      {
        accessToken: async (forceRefresh?: boolean) => {
          if (forceRefresh) refreshCalls++;
          return forceRefresh ? 'refreshed-token' : 'stale-token';
        },
      },
      {
        cooldownMs: REGION_429_COOLDOWN_MS,
        unsupportedCooldownMs: REGION_404_COOLDOWN_MS,
        primaryGraceRetries: 0,
        maxRounds: 1,
        max429Attempts: 4,
        now: () => now,
        random: () => 0,
        sleep: async ms => { sleeps.push(ms); now += ms; },
      },
    );
    const req = responseRequest(spec, [message('user', 'hi')]);

    // 1. Cold pass: global 401->refresh->429, eu 429, us-central1 & europe-west4 404.
    await expect(client.respond(req)).rejects.toThrow('429');
    expect(refreshCalls).toBe(1);
    expect(hitUrls.some(url => url.includes('/locations/us-central1/'))).toBe(true);
    expect(hitUrls.some(url => url.includes('/locations/europe-west4/'))).toBe(true);

    // 2. While BOTH global and eu are in 429 cooldown: next request waits before probing (instead of hammering immediately) and skips 404 regions.
    hitUrls.length = 0;
    sleeps.length = 0;
    now += 5_000;
    phase = 'eu-recovers';
    await client.respond(req);
    expect(sleeps).toEqual([REGION_429_COOLDOWN_MS - 5000]);
    expect(hitUrls).toHaveLength(1);
    expect(hitUrls[0]).toContain('/locations/eu/');
    expect(hitUrls.some(url => url.includes('/locations/us-central1/'))).toBe(false);
    expect(hitUrls.some(url => url.includes('/locations/europe-west4/'))).toBe(false);

    // 3. Past 6h 404 cooldown: previously 404 fallback region re-enters rotation.
    hitUrls.length = 0;
    now += REGION_404_COOLDOWN_MS + REGION_STICKY_MS;
    phase = 'after-404-ttl';
    await client.respond(req);
    expect(hitUrls.some(url => url.includes('/locations/us-central1/'))).toBe(true);
  });

  it('serializes concurrent calls to the same project+model via pacer and allows immediate abort of queued waiters', async () => {
    const { entry, host } = fixture();
    let inFlight = 0;
    let peakConcurrent = 0;
    let fetchCount = 0;
    let releaseFirst!: () => void;
    vi.stubGlobal('fetch', async () => {
      fetchCount++;
      inFlight++;
      peakConcurrent = Math.max(peakConcurrent, inFlight);
      if (fetchCount === 1) {
        await new Promise<void>(resolve => { releaseFirst = resolve; });
      }
      inFlight--;
      return new Response(JSON.stringify(payload([{ text: 'ok' }])));
    });
    const client = new GeminiEnterpriseProvider(() => entry, host, { accessToken: async () => 'fixture' }, { sleep: async () => {} });
    const req = responseRequest(spec, [message('user', 'hi')]);

    const first = client.respond(req);
    // Wait a microtask so first acquires the gate and starts fetch.
    await new Promise(resolve => setTimeout(resolve, 10));
    const abortController = new AbortController();
    const abortedWaiter = client.respond(req, { signal: abortController.signal });
    const queued = client.respond(req);
    abortController.abort(new Error('cancelled while queued'));
    await expect(abortedWaiter).rejects.toThrow('cancelled while queued');

    releaseFirst();
    await Promise.all([first, queued]);
    expect(peakConcurrent).toBe(1);
  });

  it('sends Priority PayGo header on global/us/eu only and bills 1.8x or downgraded 1.0x based on trafficType', async () => {
    const { entry, host } = fixture();
    const priorityEntry: LLMProviderEntry = {
      ...entry,
      serviceTier: 'priority',
      spec: { model: 'gemini-4-hydrogen', thinking: true, maxTokens: 512 },
      options: { project: 'fixture-project', location: 'global' },
    };
    const hydrogenSpec = { model: 'gemini-4-hydrogen', thinking: true, maxTokens: 512 };
    const seenHeaders: Array<Record<string, string>> = [];
    let trafficType = 'ON_DEMAND_PRIORITY';
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      seenHeaders.push(init.headers as Record<string, string>);
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ text: 'ok' }] }, finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 4, thoughtsTokenCount: 2, cachedContentTokenCount: 5, totalTokenCount: 26, trafficType },
      }));
    });
    const client = new GeminiEnterpriseProvider(() => priorityEntry, host, { accessToken: async () => 'fixture' });
    const req = responseRequest(hydrogenSpec, [message('user', 'hi')]);
    const quote = (at: { startedAt: string; requestedServiceTier: string | null }) =>
      quotePrices(priorityEntry, req, at, GEMINI_ENTERPRISE.prices(priorityEntry, req, at));

    const priorityRes = await client.respond(req, { nativeSpec: hydrogenSpec, quote });
    expect(seenHeaders[0]['X-Vertex-AI-LLM-Shared-Request-Type']).toBe('priority');
    expect(priorityRes.attempts[0].serviceTier).toBe('priority');
    expect(priorityRes.attempts[0].charges[0]?.amount).toBeCloseTo((15 * 2.7 + 5 * 0.135 + 6 * 13.5) / 1e6, 12);

    // When Google downgrades Priority to ON_DEMAND, charge Standard 1.0x rate instead of overcharging 1.8x.
    trafficType = 'ON_DEMAND';
    const downgradedRes = await client.respond(req, { nativeSpec: hydrogenSpec, quote });
    expect(downgradedRes.attempts[0].serviceTier).toBe('standard');
    expect(downgradedRes.attempts[0].charges[0]?.amount).toBeCloseTo((15 * 1.5 + 5 * 0.075 + 6 * 7.5) / 1e6, 12);

    // Single-region endpoints must not send the Priority header.
    const regionalEntry: LLMProviderEntry = { ...priorityEntry, options: { project: 'fixture-project', location: 'us-central1' } };
    const regionalClient = new GeminiEnterpriseProvider(() => regionalEntry, host, { accessToken: async () => 'fixture' });
    await regionalClient.respond(req, { nativeSpec: hydrogenSpec });
    expect(seenHeaders[2]['X-Vertex-AI-LLM-Shared-Request-Type']).toBeUndefined();
  });

  it('uses a single priced Priority rescue without a backup, but hands off after two Standard 429s when backup is enabled', async () => {
    const { entry, host } = fixture();
    const hydrogenSpec = { model: 'gemini-4-hydrogen', thinking: true, maxTokens: 512 };
    const escalatedEntry: LLMProviderEntry = {
      ...entry,
      spec: hydrogenSpec,
      options: {
        project: 'fixture-project',
        location: 'global',
        escalatePriorityOn429: true,
        fallbackModelOn429: false,
        fallbackModel: 'gemini-3.8-flash',
      },
    };
    const calls: Array<{ url: string; priority?: string }> = [];
    let now = 10_000;
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const priority = (init.headers as Record<string, string>)['X-Vertex-AI-LLM-Shared-Request-Type'];
      calls.push({ url, priority });
      if (url.includes('/models/gemini-4-hydrogen:') && priority === 'priority') {
        return new Response(JSON.stringify({
          candidates: [{ content: { role: 'model', parts: [{ text: 'Rescued via Priority PayGo.' }] }, finishReason: 'STOP' }],
          usageMetadata: { promptTokenCount: 20, candidatesTokenCount: 4, thoughtsTokenCount: 2, cachedContentTokenCount: 5, totalTokenCount: 26, trafficType: 'ON_DEMAND_PRIORITY' },
        }));
      }
      if (url.includes('/models/gemini-4-hydrogen:')) {
        return new Response(JSON.stringify({ error: { message: 'Resource exhausted' } }), { status: 429 });
      }
      return new Response(JSON.stringify(payload([{ text: 'Backup model after two Standard 429s.' }])));
    });
    const client = new GeminiEnterpriseProvider(
      () => escalatedEntry,
      host,
      { accessToken: async () => 'fixture' },
      { sleep: async ms => { now += ms; }, now: () => now },
    );
    const req = responseRequest(hydrogenSpec, [message('user', 'hi')]);
    const quote = (at: { startedAt: string; requestedServiceTier: string | null }) =>
      quotePrices(escalatedEntry, req, at, GEMINI_ENTERPRISE.prices(escalatedEntry, req, at));

    // Case 1: Standard fails twice -> Priority PayGo rescues on the same model and bills 1.8x without falling back to 3.8 Flash.
    const rescued = await client.respond(req, { nativeSpec: hydrogenSpec, quote });
    expect(rescued.origin.model).toBe('gemini-4-hydrogen');
    expect(calls).toHaveLength(3);
    expect(calls[0].priority).toBeUndefined();
    expect(calls[1].priority).toBeUndefined();
    expect(calls[2].priority).toBe('priority');
    expect(rescued.attempts.at(-1)?.serviceTier).toBe('priority');
    expect(rescued.attempts.at(-1)?.charges[0]?.amount).toBeCloseTo((15 * 2.7 + 5 * 0.135 + 6 * 13.5) / 1e6, 12);

    // Even with healthy Priority and multiple regions available, never add a third primary request.
    calls.length = 0;
    now += 10_000;
    escalatedEntry.options = { ...escalatedEntry.options, fallbackModelOn429: true, failoverOn429: true };
    const backedUp = await client.respond(req, { nativeSpec: hydrogenSpec, quote });
    expect(backedUp.origin.model).toBe('gemini-3.8-flash');
    expect(calls).toHaveLength(3);
    expect(calls.every(c => !c.priority && c.url.includes('/locations/global/'))).toBe(true);
    expect(backedUp.attempts.map(a => [a.ordinal, a.origin.model, a.status])).toEqual([
      [0, hydrogenSpec.model, 429], [1, hydrogenSpec.model, 429], [2, 'gemini-3.8-flash', 200],
    ]);
    expect(new Set(backedUp.attempts.map(a => a.generationId)).size).toBe(1);
    expect(calls.at(-1)?.url).toContain('/models/gemini-3.8-flash:');
    expect(calls.at(-1)?.priority).toBeUndefined();
  });

  it('bounds three Core submissions to three real upstream calls and probes once after each progressive cooldown', async () => {
    const { entry, host } = fixture();
    entry.options = { ...entry.options, escalatePriorityOn429: true };
    const resources = new Map<string, unknown>();
    function resource<T>(key: string, create: () => T): T {
      if (!resources.has(key)) resources.set(key, create());
      return resources.get(key) as T;
    }
    let now = 1_000_000;
    let healthy = false;
    const priority: boolean[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      priority.push(new Headers(init.headers).has('X-Vertex-AI-LLM-Shared-Request-Type'));
      return healthy ? new Response(JSON.stringify(payload([{ text: 'ok' }]))) : new Response('Busy', { status: 429 });
    });
    // Rebuild the client between submissions as a registry can do when an entry changes.
    const submit = (diagnostic = false) => new GeminiEnterpriseProvider(() => entry, { ...host, resource },
      { accessToken: async () => 'fixture' }, { now: () => now, sleep: async ms => { now += ms; }, random: () => 0.5 })
      .respond(responseRequest(spec, [message('user', 'retry')]), { sessionId: 'session', role: 'main', diagnostic });
    await expect(submit()).rejects.toMatchObject({ status: 429, attempts: [{ status: 429 }, { status: 429 }, { status: 429 }] });
    const failedAt = now;
    for (const wait of [2000, 10_000]) {
      now += wait;
      await expect(submit()).rejects.toMatchObject({ status: 429, attempts: [] });
    }
    expect(priority).toEqual([false, false, true]);
    healthy = true;
    expect((await submit(true)).attempts[0].purpose).toBe('diagnostic');
    await expect(submit()).rejects.toMatchObject({ status: 429, attempts: [] });
    healthy = false;
    for (const after of [1, 3, 7]) {
      now = failedAt + after * MODEL_429_COOLDOWN_MS;
      await expect(submit()).rejects.toMatchObject({ status: 429, attempts: [{ status: 429 }] });
      now += 15_000;
      await expect(submit()).rejects.toMatchObject({ status: 429, attempts: [] });
    }
    expect(priority).toHaveLength(7);
    now = failedAt + 11 * MODEL_429_COOLDOWN_MS;
    healthy = true;
    expect((await submit()).attempts).toHaveLength(1);
    now += 5000;
    healthy = false;
    await expect(submit()).rejects.toMatchObject({ status: 429, attempts: [{ status: 429 }, { status: 429 }, { status: 429 }] });
    expect(priority.slice(-3)).toEqual([false, false, true]);
  });

  it('bypasses a cooling primary for streaming chat, then restores it on the first successful recovery probe', async () => {
    const { entry, host } = fixture();
    const neon = { ...spec, model: 'gemini-4-neon' };
    entry.options = { ...entry.options, fallbackModelOn429: true, escalatePriorityOn429: true };
    let now = 1_000_000;
    let busy = true;
    const models: string[] = [];
    const sleeps: number[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      const model = url.split('/models/')[1].split(':')[0];
      models.push(model);
      if (busy && model === neon.model) return new Response('Busy', { status: 429 });
      return new Response(`data: ${JSON.stringify(payload([{ text: 'OK' }]))}\n\n`, { headers: { 'Content-Type': 'text/event-stream' } });
    });
    const client = new GeminiEnterpriseProvider(() => entry, host, { accessToken: async () => 'fixture' }, {
      now: () => now, sleep: async ms => { sleeps.push(ms); now += ms; }, random: () => 0.5,
    });
    const events: StreamEvent[] = [];
    const send = () => client.respond(responseRequest(neon, [message('user', 'hi')]), { nativeSpec: neon, onEvent: e => events.push(e) });
    expect((await send()).origin.model).toBe('gemini-3.8-flash');
    const failedAt = now;
    expect(sleeps).toEqual([1125]);
    busy = false;
    now += 2000;
    expect((await send()).attempts).toHaveLength(1);
    now = failedAt + MODEL_429_COOLDOWN_MS;
    expect((await send()).origin.model).toBe(neon.model);
    expect(models).toEqual([neon.model, neon.model, 'gemini-3.8-flash', 'gemini-3.8-flash', neon.model]);
    expect(events.filter(e => e.type === 'response.completed')).toHaveLength(3);
  });

  it('pauses automatic Priority for five minutes after a downgrade, while leaving manual Priority usable', async () => {
    const { entry, host } = fixture();
    entry.options = { ...entry.options, escalatePriorityOn429: true };
    let now = 10_000;
    const headers: boolean[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      const priority = new Headers(init.headers).has('X-Vertex-AI-LLM-Shared-Request-Type');
      headers.push(priority);
      if (!priority && headers.length % 3 !== 0) return new Response('Busy', { status: 429 });
      const body = payload([{ text: 'ok' }]);
      return new Response(JSON.stringify({ ...body, usageMetadata: { ...body.usageMetadata, trafficType: 'ON_DEMAND' } }));
    });
    const client = new GeminiEnterpriseProvider(() => entry, host, { accessToken: async () => 'fixture' },
      { now: () => now, sleep: async ms => { now += ms; } });
    const req = responseRequest(spec, [message('user', 'hi')]);
    await client.respond(req);
    now += 5000;
    await client.respond(req);
    expect(headers).toEqual([false, false, true, false, false, false]);
    await client.respond({ ...req, service_tier: 'priority' });
    expect(headers.at(-1)).toBe(true);
    now += PRIORITY_RESCUE_COOLDOWN_MS;
    headers.length = 0;
    await client.respond(req);
    expect(headers).toEqual([false, false, true]);
  });

  it('honors long RetryInfo without stalling chat, and stops when the backup is also throttled', async () => {
    const { entry, host } = fixture();
    entry.options = { ...entry.options, fallbackModelOn429: true, failoverOn429: true, escalatePriorityOn429: true };
    let now = 1_000_000;
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify({ error: { details: [{ retryDelay: '55s' }] } }), { status: 429 });
    });
    const sleep = vi.fn(async (ms: number) => { now += ms; });
    const client = new GeminiEnterpriseProvider(() => entry, host, { accessToken: async () => 'fixture' }, { now: () => now, sleep });
    const req = responseRequest({ ...spec, model: 'gemini-4-neon' }, [message('user', 'hi')]);
    await expect(client.respond(req)).rejects.toMatchObject({ status: 429, attempts: [{ status: 429 }, { status: 429 }] });
    now += 35_000;
    await expect(client.respond(req)).rejects.toMatchObject({ status: 429, attempts: [] });
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain('/models/gemini-4-neon:');
    expect(calls[1]).toContain('/models/gemini-3.8-flash:');
    expect(sleep).not.toHaveBeenCalled();
  });

  it('cancels during backoff without dispatching Priority or backup and keeps the real 429 attempt', async () => {
    const { entry, host } = fixture();
    entry.options = { ...entry.options, fallbackModelOn429: true, escalatePriorityOn429: true };
    const abort = new AbortController();
    const send = vi.fn(async () => new Response('Busy', { status: 429 }));
    vi.stubGlobal('fetch', send);
    const client = new GeminiEnterpriseProvider(() => entry, host, { accessToken: async () => 'fixture' }, {
      sleep: async (_ms, signal) => { abort.abort(); signal?.throwIfAborted(); },
    });
    const req = responseRequest({ ...spec, model: 'gemini-4-neon' }, [message('user', 'hi')]);
    await expect(client.respond(req, { signal: abort.signal })).rejects.toMatchObject({ status: 0, attempts: [{ status: 429 }] });
    expect(send).toHaveBeenCalledOnce();
  });

  it('hands off on a transient failure of the one short retry and remembers an unavailable backup across submissions', async () => {
    const { entry, host } = fixture();
    entry.options = { ...entry.options, fallbackModelOn429: true };
    const calls: string[] = [];
    const statuses = [429, 503, 404];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      return new Response('Unavailable', { status: statuses.shift() ?? 500 });
    });
    let now = 10_000;
    const client = new GeminiEnterpriseProvider(() => entry, host, { accessToken: async () => 'fixture' },
      { now: () => now, sleep: async ms => { now += ms; } });
    const req = responseRequest({ ...spec, model: 'gemini-4-neon' }, [message('user', 'hi')]);
    await expect(client.respond(req)).rejects.toMatchObject({
      status: 503, attempts: [{ status: 429 }, { status: 503 }, { status: 404 }],
    });
    expect(calls[2]).toContain('/models/gemini-3.8-flash:');
    now += 2000;
    await expect(client.respond(req)).rejects.toMatchObject({ status: 429, attempts: [] });
    expect(calls).toHaveLength(3);
  });

  it('spaces bursts adaptively, shortens spacing on recovery and resets after idle time', async () => {
    const { entry, host } = fixture();
    let now = 10_000;
    const starts: number[] = [];
    vi.stubGlobal('fetch', async () => {
      starts.push(now);
      if (starts.length === 1) return new Response('Busy', { status: 429 });
      return new Response(JSON.stringify(payload([{ text: 'ok' }])));
    });
    const client = new GeminiEnterpriseProvider(() => entry, host, { accessToken: async () => 'fixture' },
      { now: () => now, sleep: async ms => { now += ms; }, random: () => 0.5 });
    const req = responseRequest(spec, [message('user', 'hi')]);
    await client.respond(req);
    await client.respond(req);
    await client.respond(req);
    const slowed = starts[2] - starts[1];
    const recovered = starts[3] - starts[2];
    expect(slowed).toBeGreaterThan(recovered);
    expect(recovered).toBeGreaterThan(0);
    now += 1800_000;
    const idleEnd = now;
    await client.respond(req);
    expect(starts[4]).toBe(idleEnd);
  });

  it('falls back to backup model after primary 429 exhaustion, clamps xhigh to high, updates origin/pricing, and refuses to drop incompatible attachments', async () => {
    const officeBytes = Buffer.from('fixture-docx');
    const { entry, host } = fixture({ doc: officeBytes });
    const neonSpec = { model: 'gemini-4-neon', thinking: true, reasoningEffort: 'xhigh', maxTokens: 512 };
    const fallbackEntry: LLMProviderEntry = {
      ...entry,
      spec: neonSpec,
      options: {
        project: 'fixture-project',
        location: 'global',
        fallbackModelOn429: true,
        fallbackModel: 'gemini-3.8-flash',
      },
    };
    const sentBodies: Array<{ url: string; body: any }> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const parsed = JSON.parse(String(init.body));
      sentBodies.push({ url, body: parsed });
      if (url.includes('/models/gemini-4-neon:')) {
        return new Response(JSON.stringify({ error: { message: 'Resource exhausted' } }), { status: 429 });
      }
      return new Response(JSON.stringify(payload([{ text: 'Served by 3.8 Flash fallback.' }])));
    });

    const client = new GeminiEnterpriseProvider(
      () => fallbackEntry,
      host,
      { accessToken: async () => 'fixture' },
      { sleep: async () => {}, max429Attempts: 2 },
    );

    const textReq = responseRequest(neonSpec, [message('user', 'hello')]);
    const quote = (at: { startedAt: string; requestedServiceTier: string | null }) =>
      quotePrices(fallbackEntry, textReq, at, GEMINI_ENTERPRISE.prices(fallbackEntry, textReq, at));
    const recovered = await client.respond(textReq, { nativeSpec: neonSpec, quote });
    expect(recovered.origin.model).toBe('gemini-3.8-flash');
    expect(sentBodies.at(-1)?.url).toContain('/models/gemini-3.8-flash:');
    // Neon XHIGH was clamped to HIGH for 3.8 Flash.
    expect(sentBodies.at(-1)?.body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'HIGH' });
    // Priced at gemini-3.8-flash global rates (1.5 / 0.15 / 7.5), not Neon rates (3 / 0.15 / 15).
    expect(recovered.attempts.at(-1)?.charges[0]?.amount).toBeCloseTo((15 * 1.5 + 5 * 0.15 + 6 * 7.5) / 1e6, 12);

    // Request carrying an Office .docx attachment (supported by Neon, unsupported by 3.8 Flash) MUST NOT drop attachments.
    sentBodies.length = 0;
    const docContext = [message('user', 'Inspect docx', {
      blobs: [{ handle: 'doc', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', name: 'a.docx', fallbackText: '' }],
    })];
    await expect(
      client.respond(responseRequest(neonSpec, docContext), { context: docContext, nativeSpec: neonSpec }),
    ).rejects.toThrow('429');
    expect(sentBodies).toHaveLength(0);
    const fresh = new GeminiEnterpriseProvider(() => fallbackEntry, host, { accessToken: async () => 'fixture' }, { sleep: async () => {} });
    await expect(
      fresh.respond(responseRequest(neonSpec, docContext), { context: docContext, nativeSpec: neonSpec }),
    ).rejects.toMatchObject({ status: 429, attempts: [{ status: 429 }, { status: 429 }] });
    expect(sentBodies).toHaveLength(2);
    expect(sentBodies.every(item => item.url.includes('/models/gemini-4-neon:'))).toBe(true);
  });

  it('probes individual locations via probeLocation without mutating cooldown state and detects Gemini context overflow errors', async () => {
    const { entry, host } = fixture();
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.includes('/locations/global/')) {
        return new Response(JSON.stringify({ error: { message: 'Resource exhausted' } }), { status: 429 });
      }
      return new Response(JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ text: 'OK' }] }, finishReason: 'STOP' }],
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2, totalTokenCount: 7, trafficType: 'ON_DEMAND' },
      }));
    });
    const client = new GeminiEnterpriseProvider(() => entry, host, { accessToken: async () => 'fixture' });
    expect(await client.probeLocation({ model: 'gemini-4-neon', location: 'global' })).toMatchObject({
      ok: false, status: 429, location: 'global', model: 'gemini-4-neon',
    });
    expect(await client.probeLocation({ model: 'gemini-3.8-flash', location: 'eu' })).toMatchObject({
      ok: true, status: 200, location: 'eu', serviceTier: 'standard',
    });
    expect(GEMINI_ENTERPRISE.contextOverflow({ status: 400, body: 'The input token count (1200000) exceeds the maximum number of tokens allowed' } as never)).toBe(true);
    expect(GEMINI_ENTERPRISE.contextOverflow({ status: 429, body: 'Resource exhausted' } as never)).toBe(false);
  });
});

describe('Google login session isolation', () => {
  it('blocks 429 retries, region failover and backup when the login session changes during backoff', async () => {
    const { entry, host } = fixture();
    const hydrogen = { model: 'gemini-4-hydrogen', thinking: true, maxTokens: 512 };
    entry.spec = hydrogen;
    entry.options = {
      ...entry.options,
      failoverOn429: true,
      failoverLocations: ['us-central1', 'eu'],
      fallbackModelOn429: true,
      fallbackModel: 'gemini-3.8-flash',
      escalatePriorityOn429: true,
    };
    let session = 'account-a';
    const urls: string[] = [];
    const send = vi.fn(async (url: string, _init: RequestInit) => {
      urls.push(url);
      return new Response(JSON.stringify({ error: { message: 'Resource exhausted' } }), { status: 429 });
    });
    vi.stubGlobal('fetch', send);
    const sleeps: number[] = [];
    const client = new GeminiEnterpriseProvider(() => entry, host, {
      status: () => ({ signedIn: true, session }),
      accessToken: async () => 'fixture-token',
    }, {
      random: () => 0.5,
      sleep: async ms => { sleeps.push(ms); session = 'account-b'; },
    });
    await expect(client.respond(responseRequest(hydrogen, [message('user', 'hi')])))
      .rejects.toBeInstanceOf(AuthSessionChangedError);
    expect(sleeps).toEqual([1125]);
    expect(send).toHaveBeenCalledOnce();
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('/models/gemini-4-hydrogen:');
  });

  it('continues the same request after a same-session OAuth refresh rotates the token', async () => {
    const { entry, host } = fixture();
    let token = 'stale-token';
    let refreshes = 0;
    let accessTokenCalls = 0;
    const auth = {
      status: () => ({ signedIn: true, session: 'account-a' }),
      accessToken: async (force?: boolean) => {
        accessTokenCalls++;
        if (force) { refreshes++; token = 'fresh-token'; }
        return token;
      },
    };
    const sentAuth: Array<string | null> = [];
    const send = vi.fn(async (_url: string, init: RequestInit) => {
      sentAuth.push(new Headers(init.headers).get('authorization'));
      if (sentAuth.length === 1) {
        return new Response(JSON.stringify({ error: { message: 'Token expired' } }), { status: 401 });
      }
      return new Response(JSON.stringify(payload([{ text: 'ok' }])));
    });
    vi.stubGlobal('fetch', send);
    const client = new GeminiEnterpriseProvider(() => entry, host, auth);
    const result = await client.respond(responseRequest(spec, [message('user', 'hi')]));
    expect(result.response.output.some(item => item.type === 'message')).toBe(true);
    expect(refreshes).toBe(1);
    expect(accessTokenCalls).toBe(3);
    expect(sentAuth).toEqual(['Bearer stale-token', 'Bearer fresh-token']);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it.each([401, 403])('does not refresh or resend after HTTP %i when the login session changed', async status => {
    const { entry, host } = fixture();
    let session = 'account-a';
    let refreshes = 0;
    const auth = {
      status: () => ({ signedIn: true, session }),
      accessToken: async (force?: boolean) => {
        if (force) refreshes++;
        return 'fixture-token';
      },
    };
    const send = vi.fn(async (_url: string, _init: RequestInit) => {
      session = 'account-b';
      return new Response(JSON.stringify({ error: { message: 'Token expired' } }), { status });
    });
    vi.stubGlobal('fetch', send);
    const client = new GeminiEnterpriseProvider(() => entry, host, auth);
    await expect(client.respond(responseRequest(spec, [message('user', 'hi')])))
      .rejects.toBeInstanceOf(AuthSessionChangedError);
    expect(refreshes).toBe(0);
    expect(send).toHaveBeenCalledOnce();
  });

  it('does not resend after a 401 when the login session changes during token refresh', async () => {
    const { entry, host } = fixture();
    let session = 'account-a';
    let refreshes = 0;
    const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ error: { message: 'Token expired' } }), { status: 401 }));
    vi.stubGlobal('fetch', send);
    const client = new GeminiEnterpriseProvider(() => entry, host, {
      status: () => ({ signedIn: true, session }),
      accessToken: async (force?: boolean) => {
        if (force) {
          refreshes++;
          session = 'account-b';
        }
        return 'fixture-token';
      },
    });
    await expect(client.respond(responseRequest(spec, [message('user', 'hi')])))
      .rejects.toBeInstanceOf(AuthSessionChangedError);
    expect(refreshes).toBe(1);
    expect(send).toHaveBeenCalledOnce();
  });

  it('blocks a transient retry after a 503 when the login session changes during backoff', async () => {
    const { entry, host } = fixture();
    let session = 'account-a';
    const send = vi.fn(async (_url: string, _init: RequestInit) => new Response('Unavailable', { status: 503 }));
    vi.stubGlobal('fetch', send);
    const sleeps: number[] = [];
    const client = new GeminiEnterpriseProvider(() => entry, host, {
      status: () => ({ signedIn: true, session }),
      accessToken: async () => 'fixture-token',
    }, { sleep: async ms => { sleeps.push(ms); session = 'account-b'; } });
    await expect(client.respond(responseRequest(spec, [message('user', 'hi')])))
      .rejects.toBeInstanceOf(AuthSessionChangedError);
    expect(sleeps).toEqual([1000]);
    expect(send).toHaveBeenCalledOnce();
  });

  it('does not fail over to another region after a 429 if the login session changed', async () => {
    const { entry, host } = fixture();
    entry.options = { ...entry.options, failoverOn429: true, failoverLocations: ['us-central1'] };
    let session = 'account-a';
    const urls: string[] = [];
    const send = vi.fn(async (url: string, _init: RequestInit) => {
      urls.push(url);
      session = 'account-b';
      return new Response(JSON.stringify({ error: { message: 'Resource exhausted' } }), { status: 429 });
    });
    vi.stubGlobal('fetch', send);
    const client = new GeminiEnterpriseProvider(() => entry, host, {
      status: () => ({ signedIn: true, session }),
      accessToken: async () => 'fixture-token',
    }, { sleep: async () => {}, random: () => 0.5 });
    await expect(client.respond(responseRequest(spec, [message('user', 'hi')])))
      .rejects.toBeInstanceOf(AuthSessionChangedError);
    expect(send).toHaveBeenCalledOnce();
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('/locations/global/');
  });

  it('does not send the Priority rescue after the login session changes during backoff', async () => {
    const { entry, host } = fixture();
    const hydrogen = { model: 'gemini-4-hydrogen', thinking: true, maxTokens: 512 };
    entry.spec = hydrogen;
    entry.options = {
      ...entry.options,
      escalatePriorityOn429: true,
      fallbackModelOn429: false,
      fallbackModel: 'gemini-3.8-flash',
    };
    let session = 'account-a';
    let sleepCount = 0;
    let now = 10_000;
    const priorities: Array<string | null> = [];
    const send = vi.fn(async (_url: string, init: RequestInit) => {
      priorities.push(new Headers(init.headers).get('x-vertex-ai-llm-shared-request-type'));
      return new Response(JSON.stringify({ error: { message: 'Resource exhausted' } }), { status: 429 });
    });
    vi.stubGlobal('fetch', send);
    const client = new GeminiEnterpriseProvider(() => entry, host, {
      status: () => ({ signedIn: true, session }),
      accessToken: async () => 'fixture-token',
    }, {
      now: () => now,
      random: () => 0.5,
      sleep: async ms => {
        now += ms;
        sleepCount++;
        if (sleepCount === 2) session = 'account-b';
      },
    });
    await expect(client.respond(responseRequest(hydrogen, [message('user', 'hi')])))
      .rejects.toBeInstanceOf(AuthSessionChangedError);
    expect(priorities).toEqual([null, null]);
    expect(send).toHaveBeenCalledTimes(2);
    expect(sleepCount).toBe(2);
  });

  it('blocks diagnostic respond and probeLocation before sending when the login session changes', async () => {
    const { entry, host } = fixture();
    entry.options = { ...entry.options, failoverOn429: true, fallbackModelOn429: true, escalatePriorityOn429: true };
    const send = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(payload([{ text: 'OK' }]))));
    vi.stubGlobal('fetch', send);
    const changingAuth = () => {
      let calls = 0;
      return {
        status: () => ({ signedIn: true, session: ++calls === 1 ? 'account-a' : 'account-b' }),
        accessToken: async () => 'fixture-token',
      };
    };
    const diagnosticClient = new GeminiEnterpriseProvider(() => entry, host, changingAuth());
    await expect(diagnosticClient.respond(responseRequest(spec, [message('user', 'OK')]), { diagnostic: true }))
      .rejects.toBeInstanceOf(AuthSessionChangedError);
    expect(send).not.toHaveBeenCalled();

    const probeClient = new GeminiEnterpriseProvider(() => entry, host, changingAuth());
    const probe = await probeClient.probeLocation({ model: 'gemini-4-neon', location: 'global' });
    expect(probe).toMatchObject({ ok: false, status: null, model: 'gemini-4-neon', location: 'global' });
    expect(probe.error).toContain('登录会话');
    expect(send).not.toHaveBeenCalled();
  });

  it('captures the session before queueing and blocks a queued request after the session changes', async () => {
    const { entry, host } = fixture();
    let session = 'account-a';
    let releaseFirst!: () => void;
    const hold = new Promise<void>(resolve => { releaseFirst = resolve; });
    let firstStarted!: () => void;
    const started = new Promise<void>(resolve => { firstStarted = resolve; });
    let sent = 0;
    const send = vi.fn(async (_url: string, _init: RequestInit) => {
      if (++sent === 1) {
        firstStarted();
        await hold;
      }
      return new Response(JSON.stringify(payload([{ text: 'ok' }])));
    });
    vi.stubGlobal('fetch', send);
    const client = new GeminiEnterpriseProvider(() => entry, host, {
      status: () => ({ signedIn: true, session }),
      accessToken: async () => 'fixture-token',
    }, { sleep: async () => {} });
    const req = responseRequest(spec, [message('user', 'hi')]);
    const first = client.respond(req);
    await started;
    const queued = client.respond(req);
    const queuedRejection = expect(queued).rejects.toBeInstanceOf(AuthSessionChangedError);
    await Promise.resolve();
    session = 'account-b';
    releaseFirst();
    expect((await first).response.output.some(item => item.type === 'message')).toBe(true);
    await queuedRejection;
    expect(send).toHaveBeenCalledOnce();
  });
});

describe('model declarations and history', () => {
  it('accepts exact MIME declarations and aliases, and refuses unknown model variants', () => {
    expect(declaredMime(MODEL, 'audio/mp3')).toBe(true); expect(declaredMime(MODEL, 'video/mp4')).toBe(true);
    expect(declaredMime(`${MODEL}-unverified`, 'video/mp4')).toBe(false);
    expect(declaredMime(MODEL, 'application/vnd.ms-excel')).toBe(false);
    expect(declaredMime(DECLARATIONS.find(row => row.id.endsWith('-carbon'))!.id, 'application/vnd.ms-excel')).toBe(true);
  });

  it('fails before HTTP when media is unsupported, unreadable, disabled or mislabeled', () => {
    const make = (mime: string) => [message('user', 'Inspect', { blobs: [{ handle: 'fixture', mime, name: 'fixture', fallbackText: '[attachment]' }] })];
    const context = make('application/pdf'); const request = responseRequest(spec, context);
    expect(() => prepareAttachments(request, { context }, { model: MODEL, read: () => Buffer.from('not-pdf') })).toThrow('格式不符');
    expect(() => prepareAttachments(request, { context }, { model: MODEL, read: () => null })).toThrow('无法读取');
    expect(() => prepareAttachments(request, { context }, { model: MODEL, files: false, read: () => Buffer.from('%PDF-fixture') })).toThrow('已关闭');
    expect(() => prepareAttachments(request, { context }, { model: 'unknown', read: () => Buffer.from('%PDF-fixture') })).toThrow('未声明');
  });

  it('sends attachments through the current tool loop and removes their original bytes on a new delivery', () => {
    const original = message('user', 'Inspect', { blobs: [{ handle: 'fixture', mime: 'application/pdf', name: 'fixture.pdf', fallbackText: '[pdf]' }] });
    const context = [original, message('assistant', 'Analysis'), functionCall('call-fixture', 'fixture_tool', '{}'), functionResult('call-fixture', 'result')];
    let reads = 0; const policy = { model: MODEL, read: () => { reads++; return Buffer.from('%PDF-fixture'); } };
    const request = responseRequest(spec, context); const prepared = prepareAttachments(request, { context }, policy);
    expect(buildGeminiBody(request, prepared)).toMatchObject({ contents: expect.any(Array) }); expect(reads).toBe(1);
    context.push(message('user', 'A new message')); reads = 0;
    prepareAttachments(responseRequest(spec, context), { context }, policy); expect(reads).toBe(0);
    expect(original.context.blobs).toHaveLength(1);
  });

  it('rejects blocked prompts and incomplete streams instead of reporting successful understanding', () => {
    const request = responseRequest(spec, [message('user', 'fixture')]);
    expect(() => parseGeminiResponse({ promptFeedback: { blockReason: 'SAFETY' } }, request)).toThrow('blocked');
    expect(() => parseGeminiResponse({ candidates: [{ content: { parts: [{ text: 'partial' }] } }] }, request)).toThrow('finishReason');
  });

  it('loads the module without signing in, writing credentials or contacting Google', async () => {
    const { entry, host } = fixture(); let requests = 0; vi.stubGlobal('fetch', async () => { requests++; throw new Error('Unexpected network'); });
    const instance = GEMINI_ENTERPRISE.create('fixture', entry, host);
    expect(instance.handlesRefusedAttachments).toBe(true);
    expect(GEMINI_ENTERPRISE.accepts(entry, spec, 'application/pdf')).toBe(true);
    expect(instance.control.status().signedIn).toBe(false); expect(requests).toBe(0); await instance.stop();
  });

  it('includes official single regions for 3.8 Flash and 4 Argon and accepts x-flac / x-m4a aliases', () => {
    expect(supportedLocationsForModel('gemini-3.8-flash')).toEqual([
      'global', 'us', 'eu', 'northamerica-northeast1', 'asia-northeast1',
    ]);
    expect(supportedLocationsForModel('gemini-4-argon')).toEqual([
      'global', 'us', 'eu', 'europe-west2', 'asia-southeast1',
    ]);
    expect(declaredMime(MODEL, 'audio/x-flac')).toBe(true);
    expect(declaredMime(MODEL, 'audio/x-m4a')).toBe(true);
  });

  it('handles CONTINUATION, ignores FINISH_REASON_UNSPECIFIED mid-stream, forwards responseId/modelVersion and mid-stream usage', () => {
    const req = responseRequest(spec, [message('user', 'Long output')]);
    const cont = parseGeminiResponse({
      responseId: 'resp-vertex-123',
      modelVersion: 'gemini-helium-001',
      candidates: [{ content: { role: 'model', parts: [{ text: 'Segment 1' }] }, finishReason: 'CONTINUATION' }],
      usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
    }, req);
    expect(cont.response.id).toBe('resp-vertex-123');
    expect(cont.response.model).toBe('gemini-helium-001');
    expect(cont.response.status).toBe('incomplete');
    expect(cont.response.incomplete_details).toEqual({ reason: 'max_output_tokens' });

    const assembly = new GeminiAssembly(req);
    const events: StreamEvent[] = [];
    assembly.feed({
      responseId: 'resp-stream-1',
      modelVersion: 'gemini-4-neon-001',
      candidates: [{ content: { role: 'model', parts: [{ text: 'Hello' }] }, finishReason: 'FINISH_REASON_UNSPECIFIED' }],
      usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 3, totalTokenCount: 15 },
    }, e => events.push(e));
    // Mid-stream usage is preserved even before a final finishReason arrives.
    expect(assembly.meters()).toMatchObject({ input: 12, output: 3, total: 15 });
    expect(() => assembly.finish(e => events.push(e))).toThrow('finishReason');

    assembly.feed({
      candidates: [{ content: { role: 'model', parts: [{ text: ' world' }] }, finishReason: 'STOP' }],
      usageMetadata: { promptTokenCount: 12, candidatesTokenCount: 6, totalTokenCount: 18 },
    }, e => events.push(e));
    const finished = assembly.finish(e => events.push(e));
    expect(finished.id).toBe('resp-stream-1');
    expect(finished.model).toBe('gemini-4-neon-001');
    expect(finished.status).toBe('completed');
  });

  it('replays parallel thoughtSignature only on calls that had one, or SKIP only on the first call when none stored, and keeps v1 payloads id-free', () => {
    const req = responseRequest(spec, [message('user', 'Run tools')]);
    const store = new SignatureStore();
    const parsed = parseGeminiResponse({
      candidates: [{
        content: {
          role: 'model',
          parts: [
            { functionCall: { id: 'upstream-call-1', name: 'tool_a', args: { a: 1 } }, thoughtSignature: 'sig-first-only' },
            { functionCall: { id: 'upstream-call-2', name: 'tool_b', args: { b: 2 } } },
          ],
        },
        finishReason: 'STOP',
      }],
    }, req, store);
    const calls = parsed.response.output.filter(item => item.type === 'function_call');
    expect(calls.map(c => c.call_id)).toEqual(['upstream-call-1', 'upstream-call-2']);

    const replay: ContextRecord[] = [
      message('user', 'Run tools'),
      ...responseRecords(parsed.response, { instance: 'fixture', module: 'gemini-enterprise', model: MODEL, compatibilityDomain: 'fixture' }),
      functionResult('upstream-call-1', 'res-a'),
      functionResult('upstream-call-2', 'res-b'),
    ];
    const bodyWithStore = buildGeminiBody(responseRequest(spec, replay), { context: replay }, undefined, store) as any;
    const fcParts = bodyWithStore.contents.flatMap((c: any) => c.parts).filter((p: any) => p.functionCall);
    expect(fcParts).toHaveLength(2);
    expect(fcParts[0].thoughtSignature).toBe('sig-first-only');
    expect(fcParts[1]).not.toHaveProperty('thoughtSignature');
    // Vertex AI v1 rejects `id` fields on functionCall / functionResponse.
    expect(fcParts[0].functionCall).not.toHaveProperty('id');
    const frParts = bodyWithStore.contents.flatMap((c: any) => c.parts).filter((p: any) => p.functionResponse);
    expect(frParts[0].functionResponse).not.toHaveProperty('id');

    // Cold process restart (empty store): attach SKIP only to the first parallel functionCall of the turn.
    const coldBody = buildGeminiBody(responseRequest(spec, replay), { context: replay }, undefined, new SignatureStore()) as any;
    const coldFcParts = coldBody.contents.flatMap((c: any) => c.parts).filter((p: any) => p.functionCall);
    expect(coldFcParts[0].thoughtSignature).toBe(SignatureStore.SKIP);
    expect(coldFcParts[1]).not.toHaveProperty('thoughtSignature');
  });

  it('honors retryWaitSignal by failing with the last 429 without dispatching backup or Priority, and honors maxRetryAfterMs', async () => {
    const { entry, host } = fixture();
    entry.options = { ...entry.options, fallbackModelOn429: true, escalatePriorityOn429: true };
    const retryWait = new AbortController();
    const send = vi.fn(async () => new Response(JSON.stringify({ error: { message: 'Busy' } }), { status: 429 }));
    vi.stubGlobal('fetch', send);
    const client = new GeminiEnterpriseProvider(() => entry, host, { accessToken: async () => 'fixture' }, {
      sleep: async (_ms, signal) => { retryWait.abort(); signal?.throwIfAborted(); },
    });
    const req = responseRequest({ ...spec, model: 'gemini-4-neon' }, [message('user', 'hi')]);
    await expect(client.respond(req, { retryWaitSignal: retryWait.signal }))
      .rejects.toMatchObject({ status: 429, attempts: [{ status: 429 }] });
    expect(send).toHaveBeenCalledOnce();

    // maxRetryAfterMs caps a long 55s RetryInfo delay so retry proceeds within the operator cap.
    const sleeps: number[] = [];
    let attemptCount = 0;
    vi.stubGlobal('fetch', async () => {
      if (++attemptCount === 1) {
        return new Response(JSON.stringify({ error: { details: [{ retryDelay: '55s' }] } }), { status: 429 });
      }
      return new Response(JSON.stringify(payload([{ text: 'Recovered within cap.' }])));
    });
    const cappedEntry: LLMProviderEntry = { ...entry, options: { project: 'fixture-project', location: 'global' } };
    const cappedClient = new GeminiEnterpriseProvider(() => cappedEntry, host, { accessToken: async () => 'fixture' }, {
      sleep: async ms => { sleeps.push(ms); }, random: () => 0.5,
    });
    const ok = await cappedClient.respond(req, { maxRetryAfterMs: 2000 });
    expect(ok.response.output.some(item => item.type === 'message')).toBe(true);
    expect(sleeps).toEqual([2000]);
  });

  it('does not refresh OAuth or retry on HTTP 403 when the login session has not changed', async () => {
    const { entry, host } = fixture();
    let refreshes = 0;
    const send = vi.fn(async () => new Response(JSON.stringify({ error: { message: 'IAM permission denied' } }), { status: 403 }));
    vi.stubGlobal('fetch', send);
    const client = new GeminiEnterpriseProvider(() => entry, host, {
      status: () => ({ signedIn: true, session: 'same-session' }),
      accessToken: async (force?: boolean) => { if (force) refreshes++; return 'fixture-token'; },
    });
    await expect(client.respond(responseRequest(spec, [message('user', 'hi')]))).rejects.toMatchObject({ status: 403 });
    expect(refreshes).toBe(0);
    expect(send).toHaveBeenCalledOnce();
  });

  it('keeps cooling fallback regions viable when the sole fresh region returns 404, and filters Priority rescue by model locations', async () => {
    const { entry, host } = fixture();
    const failoverEntry: LLMProviderEntry = {
      ...entry,
      spec: { model: 'gemini-4-hydrogen', thinking: true, maxTokens: 512 },
      options: { project: 'fixture-project', location: 'global', failoverOn429: true, failoverLocations: ['us-central1'] },
    };
    const hydrogenSpec = { model: 'gemini-4-hydrogen', thinking: true, maxTokens: 512 };
    let now = 2_000_000;
    let phase = 1;
    const hitUrls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      hitUrls.push(url);
      if (phase === 1) {
        if (url.includes('/locations/global/')) return new Response('Busy', { status: 429 });
        return new Response(JSON.stringify(payload([{ text: 'OK from us-central1' }])));
      }
      if (url.includes('/locations/us-central1/')) return new Response('Not deployed', { status: 404 });
      return new Response(JSON.stringify(payload([{ text: 'Recovered on cooling global' }])));
    });
    const client = new GeminiEnterpriseProvider(() => failoverEntry, host, { accessToken: async () => 'fixture' }, {
      cooldownMs: 30_000, stickyMs: 60_000, primaryGraceRetries: 0, now: () => now, sleep: async ms => { now += ms; },
    });
    const req = responseRequest(hydrogenSpec, [message('user', 'hi')]);
    // Phase 1: global gets 429 cooldown, us-central1 succeeds and becomes sticky (sole fresh region).
    await client.respond(req, { nativeSpec: hydrogenSpec });
    // Phase 2: while global is still cooling and us-central1 is the ONLY fresh region, us-central1 returns 404 -> falls back to global.
    hitUrls.length = 0;
    now += 2_000;
    phase = 2;
    const res = await client.respond(req, { nativeSpec: hydrogenSpec });
    expect(res.response.output.some(item => item.type === 'message')).toBe(true);
    expect(hitUrls.some(url => url.includes('/locations/us-central1/'))).toBe(true);
    expect(hitUrls.at(-1)).toContain('/locations/global/');

    // Priority rescue must not target 'eu' on gemini-helium (only supports global/us).
    const heliumCalls: Array<{ url: string; priority: string | null }> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      heliumCalls.push({ url, priority: new Headers(init.headers).get('x-vertex-ai-llm-shared-request-type') });
      return new Response('Busy', { status: 429 });
    });
    const heliumEntry: LLMProviderEntry = {
      ...entry,
      spec: { model: 'gemini-helium', thinking: true },
      options: { project: 'fixture-project', location: 'eu', escalatePriorityOn429: true, failoverOn429: false },
    };
    const heliumClient = new GeminiEnterpriseProvider(() => heliumEntry, host, { accessToken: async () => 'fixture' }, {
      sleep: async () => {}, max429Attempts: 2,
    });
    await expect(heliumClient.respond(responseRequest({ model: 'gemini-helium', thinking: true }, [message('user', 'hi')])))
      .rejects.toMatchObject({ status: 429 });
    expect(heliumCalls.every(c => c.priority === null)).toBe(true);
  });

  it('routes backup model to a supported region only when failoverOn429 is enabled, preserving data residency otherwise', async () => {
    const { entry, host } = fixture();
    const hitUrls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      hitUrls.push(url);
      if (url.includes('/models/gemini-4-neon:')) return new Response('Busy', { status: 429 });
      return new Response(JSON.stringify(payload([{ text: 'Backup OK' }])));
    });
    const neonSpec = { model: 'gemini-4-neon', thinking: true };
    const req = responseRequest(neonSpec, [message('user', 'hi')]);

    // With failoverOn429 enabled: primary on eu -> backup gemini-helium (supports global/us) switches to global.
    const crossRegionEntry: LLMProviderEntry = {
      ...entry,
      spec: neonSpec,
      options: { project: 'fixture-project', location: 'eu', failoverOn429: true, fallbackModelOn429: true, fallbackModel: 'gemini-helium' },
    };
    const clientA = new GeminiEnterpriseProvider(() => crossRegionEntry, host, { accessToken: async () => 'fixture' }, { sleep: async () => {} });
    await clientA.respond(req, { nativeSpec: neonSpec });
    expect(hitUrls.at(-1)).toContain('/locations/global/publishers/google/models/gemini-helium:');

    // With failoverOn429 disabled: keep strict data residency on eu.
    hitUrls.length = 0;
    const strictEntry: LLMProviderEntry = {
      ...crossRegionEntry,
      options: { ...crossRegionEntry.options, failoverOn429: false },
    };
    const clientB = new GeminiEnterpriseProvider(() => strictEntry, host, { accessToken: async () => 'fixture' }, { sleep: async () => {} });
    await clientB.respond(req, { nativeSpec: neonSpec });
    expect(hitUrls.at(-1)).toContain('/locations/eu/publishers/google/models/gemini-helium:');
  });
});
