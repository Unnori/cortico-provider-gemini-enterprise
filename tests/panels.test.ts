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
    offerMonitoring: vi.fn(),
    invalidateMonitoring: vi.fn(),
    status: () => ({ busy: false, signedIn: false, configured: true }),
    readinessFor: vi.fn(() => null),
    recordCheck: vi.fn(),
    recordTestSuccess: vi.fn(),
    clearReadiness: vi.fn(),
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

  it('hides and 2-way syncs the v0.2.29+ host Yes/No <select> image dropdown while preserving advanced parameter folding', async () => {
    const css = readFileSync(new URL('../src/webui/style.css', import.meta.url), 'utf8');
    expect(css).toContain('.connection-flow:has(.un-geap-studio)');
    expect(css).toContain('[data-geap-host-image="1"]');
    expect(css).toContain('option[value="true"]:first-child + option[value="false"]:last-child');

    class FakeDomNode {
      readonly tagName: string;
      readonly children: FakeDomNode[] = [];
      readonly dataset: Record<string, string> = {};
      readonly style: Record<string, string> = {};
      readonly attributes = new Map<string, string>();
      private readonly classes = new Set<string>();
      private readonly listeners = new Map<string, Array<(ev: Event) => void>>();
      parent: FakeDomNode | null = null;
      textContent = '';
      hidden = false;
      disabled = false;
      checked = false;
      value = '';
      type = '';
      href = '';
      target = '';
      rel = '';

      readonly classList = {
        add: (...names: string[]) => {
          for (const raw of names) for (const t of raw.split(/\s+/)) if (t) this.classes.add(t);
        },
        remove: (...names: string[]) => {
          for (const raw of names) for (const t of raw.split(/\s+/)) if (t) this.classes.delete(t);
        },
        contains: (name: string) => this.classes.has(name),
      };

      constructor(tag: string, cls = '', text = '') {
        this.tagName = tag.toLowerCase();
        if (cls) this.classList.add(cls);
        if (text) this.textContent = text;
      }

      get childElementCount(): number {
        return this.children.length;
      }

      setAttribute(k: string, v: string): void {
        if (k === 'class') {
          this.classes.clear();
          this.classList.add(v);
        } else {
          this.attributes.set(k, String(v));
        }
      }

      getAttribute(k: string): string | null {
        return this.attributes.get(k) ?? null;
      }

      appendChild(node: FakeDomNode): FakeDomNode {
        this.append(node);
        return node;
      }

      append(...nodes: Array<FakeDomNode | string>): void {
        for (const node of nodes) {
          if (typeof node === 'string') {
            this.textContent += node;
          } else {
            if (node.parent) {
              const idx = node.parent.children.indexOf(node);
              if (idx >= 0) node.parent.children.splice(idx, 1);
            }
            node.parent = this;
            this.children.push(node);
          }
        }
      }

      prepend(node: FakeDomNode): void {
        if (node.parent) {
          const idx = node.parent.children.indexOf(node);
          if (idx >= 0) node.parent.children.splice(idx, 1);
        }
        node.parent = this;
        this.children.unshift(node);
      }

      before(...nodes: FakeDomNode[]): void {
        if (!this.parent) return;
        for (const node of nodes) {
          if (node.parent) {
            const old = node.parent.children.indexOf(node);
            if (old >= 0) node.parent.children.splice(old, 1);
          }
          const idx = this.parent.children.indexOf(this);
          node.parent = this.parent;
          this.parent.children.splice(idx, 0, node);
        }
      }

      replaceChildren(...nodes: Array<FakeDomNode | string>): void {
        for (const c of this.children) c.parent = null;
        this.children.length = 0;
        this.textContent = '';
        this.append(...nodes);
      }

      contains(other: FakeDomNode | null): boolean {
        let cur: FakeDomNode | null = other;
        while (cur) {
          if (cur === this) return true;
          cur = cur.parent;
        }
        return false;
      }

      focus(): void {}

      addEventListener(type: string, fn: (ev: Event) => void, opts?: { signal?: AbortSignal }): void {
        if (opts?.signal?.aborted) return;
        const list = this.listeners.get(type) ?? [];
        list.push(fn);
        this.listeners.set(type, list);
      }

      dispatchEvent(ev: Event): boolean {
        for (const fn of [...(this.listeners.get(ev.type) ?? [])]) fn(ev);
        return true;
      }

      private matchesSimple(sel: string): boolean {
        if (sel === ':focus') return false;
        let rest = sel.trim();
        if (!rest) return false;
        const attrs: Array<[string, string]> = [];
        rest = rest.replace(/\[([^=\]]+)="([^"]*)"\]/g, (_m, k: string, v: string) => {
          attrs.push([k.trim(), v]);
          return '';
        });
        const parts = rest.split('.');
        const tag = parts[0]?.trim().toLowerCase();
        if (tag && this.tagName !== tag) return false;
        for (let i = 1; i < parts.length; i++) {
          const c = parts[i]?.trim();
          if (c && !this.classList.contains(c)) return false;
        }
        for (const [k, v] of attrs) {
          const actual = k === 'type' ? (this.type || this.getAttribute('type') || '') : (this.getAttribute(k) ?? '');
          if (actual !== v) return false;
        }
        return true;
      }

      closest(sel: string): FakeDomNode | null {
        let cur: FakeDomNode | null = this;
        while (cur) {
          if (cur.matchesSimple(sel)) return cur;
          cur = cur.parent;
        }
        return null;
      }

      private descendants(acc: FakeDomNode[] = []): FakeDomNode[] {
        for (const c of this.children) {
          acc.push(c);
          c.descendants(acc);
        }
        return acc;
      }

      querySelectorAll(selector: string): FakeDomNode[] {
        const out: FakeDomNode[] = [];
        for (const branch of selector.split(',').map(s => s.trim()).filter(Boolean)) {
          const raw = branch.split(/\s+/);
          const steps: Array<{ comb: '>' | ' '; simple: string }> = [];
          let i = 0;
          let comb: '>' | ' ' = ' ';
          if (raw[0] === ':scope') {
            i = 1;
            if (raw[1] === '>') {
              comb = '>';
              i = 2;
            }
          }
          for (; i < raw.length; i++) {
            if (raw[i] === '>') {
              comb = '>';
              continue;
            }
            steps.push({ comb, simple: raw[i] });
            comb = ' ';
          }
          let cur: FakeDomNode[] = [this];
          for (const step of steps) {
            const next: FakeDomNode[] = [];
            for (const p of cur) {
              const pool = step.comb === '>' ? p.children : p.descendants();
              for (const cand of pool) {
                if (cand.matchesSimple(step.simple) && !next.includes(cand)) next.push(cand);
              }
            }
            cur = next;
          }
          for (const hit of cur) if (!out.includes(hit)) out.push(hit);
        }
        return out;
      }

      querySelector(selector: string): FakeDomNode | null {
        return this.querySelectorAll(selector)[0] ?? null;
      }
    }

    const docBody = new FakeDomNode('body');
    vi.stubGlobal('document', {
      body: docBody,
      activeElement: docBody,
      createElementNS: (_ns: string, tag: string) => new FakeDomNode(tag),
      createTextNode: (text: string) => new FakeDomNode('#text', '', text),
    });

    const controller = new AbortController();
    try {
      const studioUrl = new URL('../src/webui/model-studio-panel.ts', import.meta.url).href;
      const { modelStudioPanel } = await import(studioUrl) as {
        modelStudioPanel: { mount: (ctx: unknown) => Promise<void> };
      };

      const flow = new FakeDomNode('div', 'connection-flow');
      const stepModel = new FakeDomNode('div', 'connection-step');
      const secModel = new FakeDomNode('details', 'connection-section');
      const bodyModel = new FakeDomNode('div', 'foldbody');

      const modelField = new FakeDomNode('div', 'connection-field connection-model-row');
      const hostModelInput = new FakeDomNode('input', 'field');
      hostModelInput.type = 'text';
      hostModelInput.value = 'gemini-4-neon';
      modelField.append(hostModelInput);

      const makeSelectRow = (label: string, opts: Array<[string, string]>, initial: string) => {
        const row = new FakeDomNode('label', 'fieldrow');
        const sel = new FakeDomNode('select', 'field');
        for (const [val, txt] of opts) {
          const opt = new FakeDomNode('option', '', txt);
          opt.value = val;
          sel.append(opt);
        }
        sel.value = initial;
        row.append(new FakeDomNode('span', 'fieldlabel', label), sel);
        return { row, sel };
      };

      const reasoning = makeSelectRow('推理强度', [
        ['default', '上游默认'],
        ['minimal', '极低 · MINIMAL'],
        ['low', '低 · LOW'],
        ['medium', '中 · MEDIUM'],
        ['high', '高 · HIGH'],
        ['xhigh', '极高 · XHIGH'],
      ], 'medium');
      const tier = makeSelectRow('服务档位', [['', '—'], ['standard', 'Standard'], ['priority', 'Priority']], 'standard');
      const hostImage = makeSelectRow('接受图片', [['true', '是'], ['false', '否']], 'true');
      const imageEvents: string[] = [];
      hostImage.sel.addEventListener('change', () => imageEvents.push(hostImage.sel.value));

      const makeNumeric = (val: string) => {
        const wrap = new FakeDomNode('div', 'connection-field');
        const inp = new FakeDomNode('input', 'field');
        inp.type = 'number';
        inp.value = val;
        wrap.append(inp);
        return wrap;
      };
      const tempField = makeNumeric('');
      const maxTokensField = makeNumeric('8192');
      const contextField = makeNumeric('');

      bodyModel.append(modelField, reasoning.row, tier.row, hostImage.row, tempField, maxTokensField, contextField);
      secModel.append(bodyModel);
      stepModel.append(secModel);

      const stepStudio = new FakeDomNode('div', 'connection-step');
      const secStudio = new FakeDomNode('details', 'connection-section');
      const bodyStudio = new FakeDomNode('div', 'foldbody');
      const root = new FakeDomNode('div');
      bodyStudio.append(root);
      secStudio.append(bodyStudio);
      stepStudio.append(secStudio);
      flow.append(stepModel, stepStudio);

      const panel = fixture(true);
      panel.host.save('fixture', {
        ...panel.current(),
        multimodal: true,
        spec: { model: 'gemini-4-neon', thinking: true, reasoningEffort: 'medium' },
      });

      const ui = {
        h: (tag: string, cls?: string, text?: string) => new FakeDomNode(tag, cls ?? '', text ?? ''),
        button: (label: string, opts?: { onClick?: () => void }) => {
          const btn = new FakeDomNode('button', 'btn', label);
          if (opts?.onClick) btn.addEventListener('click', () => opts.onClick!());
          return btn;
        },
        msgline: (text?: string) => new FakeDomNode('div', 'msgline', text ?? ''),
        checkbox: (label: string, opts?: { checked?: boolean; disabled?: boolean; onChange?: (v: boolean) => void }) => {
          const el = new FakeDomNode('label', 'check');
          const input = new FakeDomNode('input');
          input.type = 'checkbox';
          input.checked = Boolean(opts?.checked);
          input.disabled = Boolean(opts?.disabled);
          if (opts?.onChange) input.addEventListener('change', () => opts.onChange!(input.checked));
          el.append(input, new FakeDomNode('span', '', label));
          return { el, input, get checked() { return input.checked; }, setChecked(v: boolean) { input.checked = v; } };
        },
      };

      const invokeSpy = vi.fn((method: string, args?: unknown[]) =>
        panel.contribution.invoke!('model-studio', method, args ?? [{ name: 'fixture' }]),
      );

      await modelStudioPanel.mount({
        root,
        ui,
        language: 'zh',
        scope: { instance: 'fixture' },
        signal: controller.signal,
        invoke: invokeSpy,
        refresh: async () => {},
        own: () => {},
        interval: () => ({ dispose: () => {} }),
      });

      // 1. Only the host Yes/No image row is hidden & tagged; reasoning and serviceTier stay visible.
      expect(hostImage.row.hidden).toBe(true);
      expect(hostImage.row.dataset.geapHostImage).toBe('1');
      expect(reasoning.row.hidden).toBe(false);
      expect(tier.row.hidden).toBe(false);

      // 1b. Host reasoning <select> is annotated with current model's default & unsupported levels; card 3 omits redundant tier row.
      const rOpt = (val: string) => reasoning.sel.children.find(o => o.value === val)!;
      expect(rOpt('default').textContent).toBe('上游默认（当前为 HIGH）');
      expect(rOpt('minimal').disabled).toBe(true);
      expect(rOpt('minimal').hidden).toBe(true);
      expect(rOpt('xhigh').disabled).toBe(false);
      expect(rOpt('xhigh').hidden).toBe(false);
      expect(root.querySelector('.un-geap-tiers-row')?.textContent).toBe('');
      // No technical MIME fold inside studio; neon supports Office docs while argon switches to PDF / TXT
      const checkLabels = () => root.querySelectorAll('.un-geap-check-option').map(el => el.children.map(c => c.textContent).join(''));
      expect(root.querySelector('.un-geap-fold')).toBeNull();
      expect(checkLabels()).toContain('文档（PDF / TXT / Office）');

      // 1c. Switching to gemini-4-argon while xhigh is selected keeps xhigh visible (disabled + labeled) and re-labels default cleanly without double suffix.
      reasoning.sel.value = 'xhigh';
      panel.host.save('fixture', {
        ...panel.current(),
        spec: { model: 'gemini-4-argon', thinking: true, reasoningEffort: 'xhigh' },
      });
      hostModelInput.value = 'gemini-4-argon';
      hostModelInput.dispatchEvent(new Event('change'));
      await new Promise(resolve => setTimeout(resolve, 15));
      expect(rOpt('default').textContent).toBe('上游默认（当前为 MEDIUM）');
      expect(rOpt('xhigh').disabled).toBe(true);
      expect(rOpt('xhigh').hidden).toBe(false);
      expect(rOpt('xhigh').textContent).toBe('极高 · XHIGH（当前模型不支持）');
      expect(rOpt('minimal').hidden).toBe(true);
      expect(checkLabels()).toContain('文档（PDF / TXT）');
      expect(checkLabels().join(' ')).not.toContain('Office');

      // Restore gemini-4-neon for subsequent assertions
      reasoning.sel.value = 'medium';
      panel.host.save('fixture', {
        ...panel.current(),
        spec: { model: 'gemini-4-neon', thinking: true, reasoningEffort: 'medium' },
      });
      hostModelInput.value = 'gemini-4-neon';
      hostModelInput.dispatchEvent(new Event('change'));
      await new Promise(resolve => setTimeout(resolve, 15));

      // 2. Numeric overrides folded into .un-geap-host-advanced drawer even without legacy checkbox switch.
      const adv = bodyModel.querySelector('.un-geap-host-advanced');
      expect(adv).toBeTruthy();
      expect(adv!.querySelectorAll('input[type="number"]')).toHaveLength(3);

      // 3. Toggling Image OFF in Model Studio updates host <select> to "false" & persists to draft, using native checkboxes (no role="switch").
      const imageCheckbox = root.querySelectorAll('input[type="checkbox"]').find(el => el.dataset.kind === 'image')!;
      expect(imageCheckbox).toBeTruthy();
      expect(imageCheckbox.getAttribute('role')).toBeNull();
      expect(imageCheckbox.checked).toBe(true);
      imageCheckbox.checked = false;
      imageCheckbox.dispatchEvent(new Event('change'));
      await new Promise(resolve => setTimeout(resolve, 15));

      expect(hostImage.sel.value).toBe('false');
      expect(imageEvents).toEqual(['false']);
      expect(panel.current().multimodal).toBe(false);

      // 4. Legacy <= v0.2.28 host DOM (checkbox .connection-switch + .rowbar.connection-test) remains fully supported.
      const legacyFlow = new FakeDomNode('div', 'connection-flow');
      const legacyStepModel = new FakeDomNode('div', 'connection-step');
      const legacySecModel = new FakeDomNode('details', 'connection-section');
      const legacyBodyModel = new FakeDomNode('div', 'foldbody');
      const legacyModelField = new FakeDomNode('div', 'connection-field');
      const legacyModelInput = new FakeDomNode('input', 'field');
      legacyModelInput.type = 'text';
      legacyModelInput.value = 'gemini-4-neon';
      legacyModelField.append(legacyModelInput);
      const legacyFetchRow = new FakeDomNode('div', 'rowbar connection-test');
      const legacyToggleRow = new FakeDomNode('label', 'fieldrow connection-toggle');
      const legacySwitch = new FakeDomNode('input', 'connection-switch');
      legacySwitch.type = 'checkbox';
      legacySwitch.checked = false;
      legacyToggleRow.append(new FakeDomNode('span', 'fieldlabel', '接受图片'), legacySwitch);
      legacyBodyModel.append(legacyModelField, legacyFetchRow, legacyToggleRow);
      legacySecModel.append(legacyBodyModel);
      legacyStepModel.append(legacySecModel);
      const legacyStepStudio = new FakeDomNode('div', 'connection-step');
      const legacySecStudio = new FakeDomNode('details', 'connection-section');
      const legacyRoot = new FakeDomNode('div', 'foldbody');
      legacySecStudio.append(legacyRoot);
      legacyStepStudio.append(legacySecStudio);
      legacyFlow.append(legacyStepModel, legacyStepStudio);

      panel.host.save('fixture', { ...panel.current(), multimodal: true });
      await modelStudioPanel.mount({
        root: legacyRoot,
        ui,
        language: 'zh',
        scope: { instance: 'fixture' },
        signal: controller.signal,
        invoke: invokeSpy,
        refresh: async () => {},
        own: () => {},
        interval: () => ({ dispose: () => {} }),
      });
      expect(legacyToggleRow.hidden).toBe(true);
      expect(legacyToggleRow.dataset.geapHostImage).toBe('1');
      expect(legacyBodyModel.children[0]).toBe(legacyFetchRow);
      expect(legacySwitch.checked).toBe(true);

      // 5. Cortico 0.2.22+ / 0.3.0 native layout mode: model step has no multimodal control or numeric fields ->
      //    zero DOM mutation on host section while still binding 0ms listeners and pausing polling when document.hidden.
      const layoutFlow = new FakeDomNode('div', 'connection-flow');
      const layoutStepModel = new FakeDomNode('div', 'connection-step');
      const layoutSecModel = new FakeDomNode('details', 'connection-section');
      const layoutBodyModel = new FakeDomNode('div', 'foldbody');
      const layoutModelField = new FakeDomNode('div', 'connection-field connection-model-row');
      const layoutModelInput = new FakeDomNode('input', 'field');
      layoutModelInput.type = 'text';
      layoutModelInput.value = 'gemini-4-neon';
      layoutModelField.append(layoutModelInput);
      const layoutReasoning = makeSelectRow('推理强度', [
        ['default', '上游默认'],
        ['minimal', '极低 · MINIMAL'],
        ['medium', '中 · MEDIUM'],
        ['high', '高 · HIGH'],
      ], 'medium');
      layoutBodyModel.append(layoutModelField, layoutReasoning.row);
      layoutSecModel.append(layoutBodyModel);
      layoutStepModel.append(layoutSecModel);
      const layoutStepStudio = new FakeDomNode('div', 'connection-step');
      const layoutSecStudio = new FakeDomNode('details', 'connection-section');
      const layoutRoot = new FakeDomNode('div', 'foldbody');
      layoutSecStudio.append(layoutRoot);
      layoutStepStudio.append(layoutSecStudio);
      layoutFlow.append(layoutStepModel, layoutStepStudio);

      let studioPoll: (() => void) | undefined;
      const layoutInvoke = vi.fn((method: string, args?: unknown[]) =>
        panel.contribution.invoke!('model-studio', method, args ?? [{ name: 'fixture' }]),
      );
      let hidden = true;
      const docListeners = new Map<string, Array<() => void>>();
      vi.stubGlobal('document', {
        body: null,
        activeElement: null,
        get hidden() { return hidden; },
        addEventListener: (ev: string, fn: () => void) => {
          const list = docListeners.get(ev) ?? [];
          list.push(fn);
          docListeners.set(ev, list);
        },
        createElementNS: (_ns: string, tag: string) => new FakeDomNode(tag),
        createTextNode: (text: string) => new FakeDomNode('#text', '', text),
      });

      await modelStudioPanel.mount({
        root: layoutRoot,
        ui,
        language: 'zh',
        scope: { instance: 'fixture' },
        signal: controller.signal,
        invoke: layoutInvoke,
        refresh: async () => {},
        own: () => {},
        interval: (fn: () => void) => { studioPoll = fn; return { dispose: () => {} }; },
      });
      // No .un-geap-host-advanced wrapper or host-image hiding applied in layout mode, while reasoning options still sync cleanly.
      expect(layoutBodyModel.querySelector('.un-geap-host-advanced')).toBeNull();
      expect(layoutReasoning.row.hidden).toBe(false);
      expect(layoutReasoning.sel.children.find(o => o.value === 'default')?.textContent).toBe('上游默认（当前为 HIGH）');
      expect(layoutReasoning.sel.children.find(o => o.value === 'minimal')?.disabled).toBe(true);
      // Hidden document skips interval polls completely; returning visible triggers immediate refresh.
      const callsBeforeHidden = layoutInvoke.mock.calls.length;
      for (let i = 0; i < 6; i++) studioPoll?.();
      expect(layoutInvoke.mock.calls.length).toBe(callsBeforeHidden);
      hidden = false;
      for (const fn of docListeners.get('visibilitychange') ?? []) fn();
      await new Promise(resolve => setTimeout(resolve, 15));
      expect(layoutInvoke.mock.calls.length).toBeGreaterThan(callsBeforeHidden);
    } finally {
      controller.abort();
      vi.unstubAllGlobals();
    }
  });

  it('declares Cortico 0.2.22+ / 0.3.0 webUi().layout groups cleanly and localizes validateEntry messages', () => {
    const zhUi = GEMINI_ENTERPRISE.webUi({ language: 'zh', entries: () => [], instance: () => ({} as never), save: () => {} });
    const enUi = GEMINI_ENTERPRISE.webUi({ language: 'en', entries: () => [], instance: () => ({} as never), save: () => {} });
    expect(zhUi.layout?.map(g => g.id)).toEqual(['google', 'model', 'model-studio', 'advanced', 'balance']);
    expect(zhUi.layout?.find(g => g.id === 'model')?.items).toEqual([
      { field: 'model' }, { field: 'reasoning' }, { field: 'serviceTier' },
    ]);
    expect(zhUi.layout?.find(g => g.id === 'advanced')).toMatchObject({
      defaultOpen: false,
      items: [{ field: 'temperature' }, { field: 'maxTokens' }, { field: 'contextWindow' }],
    });
    expect(zhUi.layout?.find(g => g.id === 'balance')).toMatchObject({
      defaultOpen: false,
      items: [{ panel: 'balance' }],
    });
    expect(zhUi.panels?.find(p => p.id === 'balance')?.defaultOpen).toBe(false);
    expect(enUi.layout?.find(g => g.id === 'advanced')?.title).toBe('Advanced generation parameters');
    expect(zhUi.layout?.find(g => g.id === 'advanced')?.title).toBe('高级生成参数');

    const badBoolean = { kind: 'gemini-enterprise', baseUrl: 'https://aiplatform.googleapis.com', options: { failoverOn429: 'yes' } } as unknown as LLMProviderEntry;
    expect(() => GEMINI_ENTERPRISE.validateEntry(badBoolean, 'en')).toThrow('failoverOn429 must be a boolean.');
    expect(() => GEMINI_ENTERPRISE.validateEntry(badBoolean, 'zh')).toThrow('failoverOn429 必须是布尔值。');
    const badFallback = { kind: 'gemini-enterprise', baseUrl: 'https://aiplatform.googleapis.com', options: { fallbackModel: 'bad/path' } } as unknown as LLMProviderEntry;
    expect(() => GEMINI_ENTERPRISE.validateEntry(badFallback, 'en')).toThrow('Backup model ID');
  });

  it('persists verified project readiness across PlatformControl reloads and clears it on project switch or logout', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'geap-readiness-'));
    try {
      let entry: LLMProviderEntry = {
        kind: 'gemini-enterprise',
        baseUrl: 'https://aiplatform.googleapis.com',
        spec: { model: DECLARATIONS[0].id, thinking: false },
        options: { project: 'proj-alpha' },
      };
      const mkControl = () => {
        const ctrl = new PlatformControl({ stateDir: dir } as any);
        vi.spyOn(ctrl.auth, 'status').mockReturnValue({
          configured: true,
          signedIn: true,
          pending: false,
          storage: 'system',
          session: 'sess-alpha',
          managedClient: true,
          customClient: false,
        });
        return ctrl;
      };
      let activeControl = mkControl();
      vi.spyOn(activeControl.cloud, 'check').mockResolvedValue({
        billingEnabled: true,
        apiEnabled: true,
        monitoring: 'disabled',
      });
      const respond = vi.fn(async () => ({ attempts: [{ status: 200, serviceTier: 'standard' }] }));
      const host = {
        language: 'zh',
        editing: false,
        entries: () => [{ name: 'fixture', entry }],
        save: (_name: string, value: LLMProviderEntry) => { entry = value; },
        instance: () => ({ client: { respond: respond as never }, control: activeControl }),
      } satisfies ProviderWebUiHost;
      const page = platformWebUi(host);

      // Before check, readiness is null
      const before = await page.invoke!('google', 'status', [{ name: 'fixture' }]) as { readiness: unknown };
      expect(before.readiness).toBeNull();

      // After check-project, readiness persists to disk and survives a fresh PlatformControl instance
      await page.invoke!('google', 'check-project', [{ name: 'fixture', project: 'proj-alpha' }]);
      activeControl = mkControl();
      const reloaded = await page.invoke!('google', 'status', [{ name: 'fixture' }]) as {
        readiness: { project: string; billingEnabled: boolean; apiEnabled: boolean } | null;
      };
      expect(reloaded.readiness).toMatchObject({ project: 'proj-alpha', billingEnabled: true, apiEnabled: true });

      // Switching project clears readiness immediately
      await page.invoke!('google', 'select-project', [{ name: 'fixture', project: 'proj-beta', location: 'global' }]);
      const afterSwitch = await page.invoke!('google', 'status', [{ name: 'fixture' }]) as { readiness: unknown };
      expect(afterSwitch.readiness).toBeNull();

      // test-connection also persists readiness for the active project across reloads
      await page.invoke!('google', 'test-connection', [{ name: 'fixture' }]);
      activeControl = mkControl();
      const afterTest = await page.invoke!('google', 'status', [{ name: 'fixture' }]) as {
        readiness: { project: string; billingEnabled: boolean; apiEnabled: boolean; testedModel?: string } | null;
      };
      expect(afterTest.readiness).toMatchObject({
        project: 'proj-beta',
        billingEnabled: true,
        apiEnabled: true,
        testedModel: DECLARATIONS[0].id,
      });

      // logout clears readiness cleanly
      vi.spyOn(activeControl.auth, 'logout').mockReturnValue({
        configured: true, signedIn: false, pending: false, storage: 'system', managedClient: true, customClient: false,
      });
      await page.invoke!('google', 'logout', [{ name: 'fixture' }]);
      expect(activeControl.readinessFor('proj-beta')).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('googlePanel omits redundant onboarding chrome, masks email, hides duplicate verified badges, hydrates readiness across remounts, guards drafts, and expands 429 fold on throttle', async () => {
    class MiniNode {
      readonly tagName: string;
      children: MiniNode[] = [];
      parent: MiniNode | null = null;
      attrs = new Map<string, string>();
      dataset: Record<string, string> = {};
      style: Record<string, string> = {};
      listeners = new Map<string, Array<(ev: unknown) => void>>();
      hidden = false;
      disabled = false;
      checked = false;
      open = false;
      value = '';
      type = '';
      href = '';
      id = '';
      private _text = '';
      private classes = new Set<string>();
      readonly classList = {
        add: (...names: string[]) => { for (const n of names) for (const p of n.split(/\s+/)) if (p) this.classes.add(p); },
        remove: (...names: string[]) => { for (const n of names) for (const p of n.split(/\s+/)) if (p) this.classes.delete(p); },
        toggle: (name: string, force?: boolean) => {
          const next = force ?? !this.classes.has(name);
          if (next) this.classes.add(name); else this.classes.delete(name);
          return next;
        },
        contains: (name: string) => this.classes.has(name),
      };

      constructor(tag: string, cls = '', text = '') {
        this.tagName = tag.toLowerCase();
        if (cls) this.classList.add(cls);
        if (text) this._text = text;
      }

      get parentElement(): MiniNode | null { return this.parent; }
      get firstChild(): MiniNode | null { return this.children[0] ?? null; }
      get nodeType(): number { return this.tagName === '#text' ? 3 : 1; }
      get childElementCount(): number { return this.children.filter(c => c.tagName !== '#text').length; }
      get options(): MiniNode[] { return this.children.filter(c => c.tagName === 'option'); }
      get text(): string { return this.textContent; }
      set text(v: string) { this.textContent = v; }
      closest(): MiniNode | null { return null; }
      querySelector(): MiniNode | null { return null; }
      get textContent(): string {
        if (this.children.length === 0) return this._text;
        return this._text + this.children.map(c => c.textContent).join('');
      }
      set textContent(v: string) {
        this._text = String(v ?? '');
        this.children = [];
      }

      setAttribute(k: string, v: string) {
        if (k === 'class') { this.classes.clear(); this.classList.add(v); }
        else if (k === 'id') this.id = v;
        else this.attrs.set(k, v);
      }
      getAttribute(k: string) {
        if (k === 'id') return this.id || null;
        return this.attrs.get(k) ?? null;
      }
      hasAttribute(k: string) { return k === 'href' ? Boolean(this.href) : this.attrs.has(k); }
      removeAttribute(k: string) { if (k === 'href') this.href = ''; else this.attrs.delete(k); }

      append(...nodes: Array<MiniNode | string>) {
        for (const n of nodes) {
          const child = typeof n === 'string' ? new MiniNode('#text', '', n) : n;
          if (child.parent) child.parent.children = child.parent.children.filter(c => c !== child);
          child.parent = this;
          this.children.push(child);
        }
      }
      appendChild(n: MiniNode) { this.append(n); return n; }
      prepend(...nodes: Array<MiniNode | string>) {
        for (let i = nodes.length - 1; i >= 0; i--) {
          const n = nodes[i];
          const child = typeof n === 'string' ? new MiniNode('#text', '', n) : n;
          if (child.parent) child.parent.children = child.parent.children.filter(c => c !== child);
          child.parent = this;
          this.children.unshift(child);
        }
      }
      replaceChildren(...nodes: Array<MiniNode | string>) {
        for (const c of this.children) c.parent = null;
        this.children = [];
        this._text = '';
        this.append(...nodes);
      }
      addEventListener(type: string, fn: (ev: unknown) => void) {
        const list = this.listeners.get(type) ?? [];
        list.push(fn);
        this.listeners.set(type, list);
      }
      dispatchEvent(ev: { type: string }) {
        for (const fn of [...(this.listeners.get(ev.type) ?? [])]) fn(ev);
        return true;
      }
      click() { this.dispatchEvent({ type: 'click' }); }
      all(acc: MiniNode[] = []): MiniNode[] {
        for (const c of this.children) { acc.push(c); c.all(acc); }
        return acc;
      }
      find(pred: (n: MiniNode) => boolean): MiniNode | undefined { return this.all().find(pred); }
      findAll(pred: (n: MiniNode) => boolean): MiniNode[] { return this.all().filter(pred); }
      querySelectorAll(sel: string): MiniNode[] {
        const m = /^\.([a-z0-9_-]+)$/i.exec(sel.trim());
        if (m) return this.findAll(n => n.classList.contains(m[1]));
        if (sel.includes('input[type="checkbox"]')) return this.findAll(n => n.tagName === 'input' && n.type === 'checkbox');
        return [];
      }
    }

    const docBody = new MiniNode('body');
    vi.stubGlobal('Option', class FakeOption extends MiniNode {
      constructor(text = '', value = '') {
        super('option', '', text);
        this.value = value;
      }
    });
    vi.stubGlobal('Node', class FakeNode { static readonly TEXT_NODE = 3; });
    vi.stubGlobal('window', { open: vi.fn() });
    vi.stubGlobal('document', {
      body: docBody,
      activeElement: docBody,
      hidden: false,
      addEventListener: () => {},
      querySelectorAll: () => [],
      createElement: (tag: string) => new MiniNode(tag),
      createElementNS: (_ns: string, tag: string) => new MiniNode(tag),
      createTextNode: (text: string) => new MiniNode('#text', '', text),
    });

    const controller = new AbortController();
    try {
      const clientUrl = new URL('../src/webui/client.ts', import.meta.url).href;
      const bundle = (await import(clientUrl) as {
        default: { panels: { google: { mount: (ctx: unknown) => Promise<void> } } };
      }).default;
      const root = new MiniNode('div');
      const statusState: {
        saved: boolean;
        configured: boolean;
        signedIn: boolean;
        session: string;
        storage: 'system';
        email: string;
        pending: boolean;
        busy: boolean;
        progress: string;
        project: string;
        readiness: { project: string; billingEnabled: boolean | null; apiEnabled: boolean | null; monitoring: string; verifiedAt: number } | null;
        location: string;
        serviceTier: string;
        failoverOn429: boolean;
        failoverLocations: string[];
        escalatePriorityOn429: boolean;
        fallbackModelOn429: boolean;
        fallbackModel: string;
        model: string;
        declaredModels: string[];
        defaultFallbackModel: string;
      } = {
        saved: true,
        configured: true,
        signedIn: true,
        session: 'sess-1',
        storage: 'system',
        email: 'demo@example.com',
        pending: false,
        busy: false,
        progress: '',
        project: 'demo-proj-a',
        readiness: null,
        location: 'global',
        serviceTier: 'standard',
        failoverOn429: false,
        failoverLocations: [] as string[],
        escalatePriorityOn429: false,
        fallbackModelOn429: false,
        fallbackModel: '',
        model: 'gemini-3.8-pro',
        declaredModels: ['gemini-3.8-pro', 'gemini-3.8-flash'],
        defaultFallbackModel: 'gemini-3.8-flash',
      };
      let checkMode: 'api-off' | 'ready' | 'timeout' = 'api-off';

      const ui = {
        h: (tag: string, cls = '', text = '') => new MiniNode(tag, cls, text),
        placeholder: (text: string) => new MiniNode('div', 'placeholder', text),
        msgline: () => new MiniNode('div', 'msgline'),
        rowbar: () => new MiniNode('div', 'rowbar'),
        field: (label: string, ctrl: MiniNode) => {
          const wrap = new MiniNode('div', 'field');
          wrap.append(new MiniNode('label', '', label), ctrl);
          return wrap;
        },
        input: (opts?: { cls?: string; placeholder?: string }) => {
          const el = new MiniNode('input', opts?.cls ?? '');
          el.type = 'text';
          return el;
        },
        textarea: (opts?: { cls?: string }) => new MiniNode('textarea', opts?.cls ?? ''),
        select: (opts?: { value?: string; options?: Array<{ value: string; label: string }> }) => {
          const sel = new MiniNode('select');
          for (const opt of opts?.options ?? []) {
            const o = new MiniNode('option', '', opt.label);
            o.value = opt.value;
            sel.append(o);
          }
          if (opts?.value) sel.value = opts.value;
          return sel;
        },
        button: (label: string, opts?: { onClick?: () => void }) => {
          const btn = new MiniNode('button', 'btn', label);
          if (opts?.onClick) btn.addEventListener('click', () => opts.onClick?.());
          return btn;
        },
        checkbox: (label: string, opts?: { checked?: boolean; disabled?: boolean; onChange?: (v: boolean) => void }) => {
          const wrap = new MiniNode('label', 'check');
          const input = new MiniNode('input');
          input.type = 'checkbox';
          input.checked = Boolean(opts?.checked);
          input.disabled = Boolean(opts?.disabled);
          input.addEventListener('change', () => opts?.onChange?.(input.checked));
          wrap.append(input, label);
          return { el: wrap, input, get checked() { return input.checked; }, setChecked(v: boolean) { input.checked = v; } };
        },
        confirm: async () => true,
      };

      const invoke = vi.fn(async (method: string, args?: Array<Record<string, unknown>>) => {
        if (method === 'status') return { ...statusState };
        if (method === 'login') {
          statusState.pending = true;
          return { url: 'https://accounts.google.com/o/oauth2/v2/auth?state=test' };
        }
        if (method === 'cancel-login') {
          statusState.pending = false;
          return { ...statusState };
        }
        if (method === 'logout') {
          statusState.signedIn = false;
          statusState.email = '';
          statusState.session = '';
          statusState.pending = false;
          statusState.project = '';
          statusState.readiness = null;
          return { ...statusState };
        }
        if (method === 'check-project') {
          if (checkMode === 'timeout') throw new Error('ETIMEDOUT');
          const result = checkMode === 'ready'
            ? { billingEnabled: true, apiEnabled: true, monitoring: 'disabled' }
            : { billingEnabled: true, apiEnabled: false, monitoring: 'disabled' };
          statusState.readiness = { project: statusState.project, ...result, verifiedAt: Date.now() };
          return result;
        }
        if (method === 'select-project') {
          const nextProj = String(args?.[0]?.project ?? statusState.project);
          if (nextProj !== statusState.project) statusState.readiness = null;
          statusState.project = nextProj;
          return { project: statusState.project, location: statusState.location };
        }
        if (method === 'diagnose-429') {
          return {
            model: statusState.model,
            primaryLocation: 'global',
            requestedServiceTier: 'standard',
            probes: [{ model: statusState.model, location: 'global', ok: false, status: 429, elapsedMs: 800, serviceTier: null }],
            controlProbe: { model: 'gemini-3.8-flash', location: 'global', ok: true, status: 200, elapsedMs: 500, serviceTier: 'standard' },
            hints: ['control-model-healthy'],
          };
        }
        return {};
      });

      const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
      const ctx = {
        ui,
        root,
        signal: controller.signal,
        language: 'zh',
        scope: { instance: 'test-bridge' },
        invoke,
        refresh: async () => {},
        own: () => {},
        interval: () => {},
      };

      await bundle.panels.google.mount(ctx as never);

      // 1. No top onboarding bar or progress trail; email is masked without redundant signed-in pill; routing fold uses plain summary text
      expect(root.find(n => n.classList.contains('un-geap-status-bar'))).toBeUndefined();
      expect(root.find(n => n.classList.contains('un-geap-trail'))).toBeUndefined();
      const cards = root.findAll(n => n.classList.contains('un-geap-card'));
      expect(cards).toHaveLength(3);
      const [authCard, projectCard, setupCard] = cards;
      expect(authCard.classList.contains('is-ready')).toBe(true);
      expect(authCard.find(n => n.classList.contains('un-geap-email-plain'))?.textContent).toBe('de***@example.com');
      expect(authCard.textContent).not.toContain('demo@example.com');
      expect(authCard.textContent).not.toContain('已登录');
      expect(projectCard.classList.contains('is-ready')).toBe(false);
      const routingFold = root.find(n => n.classList.contains('un-geap-routing-fold'))!;
      expect(routingFold.open).toBe(false);
      const foldSummary = routingFold.find(n => n.classList.contains('un-geap-fold-summary-text'))!;
      expect(foldSummary.textContent).toBe('global · 仅单区');
      expect(routingFold.textContent).not.toContain('(+10%)');

      // 2. Check project (API off): inline check renders inside projectCard, NOT green, bottom msgline stays empty
      const checkBtn = projectCard.find(n => n.tagName === 'button' && n.textContent === '检查开通状态')!;
      checkBtn.click();
      await flush();
      const inlineCheck = projectCard.find(n => n.classList.contains('un-geap-inline-check'))!;
      const checkOkNote = projectCard.find(n => n.classList.contains('un-geap-check-note'))!;
      const bottomMsg = root.find(n => n.classList.contains('msgline'))!;
      expect(inlineCheck.hidden).toBe(false);
      expect(checkOkNote.hidden).toBe(true);
      expect(inlineCheck.textContent).toContain('未启用');
      expect(inlineCheck.textContent).toContain('立即关联计费并启用');
      expect(bottomMsg.textContent).toBe('');
      expect(projectCard.classList.contains('is-ready')).toBe(false);

      // 3. Check project (billing + API enabled): projectCard & setupCard turn green, header badges stay clean, heavy banner stays hidden
      checkMode = 'ready';
      checkBtn.click();
      await flush();
      expect(projectCard.classList.contains('is-ready')).toBe(true);
      expect(setupCard.classList.contains('is-ready')).toBe(true);
      const projectBadges = projectCard.find(n => n.classList.contains('un-geap-badges'))!;
      expect(projectBadges.children).toHaveLength(0);
      expect(inlineCheck.hidden).toBe(true);
      expect(checkOkNote.hidden).toBe(false);
      expect(checkOkNote.textContent).toContain('已核实');

      // 3b. Simulating F5 page refresh / remount hydrates persisted readiness so all 3 cards remain green without re-checking
      const freshRoot = new MiniNode('div');
      await bundle.panels.google.mount({ ...ctx, root: freshRoot } as never);
      const freshCards = freshRoot.findAll(n => n.classList.contains('un-geap-card'));
      expect(freshCards.every(c => c.classList.contains('is-ready'))).toBe(true);
      expect(freshCards[1].find(n => n.classList.contains('un-geap-badges'))!.children).toHaveLength(0);
      expect(freshCards[1].find(n => n.classList.contains('un-geap-inline-check'))!.hidden).toBe(true);
      expect(freshCards[1].find(n => n.classList.contains('un-geap-check-note'))!.hidden).toBe(true);

      // 4. Editing manual project ID shows unapplied draft warning and revert restores active project cleanly
      const projInput = projectCard.find(n => n.tagName === 'input' && n.type === 'text')!;
      projInput.value = 'demo-proj-b';
      projInput.dispatchEvent({ type: 'input' });
      expect(projectCard.classList.contains('is-warn')).toBe(true);
      expect(projectCard.textContent).toContain('未应用草稿');
      const revertBtn = projectCard.find(n => n.tagName === 'button' && n.textContent === '还原已生效项目')!;
      expect(revertBtn.hidden).toBe(false);
      revertBtn.click();
      expect(projInput.value).toBe('demo-proj-a');
      expect(projectCard.classList.contains('is-ready')).toBe(true);

      // 5. Applying a new project invalidates previous check result immediately
      projInput.value = 'demo-proj-b';
      projInput.dispatchEvent({ type: 'input' });
      const useBtn = projectCard.find(n => n.tagName === 'button' && n.textContent === '使用此项目')!;
      useBtn.click();
      await flush();
      expect(projectCard.classList.contains('is-ready')).toBe(false);
      expect(inlineCheck.hidden).toBe(true);

      // 6. Check timeout shows unverified warn box instead of falsely reporting disabled
      checkMode = 'timeout';
      checkBtn.click();
      await flush();
      expect(inlineCheck.hidden).toBe(false);
      expect(inlineCheck.dataset.tone).toBe('warn');
      expect(inlineCheck.textContent).toContain('未能核实');

      // 7. Running 429 diagnosis with throttling automatically expands routingFold
      const diagBtn = root.find(n => n.tagName === 'button' && n.textContent === '429 路由诊断')!;
      diagBtn.click();
      await flush();
      expect(routingFold.open).toBe(true);

      // 8. Expanding Card 1 shows "切换 Google 账号" without duplicate "本机凭据已加密。"; starting pending login switches Card 1 to amber pending and hides old email
      const manageBtn = authCard.find(n => n.tagName === 'button' && n.textContent === '切换或退出')!;
      manageBtn.click();
      expect(authCard.find(n => n.classList.contains('un-geap-storage-notice'))!.hidden).toBe(true);
      const switchBtn = authCard.find(n => n.tagName === 'button' && n.textContent === '切换 Google 账号')!;
      expect(switchBtn).toBeDefined();
      switchBtn.click();
      await flush();
      expect(authCard.classList.contains('is-pending')).toBe(true);
      expect(authCard.classList.contains('is-ready')).toBe(false);
      expect(authCard.find(n => n.classList.contains('un-geap-step'))!.textContent).toBe('1');
      expect(authCard.find(n => n.classList.contains('un-geap-email-plain'))).toBeUndefined();
      expect(authCard.textContent).toContain('等待授权');

      // 9. Signing out locally clears old email immediately and switches Cards 2 & 3 back to dashed later state
      const logoutBtn = authCard.find(n => n.tagName === 'button' && n.textContent === '本机退出')!;
      logoutBtn.click();
      await flush();
      expect(authCard.classList.contains('is-ready')).toBe(false);
      expect(authCard.classList.contains('is-pending')).toBe(false);
      expect(authCard.classList.contains('is-active')).toBe(true);
      expect(authCard.find(n => n.classList.contains('un-geap-email-plain'))).toBeUndefined();
      expect(authCard.textContent).toContain('未登录');
      expect(projectCard.classList.contains('is-later')).toBe(true);
      expect(setupCard.classList.contains('is-later')).toBe(true);

      // 10. Unified model-studio panel renders quiet mono reasoning tiers (zero pill badges) and no decorative star icon
      const studioRoot = new MiniNode('div');
      const studioStatePayload = {
        model: 'gemini-4-argon',
        inputMode: 'verified',
        declaration: { source: 'https://docs.cloud.google.com/vertex-ai/generative-ai/docs/models/gemini', checkedAt: '2026-12-25' },
        thinking: { levels: ['minimal', 'low', 'medium', 'high'], defaultLevel: 'medium' },
        inputs: [
          { kind: 'image', available: true, enabled: true, mimes: ['image/png'] },
          { kind: 'audio', available: true, enabled: false, mimes: ['audio/mp3'] },
          { kind: 'video', available: false, enabled: false, mimes: [] },
          { kind: 'file', available: true, enabled: true, mimes: ['application/pdf'] },
        ],
        pricing: {
          status: 'available',
          model: 'gemini-4-argon',
          location: 'global',
          serviceTier: 'standard',
          rates: { input: 0.3, output: 2.5, cachedInput: 0.03 },
          multipliers: { region: 1, serviceTier: 1, combined: 1 },
          pricingOrigin: 'live',
          checkedAt: '2027-01-01',
          source: 'https://cloud.google.com/vertex-ai/generative-ai/pricing',
          customPricing: false,
          strategyRates: {
            regionalFailover: { input: 4.4, output: 22, cachedInput: 0.22 },
            backupModel: { model: 'gemini-4-hydrogen', rates: { input: 1.5, output: 7.5, cachedInput: 0.075 } },
          },
          liveStatus: { active: true, checkedAt: '2027-01-01', fetchedAt: Date.now(), count: 20 },
        },
      };
      const studioInvoke = vi.fn(async (method: string) => {
        if (method === 'studio-state') return studioStatePayload;
        if (method === 'refresh-pricing') {
          return { refresh: { live: true, modelCount: 20 }, state: studioStatePayload };
        }
        return {};
      });
      await (bundle as unknown as { panels: { 'model-studio': { mount: (c: unknown) => Promise<void> }; balance: { mount: (c: unknown) => Promise<void> } } })
        .panels['model-studio'].mount({ ...ctx, root: studioRoot, invoke: studioInvoke } as never);
      const studioTitle = studioRoot.find(n => n.classList.contains('un-geap-studio-title'))!;
      expect(studioTitle.textContent).toBe('gemini-4-argon');
      expect(studioTitle.find(n => n.tagName === 'svg')).toBeUndefined();
      // Top-right spec header omits static declaration checkedAt date (avoids clashing with live pricing date below)
      const studioHead = studioRoot.find(n => n.classList.contains('un-geap-studio-head'))!;
      expect(studioHead.textContent).not.toContain('2026-12-25');
      // Clicking refresh prices shows concise status right beside the refresh button without mentioning total catalog count
      const refreshBtn = studioRoot.find(n => n.tagName === 'button' && n.textContent === '刷新价格')!;
      refreshBtn.click();
      await flush();
      const refreshStatusEl = studioRoot.find(n => n.classList.contains('un-geap-refresh-status'))!;
      expect(refreshStatusEl.parentElement).toBe(refreshBtn.parentElement);
      expect(refreshStatusEl.textContent).toBe('报价已更新');
      expect(refreshStatusEl.classList.contains('is-ok')).toBe(true);
      // Native form checkbox group (zero role="switch"), no technical MIME fold, inline PDF / TXT hint, full pricing labels + info tip
      const studioChecks = studioRoot.find(n => n.classList.contains('un-geap-check-row'))!.findAll(n => n.tagName === 'input' && n.type === 'checkbox');
      expect(studioChecks).toHaveLength(4);
      expect(studioChecks.every(c => c.getAttribute('role') === null)).toBe(true);
      expect(studioRoot.find(n => n.classList.contains('un-geap-fold'))).toBeUndefined();
      expect(studioRoot.textContent).toContain('文档（PDF / TXT）');
      expect(studioRoot.find(n => n.classList.contains('un-geap-tip-btn'))).toBeDefined();
      // Pricing scenarios merge cleanly into in-place tabs above the 3-column grid (no cramped strategy rows)
      expect(studioRoot.find(n => n.classList.contains('un-geap-strategy-list'))).toBeUndefined();
      const priceTabsEl = studioRoot.find(n => n.classList.contains('un-geap-price-tabs'))!;
      expect(priceTabsEl.hidden).toBe(false);
      const tabBtns = priceTabsEl.findAll(n => n.classList.contains('un-geap-price-tab'));
      expect(tabBtns.map(b => b.textContent)).toEqual(['常规', '429 跨区', '429 备用']);
      expect(tabBtns[0].getAttribute('aria-selected')).toBe('true');
      const quoteValues = () => studioRoot.findAll(n => n.classList.contains('un-geap-quote')).map(q => q.find(c => c.tagName === 'strong')!.textContent);
      expect(quoteValues()).toEqual(['$0.3', '$2.5', '$0.03']);
      const scenarioNote = studioRoot.find(n => n.classList.contains('un-geap-price-scenario-note'))!;
      expect(scenarioNote.hidden).toBe(true);
      tabBtns[1].click();
      expect(quoteValues()).toEqual(['$4.4', '$22', '$0.22']);
      expect(scenarioNote.hidden).toBe(false);
      expect(scenarioNote.textContent).toContain('非 global');
      priceTabsEl.findAll(n => n.classList.contains('un-geap-price-tab'))[2].click();
      expect(quoteValues()).toEqual(['$1.5', '$7.5', '$0.075']);
      expect(scenarioNote.textContent).toContain('gemini-4-hydrogen');
      // Graceful fallback when no host reasoning <select> is present: neutral plain text, zero pills, zero false-selected highlight
      const tiersRow = studioRoot.find(n => n.classList.contains('un-geap-tiers-row'))!;
      expect(tiersRow.findAll(n => n.classList.contains('un-geap-pill'))).toHaveLength(0);
      expect(tiersRow.find(n => n.classList.contains('is-default'))).toBeUndefined();
      expect(tiersRow.textContent).toBe('支持推理档位：MINIMAL / LOW / MEDIUM / HIGH · 未指定时默认：MEDIUM');

      // 11. Unified balance & monitoring cards avoid rest-state placeholder boxes and duplicate verified pills
      const balanceRoot = new MiniNode('div');
      const balanceInvoke = vi.fn(async (method: string) => {
        if (method === 'billing-status') {
          return {
            status: 'unavailable',
            project: 'demo-proj-a',
            remaining: null,
            currency: 'USD',
            billingEnabled: true,
            billingAccount: 'billingAccounts/01A2B3',
            billingAccountDisplayName: 'Main Billing',
            billingAccountOpen: true,
            creditsUrl: 'https://console.cloud.google.com/billing/credits',
          };
        }
        if (method === 'monitoring-status') {
          return {
            status: 'ready',
            snapshot: {
              project: 'demo-proj-a',
              model: 'gemini-4-argon',
              start: Date.now() - 3600_000,
              end: Date.now(),
              limits: { standard: undefined, priority: undefined },
              throughput: undefined,
              requests: undefined,
              issues: {},
            },
          };
        }
        return {};
      });
      await (bundle as unknown as { panels: { balance: { mount: (c: unknown) => Promise<void> } } })
        .panels.balance.mount({ ...ctx, root: balanceRoot, invoke: balanceInvoke } as never);
      const balanceCards = balanceRoot.findAll(n => n.classList.contains('un-geap-card'));
      expect(balanceCards).toHaveLength(2);
      const [monCard, billingCard] = balanceCards;
      // Billing card starts clean: no redundant "点击读取状态" pill and KV grid hidden
      expect(billingCard.textContent).not.toContain('点击读取状态');
      expect(billingCard.find(n => n.classList.contains('un-geap-kv-grid'))!.hidden).toBe(true);
      expect(billingCard.find(n => n.classList.contains('un-geap-tip-btn'))).toBeDefined();
      const readBillingBtn = billingCard.find(n => n.tagName === 'button' && n.textContent === '读取计费状态')!;
      readBillingBtn.click();
      await flush();
      expect(billingCard.classList.contains('is-ready')).toBe(true);
      expect(billingCard.find(n => n.classList.contains('un-geap-pill'))).toBeUndefined();
      expect(billingCard.findAll(n => n.classList.contains('un-geap-kv-item'))).toHaveLength(3);
      // Monitoring card includes info tip and avoids em-dash in Usage Tier fallback
      expect(monCard.find(n => n.classList.contains('un-geap-tip-btn'))).toBeDefined();
      const readMonBtn = monCard.find(n => n.tagName === 'button' && n.textContent === '读取监控')!;
      readMonBtn.click();
      await flush();
      expect(monCard.textContent).toContain('Usage Tier -');
      expect(monCard.textContent).not.toContain('Usage Tier —');
    } finally {
      controller.abort();
      vi.unstubAllGlobals();
    }
  });
});
