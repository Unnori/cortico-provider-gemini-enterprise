import type { WebUiPanel } from 'cortico/web/shared/client-panel.ts';
import type { ModelPricing, TokenRates } from '../pricing.ts';
import { createClientI18n } from './i18n.ts';
import { emitEntryChanged, onEntryChanged, onSessionCleared } from './session-bus.ts';
import { makeExtLink, makeFold, makePill } from './ui-kit.ts';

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
  localeOverlay?: Record<string, string>;
}

const LIVE_STALE_MS = 24 * 60 * 60 * 1000;

// Small line drawings share a 24 px grid, including the star in the model heading.
function studioIcon(kind: string) {
  const paths: Record<string, string> = {
    image: 'M5 4H19Q21 4 21 6V18Q21 20 19 20H5Q3 20 3 18V6Q3 4 5 4ZM3 16L9 10L15 16L18 13L21 16M16 8h.5',
    audio: 'M3 10V14M7.5 6V18M12 3V21M16.5 8V16M21 10V14',
    video: 'M5 5H14Q16 5 16 7V17Q16 19 14 19H5Q3 19 3 17V7Q3 5 5 5ZM16 10L22 6V18L16 14',
    file: 'M6 3H14L19 8V21H5V3ZM13 3V9H19M9 13H15M9 17H13',
    star: 'M10 3Q11 12 19 13Q11 14 10 22Q9 14 2 13Q9 12 10 3ZM19 2V8M16 5H22',
  };
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'un-geap-studio-icon');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[kind]);
  svg.append(path);
  return svg;
}

export const modelStudioPanel: WebUiPanel = {
  async mount(ctx) {
    const { ui, root, signal } = ctx;
    const i18n = createClientI18n(ctx.language);
    const name = ctx.scope.instance;
    if (!name) return;
    root.classList.add('un-geap-root');

    const card = ui.h('section', 'un-geap-card is-ticket un-geap-studio');

    // --- Section A: Model declaration & native multimodal inputs ---
    const head = ui.h('div', 'un-geap-card-head un-geap-studio-head');
    const modelChipWrap = ui.h('div', 'un-geap-studio-title');
    const specSourceWrap = ui.h('div', 'un-geap-badges');
    const modeNote = ui.h('p', 'un-geap-desc');
    head.append(modelChipWrap, specSourceWrap);

    const switches = ui.h('div', 'un-geap-switch-grid');
    switches.setAttribute('role', 'group');
    const thinking = ui.h('div', 'un-geap-tiers-row');
    const formatsFold = makeFold(ui, i18n.t('ui.inputs.formatsNone'));
    const formatList = ui.h('div', 'un-geap-mime-list');
    formatsFold.el.append(formatList);

    // --- Section B: Live official pricing & strategy multipliers ---
    const divider = ui.h('hr', 'un-geap-divider');
    const priceHead = ui.h('div', 'un-geap-card-head');
    const priceHeadMain = ui.h('div', 'un-geap-head-main');
    const priceTitle = ui.h('div', 'un-geap-subhead-title', i18n.t('panel.pricing.title'));
    const priceNote = ui.h('p', 'un-geap-desc', i18n.t('ui.pricing.note'));
    priceHeadMain.append(priceTitle);
    const priceHeadRight = ui.h('div', 'un-geap-badges');
    const priceBadges = ui.h('div', 'un-geap-desc un-geap-tabular');
    priceHeadMain.append(priceBadges);
    const refreshPriceBtn = ui.button(i18n.t('ui.pricing.refreshBtn'), {
      size: 'sm',
      onClick: () => { void refreshLivePricing(true); },
    });
    priceHeadRight.append(refreshPriceBtn);
    priceHead.append(priceHeadMain, priceHeadRight);

    const rates = ui.h('div', 'un-geap-price-grid');
    const priceMissing = ui.h('p', 'un-geap-desc un-geap-no-price');
    const refreshStatus = ui.h('div', 'un-geap-desc');
    refreshStatus.setAttribute('role', 'status');
    const strategyList = ui.h('div', 'un-geap-strategy-list');
    strategyList.hidden = true;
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
      switches,
      thinking,
      formatsFold.el,
      divider,
      priceHead,
      refreshStatus,
      priceMissing,
      rates,
      strategyList,
      promotion,
      override,
      footer,
    );
    root.append(card, message);

    // --- Defensive enhancement & 2-way sync with the adjacent host `blocks.model` section ---
    let hostImageSwitch: HTMLInputElement | null = null;
    let hostModelInput: HTMLInputElement | null = null;
    let syncingHostImage = false;
    let modelInputTimer: ReturnType<typeof setTimeout> | undefined;
    const boundHostNodes = new WeakSet<EventTarget>();

    signal.addEventListener('abort', () => {
      if (modelInputTimer !== undefined) {
        clearTimeout(modelInputTimer);
        modelInputTimer = undefined;
      }
    }, { once: true });

    function locateHostModelBody(): HTMLElement | null {
      const flow = root.closest('.connection-flow');
      if (!flow) return null;
      const candidateSwitch = flow.querySelector<HTMLInputElement>('input.connection-switch[type="checkbox"]');
      return candidateSwitch?.closest<HTMLElement>('.foldbody') ?? null;
    }

    function syncHostImageToggle(enabled: boolean, notifyDraft: boolean) {
      if (!hostImageSwitch || hostImageSwitch.checked === enabled) return;
      syncingHostImage = true;
      try {
        hostImageSwitch.checked = enabled;
        if (notifyDraft) hostImageSwitch.dispatchEvent(new Event('change'));
      } finally {
        syncingHostImage = false;
      }
    }

    function enhanceHostModelBlock() {
      const modelBody = locateHostModelBody();
      if (!modelBody) return;

      const switchEl = modelBody.querySelector<HTMLInputElement>('input.connection-switch[type="checkbox"]');
      hostImageSwitch = switchEl;

      // 1. Hide the duplicate host "Accept images" switch (keep in DOM, strongly coupled 2-way with our Images switch).
      const toggleRow = switchEl?.closest<HTMLElement>('label');
      if (toggleRow && !toggleRow.hidden) {
        toggleRow.hidden = true;
      }

      // 2. Place "Fetch models" bar ahead of the Model input so users load -> pick naturally.
      const modelFieldRow = Array.from(modelBody.children).find(
        el => el.classList.contains('connection-field') && el.querySelector('input[type="text"]'),
      ) as HTMLElement | undefined;
      const fetchRow = Array.from(modelBody.children).find(
        el => el.classList.contains('rowbar') && el.classList.contains('connection-test'),
      ) as HTMLElement | undefined;
      if (modelFieldRow && fetchRow && modelBody.dataset.geapReordered !== '1') {
        modelBody.dataset.geapReordered = '1';
        modelFieldRow.before(fetchRow);
      }
      hostModelInput = modelFieldRow?.querySelector<HTMLInputElement>('input[type="text"]') ?? null;

      // 3. Fold optional numeric generation knobs (Temperature, Max output tokens, Context window) into a modern drawer.
      if (!modelBody.querySelector('.un-geap-host-advanced')) {
        const directChildren = Array.from(modelBody.children) as HTMLElement[];
        const optionalNodes: HTMLElement[] = [];
        let firstOptional: HTMLElement | null = null;
        for (let i = 0; i < directChildren.length; i++) {
          const el = directChildren[i];
          const isNumericField = el.classList.contains('connection-field') && Boolean(el.querySelector('input[type="number"]'));
          if (isNumericField) {
            firstOptional ??= el;
            optionalNodes.push(el);
            const nextEl = directChildren[i + 1];
            if (nextEl && nextEl.classList.contains('msgline')) {
              optionalNodes.push(nextEl);
              i++;
            }
          }
        }
        if (firstOptional && optionalNodes.length > 0) {
          const wrap = ui.h('div', 'un-geap-root un-geap-host-advanced');
          const advFold = makeFold(ui, i18n.t('ui.model.advancedSummary'));
          const advDesc = ui.h('p', 'un-geap-desc', i18n.t('ui.model.advancedDesc'));
          advFold.el.append(advDesc);
          firstOptional.before(wrap);
          for (const node of optionalNodes) advFold.el.append(node);
          wrap.append(advFold.el);

          const numericInputs = optionalNodes
            .map(node => node.querySelector<HTMLInputElement>('input[type="number"]'))
            .filter((el): el is HTMLInputElement => Boolean(el));
          const updateCustomBadge = () => {
            const hasAny = numericInputs.some(input => input.value.trim() !== '');
            advFold.badgeWrap.replaceChildren();
            if (hasAny) {
              advFold.badgeWrap.append(makePill(ui, i18n.t('ui.model.advancedCustomBadge'), 'accent', { noDot: true }));
            }
          };
          for (const input of numericInputs) {
            input.addEventListener('input', updateCustomBadge, { signal });
            input.addEventListener('change', updateCustomBadge, { signal });
          }
          updateCustomBadge();
        }
      }

      // 4. Bind live listeners so host model / serviceTier / image changes sync immediately (0ms).
      const scheduleSync = (delayMs: number) => {
        if (signal.aborted) return;
        if (modelInputTimer !== undefined) {
          clearTimeout(modelInputTimer);
          modelInputTimer = undefined;
        }
        ++reqSeq;
        const fire = () => {
          if (signal.aborted) return;
          previous = '';
          emitEntryChanged(name);
        };
        if (delayMs <= 0) queueMicrotask(fire);
        else modelInputTimer = setTimeout(fire, delayMs);
      };

      if (hostModelInput && !boundHostNodes.has(hostModelInput)) {
        boundHostNodes.add(hostModelInput);
        hostModelInput.addEventListener('input', () => scheduleSync(180), { signal });
        hostModelInput.addEventListener('change', () => scheduleSync(0), { signal });
      }

      if (hostImageSwitch && !boundHostNodes.has(hostImageSwitch)) {
        boundHostNodes.add(hostImageSwitch);
        hostImageSwitch.addEventListener('change', () => {
          if (syncingHostImage || signal.aborted) return;
          scheduleSync(0);
        }, { signal });
      }

      for (const select of modelBody.querySelectorAll<HTMLSelectElement>('select')) {
        if (boundHostNodes.has(select)) continue;
        boundHostNodes.add(select);
        select.addEventListener('change', () => scheduleSync(0), { signal });
      }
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

    function paint(state: StudioState) {
      i18n.applyOverlay(state.localeOverlay);
      enhanceHostModelBlock();

      // Rendering a model without image support must not change the saved preference.
      const imageInput = state.inputs.find(item => item.kind === 'image');
      if (imageInput?.available) {
        syncHostImageToggle(imageInput.enabled, false);
      }

      modelChipWrap.replaceChildren(studioIcon('star'), ui.h('span', '', state.model || i18n.t('ui.inputs.noModel')));

      specSourceWrap.replaceChildren();
      modeNote.textContent = '';
      if (state.declaration) {
        const url = new URL(state.declaration.source);
        if (url.origin === 'https://docs.cloud.google.com') {
          specSourceWrap.append(makeExtLink(ui, i18n.t('ui.inputs.officialSpec'), url.href));
        }
        specSourceWrap.append(ui.h('span', 'un-geap-desc un-geap-tabular', state.declaration.checkedAt));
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
      switches.hidden = !state.model;
      switches.setAttribute('aria-label', i18n.t('ui.model.inputsHeading'));
      const labels: Record<string, string> = {
        image: i18n.t('ui.inputs.kindImage'),
        audio: i18n.t('ui.inputs.kindAudio'),
        video: i18n.t('ui.inputs.kindVideo'),
        file: i18n.t('ui.inputs.kindFile'),
      };
      for (const input of state.inputs) {
        const tile = ui.h('div', 'un-geap-switch-tile');
        tile.dataset.kind = input.kind;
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
            if (input.kind === 'image') {
              syncHostImageToggle(enabled, true);
            }
            void ctx.invoke('set-input', [{ name, model: state.model, kind: input.kind, enabled }])
              .then(async () => {
                if (signal.aborted) return;
                emitEntryChanged(name);
                await ctx.refresh();
              })
              .catch(error => {
                if (!signal.aborted) {
                  if (input.kind === 'image') syncHostImageToggle(input.enabled, true);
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
        toggle.input.dataset.kind = input.kind;
        toggle.input.setAttribute('role', 'switch');
        toggle.el.prepend(studioIcon(input.kind));
        toggle.el.append(toggle.input);
        tile.append(toggle.el);
        switches.append(tile);
        if (input.kind === (focused ?? focusKind) && (focused || document.activeElement === document.body)) {
          toggle.input.focus({ preventScroll: true });
        }
      }
      focusKind = '';

      const allMimes = state.inputs.flatMap(input => input.mimes);
      formatsFold.el.hidden = !allMimes.length;
      formatsFold.labelEl.textContent = allMimes.length
        ? i18n.t('ui.inputs.formatsSummary', { count: allMimes.length })
        : i18n.t('ui.inputs.formatsNone');
      formatList.replaceChildren();
      for (const input of state.inputs) {
        if (!input.mimes.length) continue;
        const row = ui.h('div', 'un-geap-format-row');
        row.append(ui.h('strong', '', labels[input.kind]), ui.h('span', '', input.mimes.join(' · ')));
        formatList.append(row);
      }

      thinking.replaceChildren();
      if (state.thinking?.levels.length) {
        thinking.append(ui.h('span', '', i18n.t('ui.inputs.reasoningLevels')));
        for (const level of state.thinking.levels) {
          const isDefault = state.thinking.defaultLevel === level;
          thinking.append(
            makePill(
              ui,
              isDefault ? `${level.toUpperCase()} · ${i18n.t('ui.inputs.defaultTag')}` : level.toUpperCase(),
              isDefault ? 'accent' : 'plain',
              { mono: true, noDot: !isDefault },
            ),
          );
        }
      } else if (state.model) {
        thinking.append(ui.h('span', 'un-geap-desc', i18n.t('ui.inputs.noReasoningLevels')));
      }

      // --- Pricing section ---
      const p = state.pricing;
      const quote = JSON.stringify([p.model, p.location, p.serviceTier]);
      if (quote !== currentQuote) refreshStatus.textContent = '';
      currentQuote = quote;
      priceTitle.textContent = i18n.t('panel.pricing.title');
      priceNote.textContent = i18n.t('ui.pricing.note');
      refreshPriceBtn.textContent = i18n.t('ui.pricing.refreshBtn');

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

      rates.replaceChildren();
      priceMissing.textContent = '';
      if (p.status === 'available' && p.rates) {
        for (const [label, value] of [
          [i18n.t('ui.pricing.rateInput'), p.rates.input],
          [i18n.t('ui.pricing.rateOutput'), p.rates.output],
          [i18n.t('ui.pricing.rateCache'), p.rates.cachedInput],
        ] as const) {
          const column = ui.h('div', 'un-geap-quote');
          column.append(ui.h('span', 'un-geap-desc', label), ui.h('strong', '', `$${value}`));
          rates.append(column);
        }
      } else {
        priceMissing.textContent = i18n.t(!p.model ? 'ui.pricing.selectModel'
          : p.customPricing ? 'ui.pricing.noPublicWithCustom' : 'ui.pricing.noPublicPrice');
      }

      strategyList.replaceChildren();
      const sRates = p.strategyRates;
      const appendStrategy = (label: string, r: TokenRates) => {
        const row = ui.h('div', 'un-geap-strategy-row');
        row.append(
          ui.h('span', '', label),
          ui.h('span', 'un-geap-strategy-rates', i18n.t('ui.pricing.strategyRateFmt', {
            input: r.input,
            output: r.output,
            cachedInput: r.cachedInput,
          })),
        );
        strategyList.append(row);
      };
      if (sRates?.regionalFailover) {
        appendStrategy(i18n.t('ui.pricing.strategyRegional'), sRates.regionalFailover);
      }
      if (sRates?.priorityRescue) {
        appendStrategy(i18n.t('ui.pricing.strategyPriority'), sRates.priorityRescue);
      }
      if (sRates?.backupModel) {
        appendStrategy(i18n.t('ui.pricing.strategyFallback', { model: sRates.backupModel.model }), sRates.backupModel.rates);
      }
      strategyList.hidden = strategyList.childElementCount === 0;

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
      refreshStatus.classList.remove('bad');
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
          refreshStatus.textContent = i18n.t(matched ? 'ui.pricing.refreshedOk' : 'ui.pricing.refreshMissing', { count: res.refresh.modelCount });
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
        } else {
          enhanceHostModelBlock();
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

    enhanceHostModelBlock();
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
    ctx.interval(() => {
      if (!busy) void show().catch(error => { if (!signal.aborted) message.textContent = String(error); });
    }, 2000);
  },
};
