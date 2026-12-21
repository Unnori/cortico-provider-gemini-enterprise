import type { WebUiClientBundle, WebUiPanel, WebUiPanelContext } from 'cortico/web/shared/client-panel.ts';
import { googleAuthorizationUrl, openGoogleAuthorization } from './browser-auth.ts';
import { modelStudioPanel } from './model-studio-panel.ts';
import { balancePanel } from './cost-panels.ts';
import { emitEntryChanged, emitSessionCleared, onEntryChanged } from './session-bus.ts';
import { createClientI18n } from './i18n.ts';
import { makeExtLink, makeFold, makePill, type SemanticTone } from './ui-kit.ts';
import { svgIcon, type IconId } from './icons.ts';
import { PRESET_LOCATIONS, failoverCandidates } from '../locations.ts';
import type { ConnectionTestResult } from '../connection-test.ts';
import './style.css';

interface Status {
  saved: boolean;
  configured: boolean;
  signedIn: boolean;
  draftLogin?: boolean;
  session?: string;
  storage?: 'uninitialized' | 'system' | 'external' | 'memory' | 'locked' | 'migration';
  managedClient?: boolean;
  email?: string;
  customClient?: boolean;
  pending: boolean;
  error?: string;
  busy: boolean;
  progress: string;
  project: string;
  location: string;
  serviceTier?: string;
  failoverOn429: boolean;
  failoverLocations: string[];
  escalatePriorityOn429?: boolean;
  fallbackModelOn429?: boolean;
  fallbackModel?: string;
  model: string;
  modelSupportedLocations?: string[] | null;
  declaredModels?: string[];
  defaultFallbackModel?: string;
  localeOverlay?: Record<string, string>;
}

interface ProbeRow {
  model: string;
  location: string;
  ok: boolean;
  status: number | null;
  elapsedMs: number;
  serviceTier: string | null;
  error?: string;
}

interface DiagnoseResult {
  model: string;
  primaryLocation: string;
  requestedServiceTier: string | null;
  probes: ProbeRow[];
  controlProbe?: ProbeRow;
  hints: string[];
}

interface Resource { projectId?: string; name: string; displayName: string; }

function makeCardHeader(
  ui: WebUiPanelContext['ui'],
  step: string,
  title: string,
  desc: string,
): { head: HTMLDivElement; badges: HTMLDivElement; titleNode: Text; descEl: HTMLParagraphElement } {
  const head = ui.h('div', 'un-geap-card-head');
  const main = ui.h('div', 'un-geap-head-main');
  const titleEl = ui.h('div', 'un-geap-card-title');
  const titleNode = document.createTextNode(title);
  titleEl.append(ui.h('span', 'un-geap-step', step), titleNode);
  const descEl = ui.h('p', 'un-geap-desc', desc);
  main.append(titleEl, descEl);
  const badges = ui.h('div', 'un-geap-badges');
  head.append(main, badges);
  return { head, badges, titleNode, descEl };
}

const googlePanel: WebUiPanel = {
  async mount(ctx) {
    const { ui, root, signal } = ctx;
    const i18n = createClientI18n(ctx.language);
    const name = ctx.scope.instance;
    if (!name) {
      root.append(ui.placeholder(i18n.t('ui.createConnectionFirst')));
      return;
    }
    root.classList.add('un-geap-root');

    const message = ui.msgline(); message.setAttribute('role', 'status');
    const progress = ui.h('div', 'un-geap-progress');

    // --- Card 1: Google Account ---
    const authCard = ui.h('section', 'un-geap-card');
    const authHead = makeCardHeader(ui, '1', i18n.t('ui.auth.title'), i18n.t('ui.auth.desc'));
    authHead.descEl.append(' ', makeExtLink(ui, i18n.t('ui.auth.privacy'), 'https://cortico-cloud.sqnori.com/privacy'));
    const authActions = ui.rowbar();
    const loginButton = ui.button(i18n.t('ui.auth.signIn'), {
      onClick: () => {
        void run(async () => {
          const result = await invoke<{ url: string }>('login');
          if (signal.aborted) return;
          const url = googleAuthorizationUrl(result.url);
          loginLink.href = url; loginLink.hidden = false;
          message.textContent = i18n.t('ui.auth.completeInBrowser');
          try {
            openGoogleAuthorization(url, window.open.bind(window));
          } catch {
            message.textContent = i18n.t('ui.auth.cannotOpenBrowser');
          }
        });
      },
    });
    loginButton.classList.add('un-geap-google');
    const storageNotice = ui.h('p', 'un-geap-desc');
    storageNotice.setAttribute('role', 'status');
    const revokeButton = ui.button(i18n.t('ui.auth.revoke'), {
      onClick: () => void run(async () => {
        const session = state?.session;
        if (!session || !await ui.confirm({ title: i18n.t('ui.auth.revoke'), body: i18n.t('ui.auth.revokeBody'), danger: true })
            || signal.aborted || session !== state?.session) return;
        try { await invoke('revoke', { session }); }
        catch { throw new Error(i18n.t('ui.auth.revokeFailed')); }
        if (signal.aborted) return;
        resetLocalUi();
        await ctx.refresh();
        if (!signal.aborted) message.textContent = i18n.t('ui.auth.revoked');
      }),
    });
    const logoutButton = ui.button(i18n.t('ui.auth.signOut'), {
      onClick: () => void run(async () => {
        await invoke('logout');
        if (signal.aborted) return;
        resetLocalUi();
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t('ui.auth.signedOutCleared');
      }),
    });
    const cancelButton = ui.button(i18n.t('ui.auth.cancel'), {
      onClick: () => void run(async () => {
        await invoke('cancel-login');
        if (signal.aborted) return;
        loginLink.hidden = true;
        loginLink.removeAttribute('href');
        lastAuthError = undefined;
        message.textContent = i18n.t('ui.auth.cancelled');
      }),
    });
    const loginLink = makeExtLink(ui, i18n.t('ui.auth.openLink'));
    loginLink.hidden = true;
    authActions.append(loginButton, logoutButton, revokeButton, cancelButton, loginLink);

    const customOAuthFold = makeFold(ui, i18n.t('ui.auth.customSummary'));
    const customOAuth = customOAuthFold.el;
    const oauthJson = ui.textarea({
      cls: 'mono',
      placeholder: '{"installed":{"client_id":"....apps.googleusercontent.com","client_secret":"your-client-secret"}}',
    });
    const oauthCustomActions = ui.rowbar();
    const importClientButton = ui.button(i18n.t('ui.auth.importJson'), {
      size: 'sm',
      onClick: () => void run(async () => {
        const text = oauthJson.value.trim();
        if (!text) throw new Error(i18n.t('ui.auth.pasteJsonRequired'));
        await invoke('import-json', { json: text });
        if (signal.aborted) return;
        oauthJson.value = '';
        customOAuth.open = false;
        resetLocalUi();
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t('ui.auth.importedCustom');
      }),
    });
    const resetClientButton = ui.button(i18n.t('ui.auth.resetDefault'), {
      size: 'sm',
      onClick: () => void run(async () => {
        await invoke('reset-client');
        if (signal.aborted) return;
        customOAuth.open = false;
        resetLocalUi();
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t('ui.auth.restoredDefault');
      }),
    });
    oauthCustomActions.append(importClientButton, resetClientButton);
    customOAuth.append(
      ui.h('p', 'un-geap-desc', i18n.t('ui.auth.customDesc')),
      oauthJson,
      oauthCustomActions,
    );

    authCard.append(authHead.head, storageNotice, authActions, customOAuth);

    // --- Card 2: Google Cloud Project ---
    const projectCard = ui.h('section', 'un-geap-card');
    const projectHead = makeCardHeader(ui, '2', i18n.t('ui.project.title'), i18n.t('ui.project.desc'));
    const project = ui.input({ cls: 'mono', placeholder: i18n.t('ui.project.idPlaceholder') });
    const projects = ui.select({ options: [{ value: '', label: i18n.t('ui.project.loadPlaceholder') }] });
    projects.addEventListener('change', () => {
      if (!projects.value) return;
      project.value = projects.value;
      void run(async () => {
        const selected = projects.value;
        await invoke('select-project', { project: selected, location: location.value });
        if (signal.aborted) return;
        syncedProject = selected;
        emitEntryChanged(name);
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t('ui.project.selectedMsg', { project: selected });
      });
    }, { signal });

    const projectGrid = ui.h('div', 'un-geap-two-col');
    projectGrid.append(
      ui.field(i18n.t('ui.project.existingField'), projects),
      ui.field(i18n.t('ui.project.idField'), project),
    );

    const projectActions = ui.rowbar();
    const listButton = ui.button(i18n.t('ui.project.loadBtn'), {
      onClick: () => void run(async () => {
        const rows = await invoke<Resource[]>('projects');
        if (signal.aborted) return;
        projects.replaceChildren();
        projects.append(new Option(i18n.t('ui.project.chooseProject'), ''));
        for (const row of rows) {
          projects.append(new Option(`${row.displayName} (${row.projectId})`, row.projectId));
        }
        if (!rows.length) {
          message.textContent = i18n.t('ui.project.noneFound');
          return;
        }
        const current = project.value.trim();
        if (current && rows.some(row => row.projectId === current)) {
          projects.value = current;
          message.textContent = i18n.t('ui.project.loadedCount', { count: rows.length });
          return;
        }
        if (!current && rows.length === 1 && rows[0].projectId) {
          const only = rows[0].projectId;
          projects.value = only;
          project.value = only;
          await invoke('select-project', { project: only, location: location.value });
          if (signal.aborted) return;
          syncedProject = only;
          emitEntryChanged(name);
          await ctx.refresh();
          if (signal.aborted) return;
          message.textContent = i18n.t('ui.project.loadedAutoSelected', { project: only });
          return;
        }
        message.textContent = i18n.t('ui.project.loadedChoose', { count: rows.length });
      }),
    });
    const saveButton = ui.button(i18n.t('ui.project.useBtn'), {
      onClick: () => void run(async () => {
        const selected = project.value.trim();
        await invoke('select-project', { project: selected, location: location.value });
        if (signal.aborted) return;
        syncedProject = selected;
        syncedLocation = location.value;
        emitEntryChanged(name);
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t('ui.project.usingMsg', { project: selected, location: location.value });
      }),
    });
    const checkButton = ui.button(i18n.t('ui.project.checkBtn'), {
      onClick: () => void run(async () => {
        const result = await invoke<{ billingEnabled: boolean; apiEnabled: boolean }>('check-project', { project: project.value.trim() });
        if (signal.aborted) return;
        message.textContent = i18n.t('ui.project.checkResult', {
          billing: result.billingEnabled ? i18n.t('ui.project.stateEnabled') : i18n.t('ui.project.stateDisabled'),
          api: result.apiEnabled ? i18n.t('ui.project.stateEnabled') : i18n.t('ui.project.stateDisabled'),
        });
      }),
    });
    const consoleLink = makeExtLink(ui, i18n.t('ui.project.consoleLink'), 'https://console.cloud.google.com/');
    projectActions.append(listButton, saveButton, checkButton, consoleLink);

    const createFold = makeFold(ui, i18n.t('ui.project.createSummary'));
    const create = createFold.el;
    const newId = ui.input({ cls: 'mono', placeholder: 'my-gemini-project' });
    const displayName = ui.input({ placeholder: 'Coopanion Gemini' });
    const parent = ui.input({ cls: 'mono', placeholder: i18n.t('ui.project.createParentPlaceholder') });
    const createGrid = ui.h('div', 'un-geap-two-col');
    createGrid.append(
      ui.field(i18n.t('ui.project.createIdField'), newId),
      ui.field(i18n.t('ui.project.createNameField'), displayName),
    );
    const createButton = ui.button(i18n.t('ui.project.createBtn'), {
      onClick: () => void run(async () => {
        const result = await invoke<Resource>('create-project', {
          project: newId.value.trim(),
          displayName: displayName.value.trim(),
          parent: parent.value.trim(),
        });
        if (signal.aborted) return;
        const createdId = result.projectId ?? '';
        if (createdId) {
          project.value = createdId;
          syncedProject = createdId;
          if (!Array.from(projects.options).some(opt => opt.value === createdId)) {
            projects.append(new Option(`${result.displayName || createdId} (${createdId})`, createdId));
          }
          projects.value = createdId;
        }
        create.open = false;
        emitEntryChanged(name);
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t('ui.project.createdMsg', { project: createdId });
      }),
    });
    const createBar = ui.rowbar();
    createBar.append(createButton);
    create.append(
      ui.h('p', 'un-geap-desc', i18n.t('ui.project.createDesc')),
      createGrid,
      ui.field(i18n.t('ui.project.createParentField'), parent),
      createBar,
    );
    projectCard.append(projectHead.head, projectGrid, projectActions, create);

    // --- Card 3: Region & Optional 429 Resilience (flat option list, zero box-in-box nesting) ---
    const routingCard = ui.h('section', 'un-geap-card');
    const routingHead = makeCardHeader(ui, '3', i18n.t('ui.routing.title'), i18n.t('ui.routing.desc'));
    const location = ui.select({
      value: 'global',
      options: PRESET_LOCATIONS.map(item => ({ value: item.id, label: i18n.isZh ? item.labelZh : item.labelEn })),
    });
    location.addEventListener('change', () => {
      const selectedLocation = location.value;
      void run(async () => {
        await invoke('set-routing', { location: selectedLocation });
        if (signal.aborted) return;
        syncedLocation = selectedLocation;
        emitEntryChanged(name);
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t('ui.routing.locationChanged', { location: selectedLocation });
      });
    }, { signal });

    function ensureLocationOption(loc: string) {
      if (!loc) return;
      if (!Array.from(location.options).some(opt => opt.value === loc)) {
        location.append(new Option(loc, loc));
      }
    }

    const primaryFieldWrap = ui.field(i18n.t('ui.routing.primaryField'), location);
    const primarySupportedNote = ui.h('p', 'un-geap-desc', i18n.t('ui.routing.primaryDesc'));
    const regionWarnBanner = ui.h('div', 'un-geap-banner warn');
    primaryFieldWrap.append(primarySupportedNote, regionWarnBanner);

    const routingOptions = ui.h('div', 'un-geap-option-group');

    // Option A: Cross-region failover
    const failoverItem = ui.h('div', 'un-geap-option-item');
    const failoverToggle = ui.checkbox(
      i18n.t('ui.routing.failoverToggle'),
      {
        title: i18n.t('ui.routing.failoverToggleTitle'),
        onChange: enabled => void run(async () => {
          await invoke('set-routing', { failoverOn429: enabled });
          if (signal.aborted) return;
          emitEntryChanged(name);
          await ctx.refresh();
        }),
      },
    );
    const failoverDesc = ui.h('p', 'un-geap-desc', i18n.t('ui.routing.failoverDesc'));
    const failoverChain = ui.h('div', 'un-geap-chain');
    const failoverDetailsFold = makeFold(ui, i18n.t('ui.routing.customFallbacksSummary'));
    const failoverDetails = failoverDetailsFold.el;
    failoverDetails.append(
      ui.h('p', 'un-geap-desc', i18n.t('ui.routing.customFallbacksDesc')),
    );
    const failoverGrid = ui.h('div', 'un-geap-failover-grid');
    const resetFailoverButton = ui.button(i18n.t('ui.routing.resetFallbacks'), {
      size: 'sm',
      onClick: () => void run(async () => {
        await invoke('set-routing', { failoverLocations: [] });
        if (signal.aborted) return;
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t('ui.routing.resetFallbacksDone');
      }),
    });
    const failoverFooter = ui.rowbar();
    failoverFooter.append(resetFailoverButton);
    failoverDetails.append(failoverGrid, failoverFooter);
    failoverItem.append(failoverToggle.el, failoverDesc, failoverChain, failoverDetails);

    // Option B: Single-request Priority PayGo escalation
    const escalatePriorityItem = ui.h('div', 'un-geap-option-item');
    const escalatePriorityToggle = ui.checkbox(
      i18n.t('ui.routing.escalatePriorityToggle'),
      {
        title: i18n.t('ui.routing.escalatePriorityToggleTitle'),
        onChange: enabled => void run(async () => {
          await invoke('set-routing', { escalatePriorityOn429: enabled });
          if (signal.aborted) return;
          emitEntryChanged(name);
          await ctx.refresh();
        }),
      },
    );
    const escalatePriorityDesc = ui.h('p', 'un-geap-desc', i18n.t('ui.routing.escalatePriorityDesc'));
    escalatePriorityItem.append(escalatePriorityToggle.el, escalatePriorityDesc);

    // Option C: Backup model fallback
    const fallbackModelItem = ui.h('div', 'un-geap-option-item');
    const fallbackModelToggle = ui.checkbox(
      i18n.t('ui.routing.fallbackModelToggle'),
      {
        title: i18n.t('ui.routing.fallbackModelToggleTitle'),
        onChange: enabled => void run(async () => {
          await invoke('set-routing', { fallbackModelOn429: enabled });
          if (signal.aborted) return;
          emitEntryChanged(name);
          await ctx.refresh();
        }),
      },
    );
    const fallbackModelDesc = ui.h('p', 'un-geap-desc', i18n.t('ui.routing.fallbackModelDesc'));
    const fallbackModelSelect = ui.select({ options: [] });
    fallbackModelSelect.addEventListener('change', () => {
      const selectedModel = fallbackModelSelect.value;
      void run(async () => {
        await invoke('set-routing', { fallbackModel: selectedModel });
        if (signal.aborted) return;
        emitEntryChanged(name);
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t('ui.routing.fallbackModelSaved', {
          model: selectedModel || (state?.defaultFallbackModel ?? 'gemini-3.8-flash'),
        });
      });
    }, { signal });
    const fallbackModelField = ui.field(i18n.t('ui.routing.fallbackModelField'), fallbackModelSelect);
    fallbackModelItem.append(fallbackModelToggle.el, fallbackModelDesc, fallbackModelField);

    routingOptions.append(fallbackModelItem, failoverItem, escalatePriorityItem);
    routingCard.append(routingHead.head, primaryFieldWrap, routingOptions);

    // --- Card 4: Billing, API Enablement & Test ---
    const setupCard = ui.h('section', 'un-geap-card');
    const setupHead = makeCardHeader(ui, '4', i18n.t('ui.setup.title'), i18n.t('ui.setup.desc'));
    const billingLink = makeExtLink(ui, i18n.t('ui.setup.billingLink'), 'https://console.cloud.google.com/billing');
    setupHead.badges.append(billingLink);

    const billing = ui.select({ options: [{ value: '', label: i18n.t('ui.setup.keepCurrentBilling') }] });
    const billingActions = ui.rowbar();
    const accountsButton = ui.button(i18n.t('ui.setup.loadBillingBtn'), {
      onClick: () => void run(async () => {
        const rows = await invoke<Resource[]>('billing-accounts');
        if (signal.aborted) return;
        billing.replaceChildren(new Option(i18n.t('ui.setup.keepCurrentBilling'), ''));
        for (const row of rows) billing.append(new Option(`${row.displayName} (${row.name})`, row.name));
        if (!rows.length) {
          message.textContent = i18n.t('ui.setup.noBillingFound');
        } else {
          message.textContent = i18n.t('ui.setup.loadedBillingCount', { count: rows.length });
        }
      }),
    });
    const enableButton = ui.button(i18n.t('ui.setup.enableBtn'), {
      variant: 'primary',
      onClick: () => void run(async () => {
        const selectedProject = project.value.trim();
        const selectedLocation = location.value;
        const selectedBilling = billing.value;
        if (!selectedProject) throw new Error(i18n.t('ui.setup.selectProjectFirst'));
        const confirmed = await ui.confirm({
          title: i18n.t('ui.setup.confirmTitle'),
          body: selectedBilling
            ? i18n.t('ui.setup.confirmBodyWithAccount', { project: selectedProject, billing: selectedBilling })
            : i18n.t('ui.setup.confirmBodyExisting', { project: selectedProject }),
        });
        if (!confirmed || signal.aborted) return;
        await invoke('select-project', { project: selectedProject, location: selectedLocation });
        if (signal.aborted) return;
        syncedProject = selectedProject;
        syncedLocation = selectedLocation;
        await invoke('setup', { project: selectedProject, ...(selectedBilling ? { billingAccount: selectedBilling } : {}) });
        if (signal.aborted) return;
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t('ui.setup.projectReady', { project: selectedProject });
      }),
    });
    const testBox = ui.h('div', 'un-geap-test un-geap-tabular');
    testBox.setAttribute('role', 'status');
    testBox.setAttribute('aria-atomic', 'true');
    let testEpoch = 0;
    function clearTest() {
      testEpoch++;
      testBox.replaceChildren();
    }
    function elapsedLabel(ms: number) {
      return i18n.t('ui.setup.testElapsed', { elapsed: (ms / 1000).toFixed(3) });
    }
    function renderTest(result: ConnectionTestResult) {
      const { model, modelVersion, usage } = result;
      const missing = i18n.t('ui.setup.testMissing');
      const header = ui.h('div', 'un-geap-badges');
      header.append(makePill(ui, i18n.t('ui.setup.testOk'), 'ok', { icon: 'check-circle' }),
        ui.h('span', 'un-geap-desc', elapsedLabel(result.elapsedMs)));
      if (result.status != null) header.append(ui.h('span', 'un-geap-desc', `HTTP ${result.status}`));
      if (result.serviceTier) header.append(ui.h('span', 'un-geap-desc', i18n.t('ui.setup.diagTierLabel', { tier: result.serviceTier })));
      const fields = ui.h('dl', 'un-geap-test-fields');
      const row = (label: string, value: string) => {
        fields.append(ui.h('dt', 'un-geap-desc', label), ui.h('dd', '', value));
      };
      row(i18n.t('ui.setup.testRequested'), model);
      row(i18n.t('ui.setup.testReturned'), modelVersion ?? missing);
      const counts: string[] = [];
      if (usage) {
        for (const [key, count] of [
          ['ui.setup.testInput', usage.input], ['ui.setup.testCached', usage.cached],
          ['ui.setup.testOutput', usage.output],
          ['ui.setup.testThoughts', usage.thoughts], ['ui.setup.testTotal', usage.total],
        ] as const) {
          if (count != null) counts.push(i18n.t(key, { count }));
        }
      }
      row(i18n.t('ui.setup.testTokens'), counts.join(' · ') || missing);
      testBox.replaceChildren(header, fields);
      if (modelVersion && modelVersion !== model) {
        const suffix = modelVersion.startsWith(model) ? modelVersion.slice(model.length) : '';
        const versionOnly = /^[-@](?:\d{3}|\d{4}-\d{2}-\d{2})$/.test(suffix);
        const warning = ui.h('div', `un-geap-banner ${versionOnly ? 'info' : 'warn'}`);
        if (!versionOnly) warning.append(svgIcon(document, 'warning', 14, 'un-geap-icon'), ' ');
        warning.append(i18n.t(versionOnly ? 'ui.setup.testVersion' : 'ui.setup.testMismatch'));
        testBox.append(warning);
      }
    }
    const testButton = ui.button(i18n.t('ui.setup.testBtn'), {
      onClick: () => void run(async () => {
        if (!state?.model) return;
        const epoch = ++testEpoch;
        const started = performance.now();
        testBox.textContent = i18n.t('ui.setup.testRunning', { model: state.model });
        try {
          const result = await invoke<ConnectionTestResult>('test-connection');
          if (signal.aborted || epoch !== testEpoch) return;
          if (result.model !== state.model) return clearTest();
          renderTest(result);
        } catch (error) {
          if (signal.aborted || epoch !== testEpoch) return;
          const header = ui.h('div', 'un-geap-badges');
          header.append(makePill(ui, i18n.t('ui.setup.testFailed'), 'danger'),
            ui.h('span', 'un-geap-desc', elapsedLabel(performance.now() - started)));
          testBox.replaceChildren(header, ui.h('div', '', error instanceof Error ? error.message : String(error)));
        }
      }),
    });
    const diagBox = ui.h('div', 'un-geap-diag');
    diagBox.hidden = true;
    const diagnoseButton = ui.button(i18n.t('ui.setup.diagnoseBtn'), {
      onClick: () => void run(async () => {
        message.textContent = i18n.t('ui.setup.diagnoseRunning');
        const result = await invoke<DiagnoseResult>('diagnose-429');
        if (signal.aborted) return;
        renderDiagnosis(result);
        const total = result.probes.length + (result.controlProbe ? 1 : 0);
        message.textContent = i18n.t('ui.setup.diagnoseDone', { model: result.model, count: total });
      }),
    });
    billingActions.append(accountsButton, enableButton, testButton, diagnoseButton);
    setupCard.append(setupHead.head, ui.field(i18n.t('ui.setup.billingField'), billing), billingActions, testBox, diagBox);

    function renderDiagnosis(result: DiagnoseResult) {
      diagBox.replaceChildren();
      diagBox.hidden = false;
      diagBox.append(ui.h('div', 'un-geap-diag-title', i18n.t('ui.setup.diagHeader')));
      const rowsWrap = ui.h('div', 'un-geap-diag-list');
      const appendRow = (probe: ProbeRow, isControl: boolean) => {
        const row = ui.h('div', 'un-geap-diag-row');
        const left = ui.h('div', 'un-geap-badges');
        left.append(makePill(ui, probe.location, probe.location === 'global' ? 'accent' : 'plain', { mono: true, noDot: true }));
        if (isControl) {
          left.append(makePill(ui, `${i18n.t('ui.setup.diagControlTag')} · ${probe.model}`, 'plain', { mono: true, noDot: true }));
        }
        const right = ui.h('div', 'un-geap-badges');
        const statusTone: SemanticTone = probe.ok ? 'ok' : probe.status === 429 ? 'warn' : 'danger';
        const statusIcon: IconId = probe.ok ? 'check-circle' : probe.status === 429 ? 'warning' : 'x-circle';
        const statusLabel = probe.status !== null ? `HTTP ${probe.status}` : (probe.ok ? 'OK' : 'ERR');
        right.append(makePill(ui, statusLabel, statusTone, { mono: true, icon: statusIcon }));
        if (probe.serviceTier) {
          right.append(makePill(ui, i18n.t('ui.setup.diagTierLabel', { tier: probe.serviceTier }), 'plain', { mono: true, noDot: true }));
        }
        right.append(ui.h('span', 'un-geap-desc un-geap-tabular', `${(probe.elapsedMs / 1000).toFixed(1)}s`));
        row.append(left, right);
        rowsWrap.append(row);
      };
      for (const probe of result.probes) appendRow(probe, false);
      if (result.controlProbe) appendRow(result.controlProbe, true);
      diagBox.append(rowsWrap);

      const hintKeyMap = {
        'control-model-healthy': { key: 'ui.setup.diagHintControlHealthy', kind: 'warn' },
        'priority-downgraded': { key: 'ui.setup.diagHintPriorityDowngraded', kind: 'warn' },
        'single-region-unsupported': { key: 'ui.setup.diagHintSingleRegionUnsupported', kind: 'warn' },
        'global-healthy': { key: 'ui.setup.diagHintGlobalHealthy', kind: 'ok' },
        'fallback-region-healthy': { key: 'ui.setup.diagHintFallbackHealthy', kind: 'info' },
        'all-throttled': { key: 'ui.setup.diagHintAllThrottled', kind: 'warn' },
      } as const;
      for (const hint of result.hints) {
        if (!Object.hasOwn(hintKeyMap, hint)) continue;
        const entry = hintKeyMap[hint as keyof typeof hintKeyMap];
        diagBox.append(ui.h('div', `un-geap-banner ${entry.kind}`, i18n.t(entry.key)));
      }
    }

    const feedback = ui.h('div', 'un-geap-feedback');
    feedback.append(progress, message);

    root.append(authCard, projectCard, routingCard, setupCard, feedback);

    let state: Status | undefined;
    let working = false;
    let refreshing = false;
    let refreshSeq = 0;
    let wasSignedIn = false;
    let syncedProject: string | undefined;
    let syncedLocation: string | undefined;
    let lastAuthError: string | undefined;
    let lastFailoverSignature = '';
    let lastFallbackModelSignature = '';

    function resetLocalUi() {
      projects.replaceChildren(new Option(i18n.t('ui.project.loadPlaceholder'), ''));
      projects.value = '';
      project.value = '';
      syncedProject = '';
      newId.value = '';
      displayName.value = '';
      parent.value = '';
      create.open = false;
      billing.replaceChildren(new Option(i18n.t('ui.setup.keepCurrentBilling'), ''));
      billing.value = '';
      loginLink.hidden = true;
      loginLink.removeAttribute('href');
      progress.textContent = '';
      clearTest();
      diagBox.replaceChildren();
      diagBox.hidden = true;
      lastAuthError = undefined;
      wasSignedIn = false;
      emitSessionCleared(name);
    }

    const buttons = [
      loginButton, logoutButton, revokeButton, cancelButton, importClientButton, resetClientButton,
      listButton, saveButton, checkButton, createButton, accountsButton, enableButton,
      resetFailoverButton, testButton, diagnoseButton,
    ];

    function paintFailover() {
      if (!state) return;
      const enabled = state.failoverOn429 === true;
      const primary = state.location || 'global';
      const custom = Array.isArray(state.failoverLocations) ? state.failoverLocations : [];
      const supported = Array.isArray(state.modelSupportedLocations) ? state.modelSupportedLocations : null;

      if (supported && supported.length > 0 && state.model) {
        primarySupportedNote.textContent = i18n.t('ui.routing.supportedHint', { locations: supported.join(' / ') });
        regionWarnBanner.textContent = !supported.includes(primary)
          ? i18n.t('ui.routing.regionNotPaygoWarn', { location: primary, model: state.model, locations: supported.join(' / ') })
          : '';
      } else {
        primarySupportedNote.textContent = i18n.t('ui.routing.primaryDesc');
        regionWarnBanner.textContent = '';
      }

      const escalatePriorityEnabled = state.escalatePriorityOn429 === true;
      escalatePriorityToggle.setChecked(escalatePriorityEnabled);
      escalatePriorityToggle.input.disabled = working || state.busy;

      const fallbackModelEnabled = state.fallbackModelOn429 === true;
      const fallbackModelValue = state.fallbackModel ?? '';
      const defaultFallback = state.defaultFallbackModel || 'gemini-3.8-flash';
      const sameModel = (fallbackModelValue || defaultFallback) === state.model;
      fallbackModelDesc.textContent = i18n.t(fallbackModelEnabled && sameModel ? 'ui.routing.sameModel' : 'ui.routing.fallbackModelDesc');
      escalatePriorityDesc.textContent = i18n.t(fallbackModelEnabled && !sameModel
        ? 'ui.routing.prioritySkipped' : 'ui.routing.escalatePriorityDesc');
      const declared = Array.isArray(state.declaredModels) && state.declaredModels.length > 0
        ? state.declaredModels
        : [defaultFallback];
      fallbackModelToggle.setChecked(fallbackModelEnabled);
      fallbackModelToggle.input.disabled = working || state.busy;
      fallbackModelField.hidden = !fallbackModelEnabled;
      fallbackModelSelect.disabled = working || state.busy;

      const fbSig = JSON.stringify([state.model, fallbackModelValue, declared, defaultFallback]);
      if (fbSig !== lastFallbackModelSignature) {
        lastFallbackModelSignature = fbSig;
        fallbackModelSelect.replaceChildren();
        fallbackModelSelect.append(new Option(i18n.t('ui.routing.fallbackModelDefaultOption', { model: defaultFallback }), ''));
        for (const id of declared) {
          if (id === state.model || id === defaultFallback) continue;
          fallbackModelSelect.append(new Option(id, id));
        }
        if (fallbackModelValue && !Array.from(fallbackModelSelect.options).some(opt => opt.value === fallbackModelValue)) {
          fallbackModelSelect.append(new Option(fallbackModelValue, fallbackModelValue));
        }
        fallbackModelSelect.value = fallbackModelValue === defaultFallback ? '' : fallbackModelValue;
      }

      failoverToggle.setChecked(enabled);
      failoverToggle.input.disabled = working || state.busy;
      failoverDetails.hidden = !enabled;
      failoverChain.hidden = !enabled;
      resetFailoverButton.disabled ||= custom.length === 0;

      const usageTierHref = state.project
        ? `https://console.cloud.google.com/agent-platform/dashboard?project=${encodeURIComponent(state.project)}`
        : 'https://console.cloud.google.com/agent-platform/dashboard';
      routingHead.badges.replaceChildren(
        makePill(ui, primary, primary === 'global' ? 'accent' : 'plain', { mono: true, noDot: true }),
        makePill(
          ui,
          enabled ? i18n.t('ui.routing.failoverOn') : i18n.t('ui.routing.singleRegion'),
          enabled ? 'ok' : 'plain',
        ),
        makeExtLink(ui, i18n.t('ui.routing.usageTierLink'), usageTierHref),
      );

      if (!enabled) return;
      const chain = failoverCandidates(primary, custom, supported);
      const sig = JSON.stringify([primary, custom, supported, working || state.busy]);
      if (sig === lastFailoverSignature) return;
      lastFailoverSignature = sig;

      failoverChain.replaceChildren(
        ui.h('span', 'un-geap-chain-label', custom.length > 0 ? i18n.t('ui.routing.routeCustom') : i18n.t('ui.routing.routeDefault')),
      );
      chain.forEach((loc, idx) => {
        if (idx > 0) failoverChain.append(svgIcon(document, 'caret-right', 12, 'un-geap-icon un-geap-chain-arrow'));
        failoverChain.append(ui.h('span', idx === 0 ? 'un-geap-chain-node is-primary' : 'un-geap-chain-node', loc));
      });

      failoverGrid.replaceChildren();
      const activeSet = new Set(custom);
      for (const preset of PRESET_LOCATIONS) {
        const isPrimary = preset.id === primary;
        const checked = !isPrimary && activeSet.has(preset.id);
        const box = ui.checkbox(isPrimary ? `${preset.id} (${i18n.t('ui.routing.primarySuffix')})` : preset.id, {
          checked,
          disabled: isPrimary || working || state.busy,
          title: i18n.isZh ? preset.labelZh : preset.labelEn,
          onChange: nextChecked => void run(async () => {
            const currentCustom = Array.isArray(state?.failoverLocations) ? [...state.failoverLocations] : [];
            const updated = nextChecked
              ? (currentCustom.includes(preset.id) ? currentCustom : [...currentCustom, preset.id])
              : currentCustom.filter(id => id !== preset.id);
            await invoke('set-routing', { failoverLocations: updated });
            if (signal.aborted) return;
            await ctx.refresh();
          }),
        });
        failoverGrid.append(box.el);
      }
    }

    function paint() {
      if (!state) return;
      authCard.classList.toggle('is-ready', state.signedIn);
      authCard.classList.toggle('is-pending', !state.signedIn && state.pending);
      authHead.badges.replaceChildren();
      if (state.signedIn) {
        authHead.badges.append(makePill(ui, i18n.t('ui.auth.statusSignedIn'), 'ok', { icon: 'check-circle' }));
        if (state.email) authHead.badges.append(ui.h('span', 'un-geap-email', state.email));
      } else if (state.pending) {
        authHead.badges.append(makePill(ui, i18n.t('ui.auth.statusPending'), 'warn'));
      } else {
        authHead.badges.append(makePill(ui, i18n.t('ui.auth.statusSignedOut'), 'plain'));
      }
      if (state.customClient) {
        authHead.badges.append(makePill(ui, i18n.t('ui.auth.customOAuthChip'), 'accent', { noDot: true }));
      }

      projectCard.classList.toggle('is-ready', Boolean(state.project));
      projectHead.badges.replaceChildren(
        state.project
          ? makePill(ui, state.project, 'accent', { mono: true })
          : makePill(ui, i18n.t('ui.project.none'), 'plain'),
      );

      for (const button of buttons) button.disabled = working || state.busy;
      const locked = state.storage === 'locked' || state.storage === 'migration';
      const notice = locked ? i18n.t(state.storage === 'migration' ? 'ui.auth.migration' : 'ui.auth.locked')
        : state.storage === 'memory' ? i18n.t('ui.auth.memory')
        : state.draftLogin && (state.signedIn || state.customClient) ? i18n.t('ui.auth.draft')
        : state.storage === 'system' || state.storage === 'external' ? i18n.t('ui.auth.encrypted') : '';
      storageNotice.hidden = !notice;
      if (storageNotice.textContent !== notice) storageNotice.textContent = notice;
      customOAuth.hidden = locked || !!state.managedClient;
      resetClientButton.disabled ||= !state.customClient;
      location.disabled = working || state.busy;
      loginButton.disabled ||= !state.configured;
      loginButton.textContent = state.pending ? i18n.t('ui.auth.reopenAuth') : i18n.t('ui.auth.signIn');
      logoutButton.hidden = !state.signedIn;
      revokeButton.hidden = !state.signedIn || !state.session || state.pending;
      cancelButton.hidden = !state.pending;
      for (const button of [listButton, saveButton, checkButton, createButton, accountsButton, enableButton]) {
        button.disabled ||= !state.signedIn;
      }
      testButton.disabled ||= !state.signedIn || !state.project || !state.model;
      diagnoseButton.disabled ||= !state.signedIn || !state.project || !state.model;
      progress.textContent = state.progress ?? '';
      loginLink.hidden = !state.pending || !loginLink.hasAttribute('href');
      paintFailover();
      if (state.error && state.error !== lastAuthError) {
        lastAuthError = state.error;
        message.textContent = state.error;
        message.classList.add('bad');
      } else if (!state.error) {
        lastAuthError = undefined;
      }
    }

    async function invoke<T = unknown>(method: string, values: Record<string, unknown> = {}): Promise<T> {
      return ctx.invoke<T>(method, [{ name, ...values }]);
    }

    async function refresh() {
      if (refreshing || signal.aborted) return;
      refreshing = true;
      const seq = ++refreshSeq;
      try {
        const next = await invoke<Status>('status');
        if (signal.aborted || seq !== refreshSeq) return;
        if (state?.session && next.session && state.session !== next.session) resetLocalUi();
        if (state && (state.model !== next.model || state.project !== next.project || state.email !== next.email || state.session !== next.session
          || state.location !== next.location || state.serviceTier !== next.serviceTier
          || (state.pending && !next.pending))) {
          clearTest();
          emitEntryChanged(name);
          diagBox.replaceChildren();
          diagBox.hidden = true;
        }
        state = next;
        i18n.applyOverlay(state.localeOverlay);
        if (wasSignedIn && !state.signedIn) {
          resetLocalUi();
        }
        wasSignedIn = state.signedIn;
        if (state.project !== syncedProject) {
          syncedProject = state.project;
          if (document.activeElement !== project) project.value = state.project;
        }
        const serverLocation = state.location || 'global';
        if (serverLocation !== syncedLocation) {
          syncedLocation = serverLocation;
          ensureLocationOption(serverLocation);
          if (document.activeElement !== location) location.value = serverLocation;
        }
        paint();
      } catch (error) {
        if (!signal.aborted && seq === refreshSeq) {
          message.textContent = String(error);
          message.classList.add('bad');
        }
      } finally {
        refreshing = false;
      }
    }

    async function run(action: () => Promise<void>) {
      if (working || signal.aborted) return;
      working = true;
      message.textContent = '';
      message.classList.remove('bad');
      paint();
      try {
        await action();
      } catch (error) {
        if (!signal.aborted) {
          message.textContent = error instanceof Error ? error.message : String(error);
          message.classList.add('bad');
        }
      } finally {
        working = false;
        if (!signal.aborted) await refresh();
      }
    }

    await refresh();
    ctx.own(onEntryChanged(instance => {
      if (instance === name) void refresh();
    }));
    ctx.interval(() => { void refresh(); }, 2000);
  },
};

export default {
  panels: { google: googlePanel, 'model-studio': modelStudioPanel, balance: balancePanel },
} satisfies WebUiClientBundle;
