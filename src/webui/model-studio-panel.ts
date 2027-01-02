import type { WebUiPanel } from 'cortico/web/shared/client-panel.ts';
import type { ModelPricing, TokenRates } from '../pricing.ts';
import { createClientI18n } from './i18n.ts';
import { emitEntryChanged, onEntryChanged, onSessionCleared } from './session-bus.ts';
import { makeExtLink, makeInfoTip, makePill } from './ui-kit.ts';

interface PricingPayload extends ModelPricing {
  customPricing: boolean;
  liveStatus?: { active: boolean; checkedAt: string | null; fetchedAt: number | null; count: number };
  failoverOn429?: boolean;
  escalatePriorityOn429?: boolean;
  fallbackModelOn429?: boolean;
  fallbackModel?: string;
  strategyRates?: {
    regionalFailover?: TokenRates;
    priorityRescue?: TokenRates;
    backupModel?: { model: string; rates: TokenRates };
  };
}

interface StudioState {
  model: string;
  inputMode: 'verified' | 'catalog' | 'priceTable' | 'compatible' | 'unsupported';
  declaration: { source: string; checkedAt: string } | null;
  thinking?: { levels: string[]; defaultLevel?: string };
  inputs: Array<{ kind: string; available: boolean; enabled: boolean; mimes: string[] }>;
  pricing: PricingPayload;
}

const LIVE_STALE_MS = 24 * 60 * 60 * 1000;

export const modelStudioPanel: WebUiPanel = {
  async mount(ctx) {
    const { ui, root, signal } = ctx;
    const i18n = createClientI18n(ctx.language);
    const name = ctx.scope.instance;
    if (!name) return;
    root.classList.add('un-geap-root');

    const card = ui.h('section', 'un-geap-card un-geap-studio');

    // --- Section A: Model declaration & native multimodal inputs ---
    const head = ui.h('div', 'un-geap-card-head un-geap-studio-head');
    const modelChipWrap = ui.h('div', 'un-geap-studio-title');
    const specSourceWrap = ui.h('div', 'un-geap-badges');
    const modeNote = ui.h('p', 'un-geap-desc');
    head.append(modelChipWrap, specSourceWrap);

    const inputsField = ui.h('div', 'un-geap-inputs-field');
    const inputsLabel = ui.h('div', 'un-geap-inputs-label', i18n.t('ui.model.inputsHeading'));
    const switches = ui.h('div', 'un-geap-check-row');
    switches.setAttribute('role', 'group');
    inputsField.append(inputsLabel, switches);
    const thinking = ui.h('div', 'un-geap-tiers-row');

    // --- Section B: Live official pricing & strategy multipliers ---
    const divider = ui.h('hr', 'un-geap-divider');
    const priceHead = ui.h('div', 'un-geap-card-head');
    const priceHeadMain = ui.h('div', 'un-geap-head-main');
    const priceTitle = ui.h('div', 'un-geap-card-title');
    const priceTip = makeInfoTip(ui, i18n.t('ui.pricing.tipLabel'), i18n.t('ui.pricing.tipBody'), signal);
    priceTitle.append(document.createTextNode(i18n.t('panel.pricing.title')), priceTip.el);
    const priceNote = ui.h('p', 'un-geap-desc', i18n.t('ui.pricing.note'));
    priceHeadMain.append(priceTitle);
    const priceHeadRight = ui.h('div', 'un-geap-badges');
    const priceBadges = ui.h('div', 'un-geap-desc un-geap-tabular');
    priceHeadMain.append(priceBadges);
    const refreshStatus = ui.h('span', 'un-geap-desc un-geap-refresh-status');
    refreshStatus.setAttribute('role', 'status');
    const refreshPriceBtn = ui.button(i18n.t('ui.pricing.refreshBtn'), {
      size: 'sm',
      onClick: () => { void refreshLivePricing(true); },
    });
    priceHeadRight.append(refreshStatus, refreshPriceBtn);
    priceHead.append(priceHeadMain, priceHeadRight);

    const priceTabs = ui.h('div', 'un-geap-price-tabs');
    priceTabs.setAttribute('role', 'tablist');
    priceTabs.hidden = true;
    const rates = ui.h('div', 'un-geap-price-grid');
    const priceScenarioNote = ui.h('p', 'un-geap-desc un-geap-price-scenario-note');
    priceScenarioNote.hidden = true;
    const priceMissing = ui.h('p', 'un-geap-desc un-geap-no-price');
    const promotion = ui.h('div', 'un-geap-banner warn');
    const override = ui.h('div', 'un-geap-banner info');
    const footer = ui.h('div', 'un-geap-meta-footer');
    const priceSource = ui.h('div', 'un-geap-badges');
    footer.append(priceSource, priceNote);

    const message = ui.msgline();
    message.setAttribute('role', 'status');

    card.append(
      head,
      modeNote,
      inputsField,
      thinking,
      divider,
      priceHead,
      priceMissing,
      priceTabs,
      rates,
      priceScenarioNote,
      promotion,
      override,
      footer,
    );
    root.append(card, message);

    type PriceScenarioId = 'base' | 'over200k' | 'regional' | 'priority' | 'fallback';
    interface PriceScenario {
      id: PriceScenarioId;
      label: string;
      note?: string;
      rates: TokenRates;
    }

    let busy = false;
    let reading = false;
    let pendingRead = false;
    let refreshingLive = false;
    let autoRefreshAttempted = false;
    let previous = '';
    let reqSeq = 0;
    let currentQuote = '';
    let focusKind = '';
    let activePriceTab: PriceScenarioId = 'base';
    let priceScenarios: PriceScenario[] = [];

    function renderPriceView() {
      priceTabs.replaceChildren();
      rates.replaceChildren();
      if (!priceScenarios.length) {
        priceTabs.hidden = true;
        priceScenarioNote.textContent = '';
        priceScenarioNote.hidden = true;
        return;
      }
      if (!priceScenarios.some(s => s.id === activePriceTab)) {
        activePriceTab = 'base';
      }
      const active = priceScenarios.find(s => s.id === activePriceTab) ?? priceScenarios[0];
      priceTabs.hidden = priceScenarios.length <= 1;
      priceTabs.setAttribute('aria-label', i18n.t('ui.pricing.scenarioLabel'));
      if (priceScenarios.length > 1) {
        for (const scenario of priceScenarios) {
          const tab = ui.h('button', 'un-geap-price-tab', scenario.label);
          tab.type = 'button';
          tab.setAttribute('role', 'tab');
          tab.setAttribute('aria-selected', String(scenario.id === active.id));
          tab.dataset.scenario = scenario.id;
          tab.addEventListener('click', () => {
            if (activePriceTab === scenario.id) return;
            activePriceTab = scenario.id;
            renderPriceView();
          });
          priceTabs.append(tab);
        }
      }
      for (const [label, value] of [
        [i18n.t('ui.pricing.rateInput'), active.rates.input],
        [i18n.t('ui.pricing.rateOutput'), active.rates.output],
        [i18n.t('ui.pricing.rateCache'), active.rates.cachedInput],
      ] as const) {
        const column = ui.h('div', 'un-geap-quote');
        column.append(ui.h('span', 'un-geap-desc', label), ui.h('strong', '', `$${value}`));
        rates.append(column);
      }
      priceScenarioNote.textContent = active.note ?? '';
      priceScenarioNote.hidden = !active.note;
    }

    function paint(state: StudioState) {
      modelChipWrap.replaceChildren(ui.h('span', '', state.model || i18n.t('ui.inputs.noModel')));

      specSourceWrap.replaceChildren();
      modeNote.textContent = '';
      if (state.declaration) {
        const url = new URL(state.declaration.source);
        if (url.origin === 'https://docs.cloud.google.com') {
          specSourceWrap.append(makeExtLink(ui, i18n.t('ui.inputs.officialSpec'), url.href));
        }
        if (state.model === 'gemini-helium') modeNote.textContent = i18n.t('ui.inputs.helium');
      } else if (state.inputMode !== 'unsupported') {
        const catalog = state.inputMode === 'catalog';
        specSourceWrap.append(makePill(ui, i18n.t(catalog ? 'ui.inputs.catalog' : 'ui.inputs.compatible'), 'accent'));
        modeNote.textContent = i18n.t(catalog ? 'ui.inputs.catalogNote' : state.inputMode === 'priceTable' ? 'ui.inputs.priceTable' : 'ui.inputs.compatibleNote');
      } else if (state.model) {
        modeNote.textContent = i18n.t('ui.inputs.unverified');
      }

      const focused = switches.querySelector<HTMLElement>(':focus')?.dataset.kind;
      switches.replaceChildren();
      inputsField.hidden = !state.model;
      inputsLabel.textContent = i18n.t('ui.model.inputsHeading');
      switches.setAttribute('aria-label', i18n.t('ui.model.inputsHeading'));
      const fileInput = state.inputs.find(item => item.kind === 'file');
      const hasOfficeDocs = Boolean(fileInput?.mimes.some(
        mime => /(?:word|presentation|spreadsheet|opendocument|ms-excel|ms-powerpoint)/i.test(mime),
      ));
      const fileLabel = !fileInput?.mimes.length
        ? i18n.t('ui.inputs.kindFile')
        : hasOfficeDocs
          ? i18n.t('ui.inputs.kindFileOffice')
          : i18n.t('ui.inputs.kindFileBasic');
      const labels: Record<string, string> = {
        image: i18n.t('ui.inputs.kindImage'),
        audio: i18n.t('ui.inputs.kindAudio'),
        video: i18n.t('ui.inputs.kindVideo'),
        file: fileLabel,
      };
      for (const input of state.inputs) {
        const toggle = ui.checkbox(labels[input.kind], {
          checked: input.enabled,
          disabled: !input.available,
          onChange: enabled => {
            if (busy) return;
            busy = true;
            ++reqSeq;
            focusKind = input.kind;
            previous = '';
            message.textContent = '';
            for (const field of switches.querySelectorAll('input')) field.disabled = true;
            void ctx.invoke('set-input', [{ name, model: state.model, kind: input.kind, enabled }])
              .then(async () => {
                if (signal.aborted) return;
                emitEntryChanged(name);
                await ctx.refresh();
              })
              .catch(error => {
                if (!signal.aborted) {
                  message.textContent = String(error);
                  message.classList.add('bad');
                }
              })
              .finally(() => {
                busy = false;
                if (!signal.aborted) void show().catch(() => {});
              });
          },
        });
        toggle.el.classList.add('un-geap-check-option');
        toggle.input.dataset.kind = input.kind;
        switches.append(toggle.el);
        if (input.kind === (focused ?? focusKind) && (focused || document.activeElement === document.body)) {
          toggle.input.focus({ preventScroll: true });
        }
      }
      focusKind = '';

      thinking.replaceChildren();
      if (state.thinking?.levels.length) {
        const levelText = state.thinking.levels.map(level => level.toUpperCase()).join(' / ');
        const summary = state.thinking.defaultLevel
          ? `${i18n.t('ui.inputs.reasoningLevels')}${levelText} · ${i18n.t('ui.inputs.reasoningDefaultNote', { level: state.thinking.defaultLevel.toUpperCase() })}`
          : `${i18n.t('ui.inputs.reasoningLevels')}${levelText}`;
        thinking.append(ui.h('span', 'un-geap-desc un-geap-tabular', summary));
      } else if (state.model) {
        thinking.append(ui.h('span', 'un-geap-desc', i18n.t('ui.inputs.noReasoningLevels')));
      }

      // --- Pricing section ---
      const p = state.pricing;
      const quote = JSON.stringify([p.model, p.location, p.serviceTier]);
      if (quote !== currentQuote) {
        refreshStatus.textContent = '';
        refreshStatus.classList.remove('bad', 'is-ok');
        activePriceTab = 'base';
      }
      currentQuote = quote;

      priceBadges.replaceChildren();
      if (p.status === 'available') priceBadges.textContent = i18n.t('ui.pricing.unitPerMillion');
      if (p.model && p.status === 'available' && p.multipliers) {
        const isGlobal = p.location === 'global';
        const { region, serviceTier, combined } = p.multipliers;
        priceBadges.textContent = [
          isGlobal ? 'global' : i18n.t('ui.pricing.regionalRate', { location: p.location, factor: region }),
          p.serviceTier === 'priority' ? i18n.t('ui.pricing.tierPriority', { factor: serviceTier }) : 'Standard',
          ...(region !== 1 && serviceTier !== 1 ? [i18n.t('ui.pricing.multiplierPill', { factor: combined })] : []),
          i18n.t('ui.pricing.unitPerMillion'),
        ].join('  /  ');
      }

      priceMissing.textContent = '';
      priceScenarios = [];
      if (p.status === 'available' && p.rates) {
        priceScenarios.push({
          id: 'base',
          label: i18n.t('ui.pricing.tabBase'),
          rates: p.rates,
        });
        const sRates = p.strategyRates;
        if (p.over200kRates) {
          priceScenarios.push({
            id: 'over200k',
            label: i18n.t('ui.pricing.tabOver200k'),
            note: i18n.t('ui.pricing.noteOver200k'),
            rates: p.over200kRates,
          });
        }
        if (sRates?.regionalFailover) {
          priceScenarios.push({
            id: 'regional',
            label: i18n.t('ui.pricing.tabRegional'),
            note: i18n.t('ui.pricing.noteRegional'),
            rates: sRates.regionalFailover,
          });
        }
        if (sRates?.priorityRescue) {
          priceScenarios.push({
            id: 'priority',
            label: i18n.t('ui.pricing.tabPriority'),
            note: i18n.t('ui.pricing.notePriority'),
            rates: sRates.priorityRescue,
          });
        }
        if (sRates?.backupModel) {
          priceScenarios.push({
            id: 'fallback',
            label: i18n.t('ui.pricing.tabFallback'),
            note: i18n.t('ui.pricing.noteFallback', { model: sRates.backupModel.model }),
            rates: sRates.backupModel.rates,
          });
        }
      } else {
        priceMissing.textContent = i18n.t(!p.model ? 'ui.pricing.selectModel'
          : p.customPricing ? 'ui.pricing.noPublicWithCustom' : 'ui.pricing.noPublicPrice');
      }
      renderPriceView();

      promotion.textContent = p.promotion
        ? i18n.t('ui.pricing.promo', {
            endsAt: p.promotion.endsAt,
            input: p.promotion.rates.input,
            output: p.promotion.rates.output,
            cachedInput: p.promotion.rates.cachedInput,
          })
        : '';
      override.textContent = p.customPricing ? i18n.t('ui.pricing.customOverride') : '';

      priceSource.replaceChildren();
      if (p.status === 'available') {
        const origin = i18n.t(p.pricingOrigin === 'live' ? 'ui.pricing.originLive' : 'ui.pricing.originSnapshot');
        priceSource.append(ui.h('span', 'un-geap-desc un-geap-tabular', `${origin} · ${p.checkedAt}`));
      }
      const url = new URL(p.source);
      if (url.protocol === 'https:' && ['cloud.google.com', 'docs.cloud.google.com'].includes(url.hostname)) {
        priceSource.append(makeExtLink(ui, i18n.t('ui.pricing.officialLink'), url.href));
      }
    }

    async function refreshLivePricing(force: boolean) {
      if (refreshingLive || signal.aborted) return;
      refreshingLive = true;
      refreshPriceBtn.disabled = true;
      const quote = currentQuote;
      refreshStatus.classList.remove('bad', 'is-ok');
      if (force) {
        refreshStatus.textContent = i18n.t('ui.pricing.refreshing');
      }
      try {
        const res = await ctx.invoke<{
          refresh: { live: boolean; modelCount: number; error?: string };
          state: StudioState;
        }>('refresh-pricing', [{ name, force }]);
        if (signal.aborted || currentQuote !== quote) return;
        // The response contains the draft as it was when the fetch began. Never repaint it.
        if (res.refresh.error) {
          refreshStatus.textContent = i18n.t('ui.pricing.refreshFallback', { error: res.refresh.error });
          refreshStatus.classList.add('bad');
        } else if (force) {
          const matched = res.state.pricing.status === 'available' && res.state.pricing.pricingOrigin === 'live';
          refreshStatus.textContent = i18n.t(matched ? 'ui.pricing.refreshedOk' : 'ui.pricing.refreshMissing');
          refreshStatus.classList.toggle('is-ok', matched);
        }
      } catch (error) {
        if (!signal.aborted && currentQuote === quote) {
          refreshStatus.textContent = i18n.t('ui.pricing.refreshFallback', { error: String(error) });
          refreshStatus.classList.add('bad');
        }
      } finally {
        refreshingLive = false;
        if (!signal.aborted) {
          refreshPriceBtn.disabled = false;
          void show();
        }
      }
    }

    async function show() {
      if (signal.aborted) return;
      if (reading || busy) { pendingRead = true; return; }
      pendingRead = false;
      reading = true;
      const seq = ++reqSeq;
      try {
        const state = await ctx.invoke<StudioState>('studio-state', [{ name }]);
        if (signal.aborted || seq !== reqSeq) return;
        const snapshot = JSON.stringify(state);
        if (snapshot !== previous) {
          previous = snapshot;
          paint(state);
        }
        const stale = !state.pricing.liveStatus?.active
          || !state.pricing.liveStatus.fetchedAt
          || (Date.now() - state.pricing.liveStatus.fetchedAt) >= LIVE_STALE_MS;
        if (!autoRefreshAttempted && stale) {
          autoRefreshAttempted = true;
          void refreshLivePricing(false);
        }
      } catch (error) {
        previous = '';
        if (!signal.aborted && seq === reqSeq) {
          message.textContent = String(error);
          message.classList.add('bad');
        }
      } finally {
        reading = false;
        if (pendingRead && !busy && !signal.aborted) void show();
      }
    }

    ctx.own(onSessionCleared(instance => {
      if (instance === name) {
        previous = '';
        void show().catch(() => {});
      }
    }));
    ctx.own(onEntryChanged(instance => {
      if (instance === name) {
        ++reqSeq;
        previous = '';
        void show().catch(() => {});
      }
    }));
    await show();
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && !signal.aborted && !busy) {
          void show().catch(() => {});
        }
      }, { signal });
    }
    ctx.interval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!busy) void show().catch(error => { if (!signal.aborted) message.textContent = String(error); });
    }, 2000);
  },
};
