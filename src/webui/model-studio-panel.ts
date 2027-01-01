import type { WebUiPanel } from 'cortico/web/shared/client-panel.ts';
import type { ModelPricing, TokenRates } from '../pricing.ts';
import { createClientI18n } from './i18n.ts';
import { emitEntryChanged, onEntryChanged, onSessionCleared } from './session-bus.ts';
import { makeExtLink, makeFold, makeInfoTip, makePill } from './ui-kit.ts';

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
const REASONING_OPTION_IDS = new Set(['default', 'minimal', 'low', 'medium', 'high', 'xhigh']);

function selectOptions(select: HTMLSelectElement): HTMLOptionElement[] {
  return select.options
    ? Array.from(select.options)
    : Array.from(select.children ?? []).filter(child => child.tagName?.toLowerCase() === 'option') as HTMLOptionElement[];
}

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
    const priceTitleText = document.createTextNode(i18n.t('panel.pricing.title'));
    const priceTip = makeInfoTip(ui, i18n.t('ui.pricing.tipLabel'), i18n.t('ui.pricing.tipBody'), signal);
    priceTitle.append(priceTitleText, priceTip.el);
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

    // --- Defensive enhancement & 2-way sync with the adjacent host `blocks.model` section ---
    type HostImageControl = HTMLInputElement | HTMLSelectElement;
    let hostImageControl: HostImageControl | null = null;
    let hostModelInput: HTMLInputElement | null = null;
    let hostReasoningSelect: HTMLSelectElement | null = null;
    let syncingHostImage = false;
    let modelInputTimer: ReturnType<typeof setTimeout> | undefined;
    const boundHostNodes = new WeakSet<EventTarget>();
    const baseReasoningLabels = new WeakMap<HTMLOptionElement, string>();

    signal.addEventListener('abort', () => {
      if (modelInputTimer !== undefined) {
        clearTimeout(modelInputTimer);
        modelInputTimer = undefined;
      }
    }, { once: true });

    function isHostImageSelect(el: Element): el is HTMLSelectElement {
      if (el.tagName.toLowerCase() !== 'select') return false;
      const rawOptions = selectOptions(el as HTMLSelectElement);
      return rawOptions.length === 2 && rawOptions[0]?.value === 'true' && rawOptions[1]?.value === 'false';
    }

    function isHostReasoningSelect(el: Element): el is HTMLSelectElement {
      if (el.tagName.toLowerCase() !== 'select') return false;
      const rawOptions = selectOptions(el as HTMLSelectElement);
      if (rawOptions.length < 2) return false;
      const hasDefault = rawOptions.some(opt => opt.value === 'default');
      return hasDefault && rawOptions.every(opt => !opt.value || REASONING_OPTION_IDS.has(opt.value));
    }

    function findHostReasoningSelectIn(body: ParentNode): HTMLSelectElement | null {
      for (const sel of body.querySelectorAll<HTMLSelectElement>('select')) {
        if (isHostReasoningSelect(sel)) return sel;
      }
      return null;
    }

    function syncHostReasoningSelect(state: StudioState): boolean {
      if (!hostReasoningSelect) return false;
      const options = selectOptions(hostReasoningSelect);
      if (!options.length) return false;
      const levels = state.thinking?.levels ?? [];
      const hasVerifiedLevels = levels.length > 0;
      const defaultLevel = state.thinking?.defaultLevel;
      const currentVal = hostReasoningSelect.value;

      for (const opt of options) {
        if (!baseReasoningLabels.has(opt)) {
          baseReasoningLabels.set(opt, opt.textContent ?? '');
        }
        const base = baseReasoningLabels.get(opt) ?? '';
        if (opt.value === 'default') {
          opt.disabled = false;
          opt.hidden = false;
          opt.textContent = hasVerifiedLevels && defaultLevel
            ? i18n.t('ui.inputs.reasoningUpstreamDefault', { base, level: defaultLevel.toUpperCase() })
            : base;
          continue;
        }
        if (!state.model) {
          opt.disabled = false;
          opt.hidden = false;
          opt.textContent = base;
          continue;
        }
        if (hasVerifiedLevels) {
          const supported = levels.includes(opt.value);
          opt.disabled = !supported;
          opt.hidden = !supported && opt.value !== currentVal;
          opt.textContent = supported
            ? base
            : i18n.t('ui.inputs.reasoningUnsupportedOption', { base });
        } else {
          opt.disabled = true;
          opt.hidden = opt.value !== currentVal;
          opt.textContent = i18n.t('ui.inputs.reasoningUnverifiedOption', { base });
        }
      }
      return true;
    }

    function writeHostImageControl(ctrl: HostImageControl, enabled: boolean): boolean {
      if (ctrl.tagName.toLowerCase() === 'select') {
        const next = String(enabled);
        if (ctrl.value === next) return false;
        ctrl.value = next;
        return true;
      }
      const checkbox = ctrl as HTMLInputElement;
      if (checkbox.checked === enabled) return false;
      checkbox.checked = enabled;
      return true;
    }

    function findHostImageControlIn(body: ParentNode): HostImageControl | null {
      const legacySwitch = body.querySelector<HTMLInputElement>('input.connection-switch[type="checkbox"]');
      if (legacySwitch) return legacySwitch;
      const selects = body.querySelectorAll<HTMLSelectElement>(
        ':scope > .fieldrow select, :scope > .connection-field select, :scope > label select',
      );
      for (const sel of selects) {
        if (isHostImageSelect(sel)) return sel;
      }
      return null;
    }

    function locateHostModelBody(): { modelBody: HTMLElement | null; imageControl: HostImageControl | null } {
      const flow = root.closest('.connection-flow');
      if (!flow) return { modelBody: null, imageControl: null };
      const stepBodies = Array.from(
        flow.querySelectorAll<HTMLElement>(':scope > .connection-step > .connection-section > .foldbody'),
      );
      const bodies = (stepBodies.length ? stepBodies : Array.from(flow.querySelectorAll<HTMLElement>('.foldbody')))
        .filter(body => body !== root && !body.contains?.(root));
      for (const body of bodies) {
        const ctrl = findHostImageControlIn(body);
        if (ctrl) return { modelBody: body, imageControl: ctrl };
      }
      for (const body of bodies) {
        if (findHostReasoningSelectIn(body)) return { modelBody: body, imageControl: null };
      }
      for (const body of bodies) {
        const hasModelInput = Array.from(body.children ?? []).some(
          el => (el.classList?.contains('connection-field') || el.classList?.contains('fieldrow'))
            && Boolean(el.querySelector?.('input[type="text"]')),
        );
        if (hasModelInput) return { modelBody: body, imageControl: null };
      }
      return { modelBody: null, imageControl: null };
    }

    function syncHostImageToggle(enabled: boolean, notifyDraft: boolean) {
      if (!hostImageControl || !writeHostImageControl(hostImageControl, enabled)) return;
      syncingHostImage = true;
      try {
        if (notifyDraft) hostImageControl.dispatchEvent(new Event('change'));
      } finally {
        syncingHostImage = false;
      }
    }

    function enhanceHostModelBlock() {
      const { modelBody, imageControl } = locateHostModelBody();
      if (!modelBody) return;

      hostImageControl = imageControl;
      hostReasoningSelect = findHostReasoningSelectIn(modelBody);

      // 1. Hide the duplicate host "Accept images" control (legacy switch or v0.2.29+ Yes/No select).
      const toggleRow = imageControl?.closest<HTMLElement>('.connection-field')
        ?? imageControl?.closest<HTMLElement>('.fieldrow')
        ?? imageControl?.closest<HTMLElement>('.connection-toggle')
        ?? imageControl?.closest<HTMLElement>('label');
      if (toggleRow) {
        toggleRow.hidden = true;
        if (toggleRow.dataset) toggleRow.dataset.geapHostImage = '1';
      }

      // 2. Place "Fetch models" bar ahead of the Model input so users load -> pick naturally.
      const modelFieldRow = Array.from(modelBody.children).find(
        el => (el.classList.contains('connection-field') || el.classList.contains('fieldrow')) && el.querySelector('input[type="text"]'),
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

      if (hostImageControl && !boundHostNodes.has(hostImageControl)) {
        boundHostNodes.add(hostImageControl);
        hostImageControl.addEventListener('change', () => {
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
      i18n.applyOverlay(state.localeOverlay);
      enhanceHostModelBlock();

      // Rendering a model without image support must not change the saved preference.
      const imageInput = state.inputs.find(item => item.kind === 'image');
      if (imageInput?.available) {
        syncHostImageToggle(imageInput.enabled, false);
      }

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
        toggle.el.classList.add('un-geap-check-option');
        toggle.input.dataset.kind = input.kind;
        switches.append(toggle.el);
        if (input.kind === (focused ?? focusKind) && (focused || document.activeElement === document.body)) {
          toggle.input.focus({ preventScroll: true });
        }
      }
      focusKind = '';

      const syncedReasoning = syncHostReasoningSelect(state);
      thinking.replaceChildren();
      if (!syncedReasoning) {
        if (state.thinking?.levels.length) {
          const levelText = state.thinking.levels.map(level => level.toUpperCase()).join(' / ');
          const summary = state.thinking.defaultLevel
            ? `${i18n.t('ui.inputs.reasoningLevels')}${levelText} · ${i18n.t('ui.inputs.reasoningDefaultNote', { level: state.thinking.defaultLevel.toUpperCase() })}`
            : `${i18n.t('ui.inputs.reasoningLevels')}${levelText}`;
          thinking.append(ui.h('span', 'un-geap-desc un-geap-tabular', summary));
        } else if (state.model) {
          thinking.append(ui.h('span', 'un-geap-desc', i18n.t('ui.inputs.noReasoningLevels')));
        }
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
      priceTitleText.textContent = i18n.t('panel.pricing.title');
      priceTip.setLabel(i18n.t('ui.pricing.tipLabel'));
      priceTip.setText(i18n.t('ui.pricing.tipBody'));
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
    let idleTicks = 0;
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && !signal.aborted && !busy) {
          idleTicks = 0;
          void show().catch(() => {});
        }
      }, { signal });
    }
    ctx.interval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (++idleTicks % 3 !== 0) return;
      if (!busy) void show().catch(error => { if (!signal.aborted) message.textContent = String(error); });
    }, 2000);
  },
};
