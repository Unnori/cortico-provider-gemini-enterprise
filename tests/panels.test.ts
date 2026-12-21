import { describe, expect, it, vi } from 'vitest';
import type { CoreConfig, LLMProviderEntry } from 'cortico/core/types.ts';
import type { ProviderWebUiHost } from 'cortico/providers/webui/types.ts';
import { ProviderRegistry } from 'cortico/providers/registry.ts';
import { ProviderSettings } from 'cortico/providers/webui/settings.ts';
import { validateContributions } from 'cortico/web/shared/webui-protocol.ts';
import { nullLogger } from 'cortico/core/util.ts';
import { platformWebUi } from '../src/panels.ts';
import { DECLARATIONS, ModelCatalog } from '../src/catalog.ts';
import { PlatformControl } from '../src/control.ts';
import { GeminiEnterpriseProvider } from '../src/native.ts';
import { RegionHealthTracker } from '../src/resilience.ts';
import { GoogleCloud } from '../src/cloud.ts';
import { CloudMonitoring } from '../src/monitoring.ts';
import { StateStore } from '../src/state.ts';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import GEMINI_ENTERPRISE from '../src/index.ts';
import { validateEntry } from 'cortico/providers/configuration.ts';

function fixture(editing = false) {
  let entry: LLMProviderEntry = {
    kind: 'gemini-enterprise',
    baseUrl: 'https://aiplatform.googleapis.com',
    spec: { model: DECLARATIONS[0].id, thinking: false },
    options: { project: 'fixture-project' },
  };
  const control = {
    draftProfile: editing ? crypto.randomUUID() : undefined,
    monitoring: new CloudMonitoring({ json: async () => ({}) }),
    approveMonitoring: (session: string, consent: unknown) => consent === session,
    status: () => ({ busy: false, signedIn: false, configured: true }),
    clearSession: vi.fn(),
    auth: {
      login: vi.fn(async () => ({ url: 'https://accounts.google.com/fixture' })),
      logout: vi.fn(() => ({ busy: false, signedIn: false, configured: true, pending: false })),
      cancelLogin: vi.fn(() => ({ busy: false, signedIn: false, configured: true, pending: false })),
      importClient: vi.fn(() => ({ busy: false, signedIn: false, configured: true, customClient: true, pending: false })),
      resetClient: vi.fn(() => ({ busy: false, signedIn: false, configured: true, customClient: false, pending: false })),
    },
    cloud: {
      billing: vi.fn(async () => ({ billingEnabled: true, billingAccountName: 'billingAccounts/FIXTURE' })),
      billingAccount: vi.fn(async () => ({ name: 'billingAccounts/FIXTURE', displayName: 'Fixture Account', open: true, currencyCode: 'USD' })),
    },
    createProject: async () => ({ projectId: 'fixture-created' }),
  };
  const respond = vi.fn(async () => ({ attempts: [{ status: 200 }] }));
  const host = {
    language: 'zh',
    editing,
    entries: () => [{ name: 'fixture', entry }],
    save: (_name, value) => { entry = value; },
    instance: () => ({ client: { respond: respond as never }, control }),
  } satisfies ProviderWebUiHost;
  const contribution = platformWebUi(host);
  return {
    host,
    control,
    respond,
    contribution,
    current: () => entry,
    invoke: (panel: string, method: string, raw: Record<string, unknown> = {}) =>
      contribution.invoke!(panel, method, [{ name: 'fixture', ...raw }]),
  };
}

describe('provider panels', () => {
  it('reports the upstream version and raw token breakdown from the single selected-model request', async () => {
    const panel = fixture();
    const model = 'gemini-4-argon';
    panel.host.save('fixture', { ...panel.current(), spec: { model, thinking: true } });
    const dir = mkdtempSync(join(tmpdir(), 'geap-test-model-'));
    const client = new GeminiEnterpriseProvider(panel.current,
      { stateDir: dir, secret: () => '', readBlob: () => null, keepThinking: () => true, log: nullLogger() },
      { accessToken: async () => 'fixture' });
    const page = platformWebUi({ ...panel.host, instance: () => ({ client, control: panel.control }) });
    const test = () => page.invoke!('google', 'test-connection', [{ name: 'fixture' }]);
    const reply = (extra: object) => new Response(JSON.stringify({
      candidates: [{ content: { role: 'model', parts: [{ text: 'OK' }] }, finishReason: 'STOP' }], ...extra,
    }));
    const send = vi.fn().mockResolvedValueOnce(reply({
      modelVersion: 'publishers/google/models/gemini-4-carbon',
      usageMetadata: { promptTokenCount: 39, cachedContentTokenCount: 9, candidatesTokenCount: 2, thoughtsTokenCount: 7, totalTokenCount: 48, trafficType: 'ON_DEMAND' },
    })).mockResolvedValueOnce(reply({})).mockResolvedValueOnce(reply({
      modelVersion: model, usageMetadata: { promptTokenCount: 0, totalTokenCount: 5 },
    }));
    vi.stubGlobal('fetch', send);
    try {
      expect(await test()).toEqual({
        ok: true, model, modelVersion: 'gemini-4-carbon', status: 200, serviceTier: 'standard',
        elapsedMs: expect.any(Number), usage: { input: 39, cached: 9, output: 2, thoughts: 7, total: 48 },
      });
      expect(send).toHaveBeenCalledOnce();
      expect(send.mock.calls[0][0]).toContain('/models/gemini-4-argon:generateContent');
      expect(await test()).toMatchObject({ model, modelVersion: null, usage: null });
      expect(await test()).toMatchObject({
        model, modelVersion: model, usage: { input: 0, cached: null, output: null, thoughts: null, total: 5 },
      });
      expect(send).toHaveBeenCalledTimes(3);
    } finally {
      vi.unstubAllGlobals();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refreshes the picker without giving the host an instruction to reset the image preference', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'geap-picker-'));
    try {
      const control = new PlatformControl({ stateDir: dir } as any);
      const rows = vi.spyOn(control.cloud, 'publisherModels')
        .mockResolvedValueOnce([{ name: 'publishers/google/models/gemini-4-neon' }])
        .mockResolvedValueOnce([{ name: 'publishers/google/models/gemini-helium' }])
        .mockRejectedValueOnce(new Error('Google Cloud HTTP 503'));
      const entry = { ...fixture().current(), multimodal: false };
      expect((await control.models(entry))[0]).not.toHaveProperty('inputImages');
      const [fresh] = await control.models(entry);
      expect(fresh).toMatchObject({ id: 'gemini-helium', contextWindow: 1048576, maxOutputTokens: 65536 });
      expect(fresh).not.toHaveProperty('inputImages');
      expect(await control.catalog.list('another-project', 'us')).toHaveLength(DECLARATIONS.length);
      expect(await control.catalog.list('another-project', 'us')).toHaveLength(DECLARATIONS.length);
      expect(rows).toHaveBeenCalledTimes(3);
      expect(new RegionHealthTracker().planCandidates('fixture-project', 'gemini-helium', 'global', undefined, Date.now()).locations).toEqual(['global', 'us']);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('keeps preferences across model changes and separates compatibility from a verified declaration', async () => {
    const panel = fixture(true);
    const select = (model: string) => panel.host.save('fixture', { ...panel.current(), spec: { model, thinking: true } });
    select('gemini-4-helium');
    const studio = await panel.invoke('model-studio', 'studio-state') as any;
    expect(studio).toMatchObject({ declaration: null, inputMode: 'compatible', thinking: { levels: [] }, pricing: { status: 'unavailable' } });
    expect(studio.inputs).toHaveLength(4);
    for (const input of studio.inputs) expect(input).toMatchObject({ declared: false, available: true, enabled: true });
    for (const kind of ['image', 'audio', 'video', 'file']) await panel.invoke('model-studio', 'set-input', { kind, enabled: false });
    select('gemini-4-neon');
    const muted = await panel.invoke('model-studio', 'studio-state') as any;
    expect(muted.inputMode).toBe('verified');
    expect(muted.inputs.every((item: any) => !item.enabled)).toBe(true);
    await expect(panel.invoke('model-studio', 'set-input', { model: 'gemini-4-helium', kind: 'image', enabled: true })).rejects.toThrow('模型已改变');
    select('gemini-5-pro');
    await panel.invoke('model-studio', 'set-input', { kind: 'image', enabled: true });
    expect(panel.current().multimodal).toBe(true);
    select('gemini-5-tts');
    await expect(panel.invoke('model-studio', 'set-input', { kind: 'video', enabled: true })).rejects.toThrow('没有');
  });

  it('applies explicit catalog inputs only to the matching project, location and model, including after restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'geap-inputs-'));
    try {
      const panel = fixture(true);
      const model = 'gemini-4-helium';
      panel.host.save('fixture', { ...panel.current(), spec: { model, thinking: true } });
      const cloud = new GoogleCloud({ accessToken: async () => 'fixture' }, async () => new Response(JSON.stringify({
        publisherModels: [
          { name: `publishers/google/models/${model}`, inputModalities: ['TEXT', 'IMAGE'] },
          { name: 'publishers/google/models/gemini-5-pro', supportedInputModalities: ['TEXT'] },
          { name: 'publishers/google/models/gemini-5-flash', inputModalities: [] },
        ],
      })));
      const store = new StateStore(dir);
      await new ModelCatalog(cloud, store).list('fixture-project', 'global');
      const catalog = new ModelCatalog(cloud, store);
      Object.assign(panel.control, { catalog });
      const query = () => panel.invoke('inputs', 'input-capabilities', { mimes: ['image/png', 'audio/wav', 'application/pdf'] });
      expect(await query()).toMatchObject({ inputMode: 'catalog', accepts: { 'image/png': true, 'audio/wav': false, 'application/pdf': false } });
      await expect(panel.invoke('model-studio', 'set-input', { kind: 'audio', enabled: true })).rejects.toThrow();
      expect(catalog.modalitiesFor('gemini-5-pro', 'fixture-project', 'global')).toEqual(['text']);
      expect(catalog.modalitiesFor('gemini-5-flash', 'fixture-project', 'global')).toBeUndefined();
      expect(catalog.modalitiesFor(model, 'other-project', 'global')).toBeUndefined();
      expect(catalog.modalitiesFor(model, 'fixture-project', 'us')).toBeUndefined();
      catalog.clear();
      expect(await query()).toMatchObject({ inputMode: 'compatible', accepts: { 'audio/wav': true } });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('allows sign-in before saving and preserves the draft OAuth profile', async () => {
    const panel = fixture(true);
    expect(await panel.invoke('google', 'status')).toMatchObject({ saved: false, configured: true, failoverOn429: false, failoverLocations: [] });
    const profile = panel.current().options?.oauthProfile;
    expect(profile).toMatch(/^[a-f0-9-]{36}$/);
    await expect(panel.invoke('google', 'login')).resolves.toHaveProperty('url');
    expect(panel.current().options?.oauthProfile).toBe(profile);
    expect(panel.control.auth.login).toHaveBeenCalledOnce();
    await panel.invoke('google', 'cancel-login');
    expect(panel.control.auth.cancelLogin).toHaveBeenCalledOnce();
    await panel.invoke('google', 'reset-client');
    expect(panel.control.auth.resetClient).toHaveBeenCalledOnce();
  });

  it('clears project, model spec, and session cache on logout and OAuth client changes', async () => {
    const panel = fixture(true);
    expect(panel.current().options?.project).toBe('fixture-project');
    expect(panel.current().spec?.model).toBe(DECLARATIONS[0].id);

    await panel.invoke('google', 'logout');
    expect(panel.control.auth.logout).toHaveBeenCalledOnce();
    expect(panel.control.clearSession).toHaveBeenCalledOnce();
    expect(panel.current().options?.project).toBeUndefined();
    expect(panel.current().spec).toBeUndefined();
    expect(await panel.invoke('google', 'status')).toMatchObject({ project: '', model: '' });
    expect(await panel.invoke('pricing-info', 'model-pricing')).toMatchObject({ status: 'unavailable', model: '' });
    expect(await panel.invoke('inputs', 'input-capabilities')).toMatchObject({ model: '', declaration: null });

    // Re-populate project/model and ensure reset-client also wipes them cleanly.
    panel.host.save('fixture', {
      ...panel.current(),
      spec: { model: DECLARATIONS[0].id, thinking: false },
      options: { ...panel.current().options, project: 'other-project' },
    });
    await panel.invoke('google', 'reset-client');
    expect(panel.current().options?.project).toBeUndefined();
    expect(panel.current().spec).toBeUndefined();
    expect(panel.control.clearSession).toHaveBeenCalledTimes(2);
  });

  it('persists preset location, 429 failover, Priority escalation, and optional fallback model settings cleanly', async () => {
    const panel = fixture(true);
    expect(await panel.invoke('google', 'set-routing', {
      location: 'europe-west10',
      failoverOn429: true,
      failoverLocations: ['global', 'us', 'global'],
      escalatePriorityOn429: true,
      fallbackModelOn429: true,
      fallbackModel: 'gemini-3.8-flash',
    })).toEqual({
      location: 'europe-west10',
      failoverOn429: true,
      failoverLocations: ['global', 'us'],
      escalatePriorityOn429: true,
      fallbackModelOn429: true,
      fallbackModel: 'gemini-3.8-flash',
    });
    expect(panel.current().options).toMatchObject({
      location: 'europe-west10',
      failoverOn429: true,
      failoverLocations: ['global', 'us'],
      escalatePriorityOn429: true,
      fallbackModelOn429: true,
      fallbackModel: 'gemini-3.8-flash',
    });
    expect(await panel.invoke('google', 'set-routing', { failoverLocations: [], escalatePriorityOn429: false, fallbackModel: '' })).toEqual({
      location: 'europe-west10',
      failoverOn429: true,
      failoverLocations: [],
      escalatePriorityOn429: false,
      fallbackModelOn429: true,
      fallbackModel: '',
    });
    expect(panel.current().options?.failoverLocations).toBeUndefined();
    expect(panel.current().options?.fallbackModel).toBeUndefined();
    await expect(panel.invoke('google', 'set-routing', { location: 'bad/../region' })).rejects.toThrow();
    await expect(panel.invoke('google', 'set-routing', { failoverOn429: 'yes' })).rejects.toThrow();
    await expect(panel.invoke('google', 'set-routing', { escalatePriorityOn429: 'yes' })).rejects.toThrow();
    await expect(panel.invoke('google', 'set-routing', { fallbackModelOn429: 'yes' })).rejects.toThrow();
    await expect(panel.invoke('google', 'set-routing', { fallbackModel: 'bad/model' })).rejects.toThrow();
  });

  it('reports the healthy control model after multi-region 429s without inferring an account tier', async () => {
    const panel = fixture(true);
    panel.host.save('fixture', {
      ...panel.current(),
      serviceTier: 'priority',
      spec: { model: 'gemini-4-neon', thinking: true },
      options: { project: 'fixture-project', location: 'global' },
    });
    const probeLocation = vi.fn(async (params: { model: string; location: string }) => {
      if (params.model === 'gemini-4-neon') {
        return { model: params.model, location: params.location, ok: false, status: 429, elapsedMs: 120, serviceTier: null, error: 'Resource exhausted' };
      }
      return { model: params.model, location: params.location, ok: true, status: 200, elapsedMs: 240, serviceTier: 'standard' };
    });
    (panel.host as { instance: unknown }).instance = () => ({
      client: { respond: panel.respond, probeLocation },
      control: panel.control,
    });

    const report = await panel.invoke('google', 'diagnose-429') as {
      probes: Array<{ location: string; status: number }>;
      controlProbe?: { model: string; ok: boolean };
      hints: string[];
    };
    expect(report.probes.map(p => p.location)).toEqual(['global', 'us', 'eu']);
    expect(report.controlProbe).toMatchObject({ model: 'gemini-3.8-flash', ok: true });
    expect(report.hints).toEqual(['control-model-healthy']);

    // Also test single-region 404 + priority downgrade detection
    panel.host.save('fixture', {
      ...panel.current(),
      serviceTier: 'priority',
      spec: { model: 'gemini-4-hydrogen', thinking: true },
      options: { project: 'fixture-project', location: 'asia-northeast1' },
    });
    probeLocation.mockImplementation(async (params: { model: string; location: string }) => {
      if (params.location === 'asia-northeast1') {
        return { model: params.model, location: params.location, ok: false, status: 404, elapsedMs: 80, serviceTier: null, error: 'Not found' };
      }
      return { model: params.model, location: params.location, ok: true, status: 200, elapsedMs: 180, serviceTier: 'standard' };
    });
    const regionalReport = await panel.invoke('google', 'diagnose-429') as { hints: string[] };
    expect(regionalReport.hints).toContain('single-region-unsupported');
    expect(regionalReport.hints).toContain('priority-downgraded');
    expect(regionalReport.hints).toContain('global-healthy');
  });

  it('reads monitoring only on request, scoped to the signed-in connection rather than caller-supplied IDs', async () => {
    const panel = fixture();
    const read = vi.spyOn(panel.control.monitoring, 'read');
    await panel.invoke('google', 'status');
    await panel.invoke('model-studio', 'studio-state');
    expect(await panel.invoke('balance', 'monitoring-status')).toMatchObject({ status: 'signed-out' });
    panel.control.status = () => ({ busy: false, signedIn: true, configured: true, session: 'current' });
    await expect(panel.invoke('balance', 'monitoring-status', { hours: 100 })).rejects.toThrow('interval');
    expect(read).not.toHaveBeenCalled();
    expect(await panel.invoke('balance', 'monitoring-status', { consent: 'previous' })).toMatchObject({ status: 'consent-required' });
    expect(read).not.toHaveBeenCalled();
    const result = await panel.invoke('balance', 'monitoring-status', { hours: 1, project: 'other-project', model: 'gemini-wrong', consent: 'current' });
    expect(result).toMatchObject({
      status: 'ready', snapshot: { project: 'fixture-project', model: DECLARATIONS[0].id, throughput: null, requests: null },
    });
    panel.host.save('fixture', { ...panel.current(), spec: undefined });
    expect(await panel.invoke('balance', 'monitoring-status')).toMatchObject({ status: 'no-model' });
    panel.host.save('fixture', { ...panel.current(), options: {} });
    expect(await panel.invoke('balance', 'monitoring-status')).toMatchObject({ status: 'no-project' });
    expect(read).toHaveBeenCalledOnce();
    expect(panel.control.cloud.billing).not.toHaveBeenCalled();
    expect(panel.respond).not.toHaveBeenCalled();
  });

  it('quotes only eligible rescue strategies when fast backup and Priority are both selected', async () => {
    const panel = fixture();
    panel.host.save('fixture', {
      ...panel.current(), serviceTier: 'standard', spec: { model: 'gemini-4-neon', thinking: true },
      options: { project: 'fixture-project', escalatePriorityOn429: true, fallbackModelOn429: true },
    });
    const fast = await panel.invoke('model-studio', 'model-pricing');
    expect(fast).toHaveProperty('strategyRates.backupModel.model', 'gemini-3.8-flash');
    expect(fast).not.toHaveProperty('strategyRates.priorityRescue');
    await panel.invoke('google', 'set-routing', { fallbackModelOn429: false });
    expect(await panel.invoke('model-studio', 'model-pricing')).toHaveProperty('strategyRates.priorityRescue');
    await panel.invoke('google', 'set-routing', { location: 'us-central1' });
    expect(await panel.invoke('model-studio', 'model-pricing')).not.toHaveProperty('strategyRates.priorityRescue');
  });

  it('validates 4 sections through real Cortico ProviderSettings + validateContributions without injecting endpoint/pricing/protocol', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'geap-settings-'));
    try {
      const root = join(dir, 'providers'); mkdirSync(root);
      const file = join(dir, 'config.json'); writeFileSync(file, '{}');
      const config = { providers: {}, activeProvider: '' } as unknown as CoreConfig;
      const registry = new ProviderRegistry(() => config.providers, { stateRoot: root, readBlob: () => null, keepThinking: () => true, log: nullLogger() }, [GEMINI_ENTERPRISE]);
      const settings = new ProviderSettings(config, registry, file, root, [GEMINI_ENTERPRISE]);
      const source = settings.sources().find(s => s.id === 'llm:gemini-enterprise');
      expect(source).toBeDefined();
      const contributed = source!.contribute('zh')!;
      expect(contributed.panels?.map(p => p.id)).toEqual(['google', 'model', 'model-studio', 'balance']);
      expect(contributed.panels?.map(p => p.builtin)).toEqual([undefined, 'connection-model', undefined, undefined]);

      expect(validateContributions([contributed])).toEqual([]);

      // Ensure the built browser bundle exports every non-builtin panel id declared by the server
      const pkgRoot = new URL('../', import.meta.url);
      const pkg = JSON.parse(readFileSync(new URL('package.json', pkgRoot), 'utf8')) as { cortico: { webUiClient: string } };
      const bundleMod = await import(new URL(pkg.cortico.webUiClient, pkgRoot).href) as { default: { panels: Record<string, { mount: unknown }> } };
      const declaredCustom = contributed.panels!.filter(p => !p.builtin).map(p => p.id).sort();
      const bundledPanels = Object.keys(bundleMod.default.panels).sort();
      expect(bundledPanels).toEqual(declaredCustom);
      for (const id of declaredCustom) {
        expect(typeof bundleMod.default.panels[id]?.mount).toBe('function');
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('merges multimodal capabilities and live strategy-multiplied pricing inside model-studio while keeping legacy panel aliases', async () => {
    const panel = fixture(true);
    panel.host.save('fixture', {
      ...panel.current(),
      serviceTier: 'priority',
      spec: { model: 'gemini-4-neon', thinking: true, reasoningEffort: 'xhigh' },
      options: {
        project: 'fixture-project',
        location: 'global',
        failoverOn429: true,
        escalatePriorityOn429: true,
        fallbackModelOn429: true,
      },
    });
    const studio = await panel.invoke('model-studio', 'studio-state') as Record<string, any>;
    expect(studio.model).toBe('gemini-4-neon');
    expect(studio.thinking.levels).toEqual(['low', 'medium', 'high', 'xhigh']);
    expect(studio.pricing).toMatchObject({
      model: 'gemini-4-neon',
      serviceTier: 'priority',
      rates: { input: 5.4, output: 27, cachedInput: 0.27 },
      multipliers: { region: 1, serviceTier: 1.8, combined: 1.8 },
    });
    expect(studio.pricing.strategyRates.regionalFailover).toEqual({ input: 5.94, output: 29.7, cachedInput: 0.297 });
    expect(studio.pricing.strategyRates.backupModel.model).toBe('gemini-3.8-flash');

    // Toggling image inside model-studio updates entry.multimodal directly
    await panel.invoke('model-studio', 'set-input', { kind: 'image', enabled: false });
    expect(panel.current().multimodal).toBe(false);

    // Explicit test-connection runs only when invoked
    expect(panel.respond).not.toHaveBeenCalled();
    expect(await panel.invoke('google', 'test-connection')).toMatchObject({ ok: true, model: 'gemini-4-neon', status: 200 });
    expect(panel.respond).toHaveBeenCalledOnce();
  });

  it('exposes preset location enum, 429 failover, fallback model, and service tiers', () => {
    const [group] = GEMINI_ENTERPRISE.config('main', fixture().current(), 'zh');
    expect(group.owner).toBe('provider:gemini-enterprise');
    expect(group.schema.properties['providers.main.options.location']?.enum).toContain('global');
    expect(group.schema.properties['providers.main.options.location']?.enum).toContain('europe-west10');
    expect(group.schema.properties['providers.main.options.failoverOn429']?.type).toBe('boolean');
    expect(group.schema.properties['providers.main.options.escalatePriorityOn429']?.type).toBe('boolean');
    expect(group.schema.properties['providers.main.options.fallbackModelOn429']?.type).toBe('boolean');
    expect(group.schema.properties['providers.main.options.fallbackModel']?.type).toBe('string');
    expect(GEMINI_ENTERPRISE.serviceTiers.map(tier => tier.id)).toEqual(['standard', 'priority']);
    expect(GEMINI_ENTERPRISE.localize('en').serviceTiers.map(tier => tier.id)).toEqual(['standard', 'priority']);
  });

  it('matches public pricing when the model or location changes without making a Google call', async () => {
    const panel = fixture();
    expect(await panel.invoke('pricing-info', 'model-pricing')).toMatchObject({
      status: 'available',
      model: DECLARATIONS[0].id,
      rates: { input: 1.5, output: 7.5 },
      customPricing: false,
    });
    panel.host.save('fixture', {
      ...panel.current(),
      spec: { model: 'gemini-4-hydrogen', thinking: true },
      options: { ...panel.current().options, location: 'europe-west10' },
    });
    expect(await panel.invoke('pricing-info', 'model-pricing')).toMatchObject({
      status: 'available',
      location: 'europe-west10',
      rates: { input: 1.65 },
    });
    panel.host.save('fixture', { ...panel.current(), spec: { model: 'gemini-unknown', thinking: true } });
    const missing = await panel.invoke('pricing-info', 'model-pricing');
    expect(missing).toMatchObject({ status: 'unavailable' });
    expect(missing).not.toHaveProperty('rates');
    expect(panel.control.cloud.billing).not.toHaveBeenCalled();
    expect(panel.respond).not.toHaveBeenCalled();
  });

  it('does not turn a billing-enabled account into an invented credit balance', async () => {
    const panel = fixture();
    expect(await panel.invoke('balance', 'billing-status')).toMatchObject({ status: 'signed-out', remaining: null });
    expect(panel.control.cloud.billing).not.toHaveBeenCalled();
    panel.control.status = () => ({ busy: false, signedIn: true, configured: true });
    expect(await panel.invoke('balance', 'billing-status')).toMatchObject({
      status: 'unavailable',
      billingEnabled: true,
      remaining: null,
      currency: 'USD',
      billingAccount: 'billingAccounts/FIXTURE',
      billingAccountDisplayName: 'Fixture Account',
      billingAccountOpen: true,
      creditsUrl: 'https://console.cloud.google.com/billing/credits',
      reportsUrl: 'https://console.cloud.google.com/billing/reports?billingAccount=FIXTURE',
      budgetsUrl: 'https://console.cloud.google.com/billing/budgets?billingAccount=FIXTURE',
      usageTierUrl: 'https://console.cloud.google.com/agent-platform/dashboard?project=fixture-project',
    });
    expect(panel.control.cloud.billing).toHaveBeenCalledWith('fixture-project');
    expect(panel.control.cloud.billingAccount).toHaveBeenCalledWith('billingAccounts/FIXTURE');
    panel.host.save('fixture', { ...panel.current(), options: {} });
    expect(await panel.invoke('balance', 'billing-status')).toMatchObject({ status: 'no-project', remaining: null });
    expect(panel.control.cloud.billing).toHaveBeenCalledOnce();
    expect(panel.respond).not.toHaveBeenCalled();
  });

  it('declares a dropdown and rejects XHIGH on models that do not support it', async () => {
    const panel = fixture();
    expect(GEMINI_ENTERPRISE.reasoningTiers.map(tier => tier.id)).toEqual(['default', 'minimal', 'low', 'medium', 'high', 'xhigh']);
    expect(() => GEMINI_ENTERPRISE.validateModel(panel.current(), { model: 'gemini-4-neon', thinking: true, reasoningEffort: 'minimal' })).toThrow('档位');
    expect(() => GEMINI_ENTERPRISE.validateModel(panel.current(), { model: 'gemini-3.8-flash', thinking: true, reasoningEffort: 'xhigh' })).toThrow('档位');
    expect(() => GEMINI_ENTERPRISE.validateModel(panel.current(), { model: 'gemini-4-hydrogen', thinking: true, reasoningEffort: 'xhigh' })).not.toThrow();
    expect(validateEntry(GEMINI_ENTERPRISE, { ...panel.current(), spec: { model: 'gemini-3.8-flash', thinking: true, reasoningEffort: 'low' } }).spec).toMatchObject({ thinking: false });
    expect(() => validateEntry(GEMINI_ENTERPRISE, { ...panel.current(), spec: { model: 'gemini-unknown', thinking: true, reasoningEffort: 'high' } })).toThrow('上游默认');
    expect(() => validateEntry(GEMINI_ENTERPRISE, { ...panel.current(), options: { ...panel.current().options, failoverOn429: 'nope' as unknown as boolean } })).toThrow('failoverOn429');
    expect(() => validateEntry(GEMINI_ENTERPRISE, { ...panel.current(), options: { ...panel.current().options, failoverLocations: ['bad/loc'] } })).toThrow();
    expect(await panel.invoke('inputs', 'input-capabilities')).toMatchObject({ thinking: { levels: ['low', 'medium', 'high'], defaultLevel: 'medium' } });
  });

  it('answers runtime MIME queries and saves independent audio/file switches', async () => {
    const panel = fixture();
    expect(await panel.invoke('inputs', 'input-capabilities', { mimes: ['audio/mp3', 'video/mp4'] })).toMatchObject({ accepts: { 'audio/mp3': true, 'video/mp4': true } });
    await panel.invoke('inputs', 'set-input', { kind: 'audio', enabled: false });
    expect(await panel.invoke('inputs', 'input-capabilities', { mimes: ['audio/wav', 'application/pdf'] })).toMatchObject({ accepts: { 'audio/wav': false, 'application/pdf': true } });
    expect(panel.current().options?.inputFiles).toBeUndefined();
    await expect(panel.invoke('inputs', 'input-capabilities', { mimes: new Array(129).fill('audio/wav') })).rejects.toThrow('MIME');
  });

  it('does not overwrite model changes made while project creation is pending', async () => {
    const panel = fixture();
    let finish!: (value: { projectId: string }) => void;
    panel.control.createProject = () => new Promise(resolve => { finish = resolve; });
    const pending = panel.invoke('google', 'create-project', { project: 'fixture-created', displayName: 'Fixture' });
    panel.host.save('fixture', { ...panel.current(), spec: { model: 'gemini-fixture-changed', thinking: false } });
    finish({ projectId: 'fixture-created' });
    await pending;
    expect(panel.current().spec?.model).toBe('gemini-fixture-changed');
    expect(panel.current().options?.project).toBe('fixture-created');
  });

  it('blocks account and routing replacement while Cloud setup is in progress', async () => {
    const panel = fixture();
    panel.control.status = () => ({ busy: true, signedIn: true, configured: true });
    await expect(panel.invoke('google', 'import-json', { json: '{}' })).rejects.toThrow('等待');
    await expect(panel.invoke('google', 'select-project', { project: 'fixture-another', location: 'global' })).rejects.toThrow('等待');
    await expect(panel.invoke('google', 'set-routing', { location: 'us' })).rejects.toThrow('等待');
  });

  it('never repopulates the previous account catalog after session cleanup', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'geap-models-'));
    try {
      const store = new StateStore(dir);
      let release!: (rep: Response) => void;
      const blocked = new Promise<Response>(resolve => { release = resolve; });
      const catalog = new ModelCatalog(new GoogleCloud({ accessToken: async () => 'fixture' }, () => blocked), store);
      const pending = catalog.list('fixture-project', 'global');
      catalog.clear();
      release(Response.json({ publisherModels: [{ name: 'publishers/google/models/gemini-fixture' }] }));
      await expect(pending).rejects.toThrow('状态已改变');
      expect(store.read('models.json')).toBeUndefined();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  it('discovers model IDs without inventing MIME support for unknown variants', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'geap-models-'));
    try {
      const cloud = new GoogleCloud({ accessToken: async () => 'fixture' }, async () => new Response(JSON.stringify({
        publisherModels: [
          { name: `publishers/google/models/${DECLARATIONS[0].id}` },
          { name: 'publishers/google/models/gemini-fixture' },
          { name: 'publishers/google/models/gemini-fixture-live' },
        ],
      })));
      const catalog = new ModelCatalog(cloud, new StateStore(dir));
      const models = await catalog.list('fixture-project', 'global');
      expect(models).toHaveLength(2);
      expect(models[0].inputImages).toBe(true);
      expect(models[1].inputImages).toBeUndefined();
      expect(new ModelCatalog(cloud, new StateStore(dir)).snapshot()).toEqual(models);
      catalog.clear();
      expect(new ModelCatalog(cloud, new StateStore(dir)).snapshot()).toEqual(DECLARATIONS.map(row => expect.objectContaining({ id: row.id })));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
