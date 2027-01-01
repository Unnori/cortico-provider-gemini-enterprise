import type { WebUiClientBundle, WebUiPanel, WebUiPanelContext } from 'cortico/web/shared/client-panel.ts';
import { googleAuthorizationUrl, openGoogleAuthorization } from './browser-auth.ts';
import { modelStudioPanel } from './model-studio-panel.ts';
import { balancePanel } from './cost-panels.ts';
import { emitEntryChanged, emitSessionCleared, onEntryChanged } from './session-bus.ts';
import { createClientI18n } from './i18n.ts';
import { makeExtLink, makeFold, makeInfoTip, makePill, type SemanticTone } from './ui-kit.ts';
import { svgIcon, type IconId } from './icons.ts';
import { PRESET_LOCATIONS, failoverCandidates } from '../locations.ts';
import type { ConnectionTestResult } from '../connection-test.ts';
import type { GoogleCloud, MonitoringActivation } from '../cloud.ts';
import './style.css';

interface ReadinessRecord {
  project: string;
  billingEnabled: boolean | null;
  apiEnabled: boolean | null;
  monitoring: string;
  testedModel?: string;
  verifiedAt?: number;
}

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
  readiness?: ReadinessRecord | null;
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
let nextHintId = 0;

function maskEmail(email: string): string {
  const trimmed = email.trim();
  const at = trimmed.indexOf('@');
  if (at <= 0) return trimmed;
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at);
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}***${domain}`;
}

function makeCardHeader(
  ui: WebUiPanelContext['ui'],
  step: string,
  title: string,
  desc: string,
  tipEl?: HTMLElement,
): {
  head: HTMLDivElement;
  badges: HTMLDivElement;
  stepEl: HTMLSpanElement;
  titleNode: Text;
  descEl: HTMLParagraphElement;
} {
  const head = ui.h('div', 'un-geap-card-head');
  const main = ui.h('div', 'un-geap-head-main');
  const titleEl = ui.h('div', 'un-geap-card-title');
  const stepEl = ui.h('span', 'un-geap-step', step);
  const titleNode = document.createTextNode(title);
  titleEl.append(stepEl, titleNode);
  if (tipEl) titleEl.append(tipEl);
  const descEl = ui.h('p', 'un-geap-desc', desc);
  main.append(titleEl, descEl);
  const badges = ui.h('div', 'un-geap-badges');
  head.append(main, badges);
  return { head, badges, stepEl, titleNode, descEl };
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

    // --- Step 1: Google Account ---
    const authCard = ui.h('section', 'un-geap-card');
    const authTip = makeInfoTip(ui, i18n.t('ui.auth.tipLabel'), i18n.t('ui.auth.desc'), signal);
    const authHead = makeCardHeader(ui, '1', i18n.t('ui.auth.title'), i18n.t('ui.auth.shortDesc'), authTip.el);
    const privacyLink = makeExtLink(ui, i18n.t('ui.auth.privacy'), 'https://cortico-cloud.sqnori.com/privacy');
    authHead.descEl.append(' ', privacyLink);

    let authManageOpen = false;
    const authManageBtn = ui.button(i18n.t('ui.auth.manageBtn'), {
      size: 'sm',
      onClick: () => {
        authManageOpen = !authManageOpen;
        paint();
      },
    });

    const authBody = ui.h('div', 'un-geap-card-body');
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
    const storageNotice = ui.h('p', 'un-geap-desc un-geap-storage-notice');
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

    authBody.append(authActions, customOAuth);
    authCard.append(authHead.head, storageNotice, authBody);

    // --- Step 2: Google Cloud Project ---
    const projectCard = ui.h('section', 'un-geap-card');
    const projectTip = makeInfoTip(ui, i18n.t('ui.project.tipLabel'), i18n.t('ui.project.tipBody'), signal);
    const projectHead = makeCardHeader(ui, '2', i18n.t('ui.project.title'), i18n.t('ui.project.desc'), projectTip.el);
    const projectBody = ui.h('div', 'un-geap-card-body');
    const project = ui.input({ cls: 'mono', placeholder: i18n.t('ui.project.idPlaceholder') });
    const projects = ui.select({ options: [{ value: '', label: i18n.t('ui.project.loadPlaceholder') }] });

    function invalidateProjectCheck() {
      projectCheck = null;
      projectCheckError = null;
      freshlyCheckedOk = false;
    }

    projects.addEventListener('change', () => {
      if (!projects.value) return;
      project.value = projects.value;
      void run(async () => {
        const selected = projects.value;
        await invoke('select-project', { project: selected, location: location.value });
        if (signal.aborted) return;
        syncedProject = selected;
        invalidateProjectCheck();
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
          invalidateProjectCheck();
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
        invalidateProjectCheck();
        emitEntryChanged(name);
        await ctx.refresh();
        if (signal.aborted) return;
        message.textContent = i18n.t('ui.project.usingMsg', { project: selected, location: location.value });
      }),
    });
    const revertProjectButton = ui.button(i18n.t('ui.project.revertBtn'), {
      size: 'sm',
      onClick: () => {
        if (!state) return;
        project.value = state.project;
        syncedProject = state.project;
        paint();
      },
    });
    const checkButton = ui.button(i18n.t('ui.project.checkBtn'), {
      onClick: () => void run(async () => {
        const target = project.value.trim();
        const session = state?.session;
        try {
          const result = await invoke<Awaited<ReturnType<GoogleCloud['check']>>>('check-project', { project: target });
          if (signal.aborted || session !== state?.session || target !== project.value.trim()) return;
          projectCheck = {
            project: target,
            billingEnabled: result.billingEnabled,
            apiEnabled: result.apiEnabled,
            monitoring: result.monitoring,
          };
          projectCheckError = null;
          freshlyCheckedOk = result.billingEnabled === true && result.apiEnabled === true;
          paint();
        } catch (error) {
          if (signal.aborted || session !== state?.session || target !== project.value.trim()) return;
          projectCheck = null;
          freshlyCheckedOk = false;
          projectCheckError = {
            project: target,
            error: error instanceof Error ? error.message : String(error),
          };
          paint();
        }
      }),
    });
    const consoleLink = makeExtLink(ui, i18n.t('ui.project.consoleLink'), 'https://console.cloud.google.com/');
    projectActions.append(listButton, saveButton, revertProjectButton, checkButton, consoleLink);

    const checkResultBox = ui.h('div', 'un-geap-inline-check');
    checkResultBox.setAttribute('role', 'status');
    checkResultBox.setAttribute('aria-live', 'polite');
    checkResultBox.hidden = true;

    const checkOkNote = ui.h('p', 'un-geap-desc un-geap-check-note');
    checkOkNote.setAttribute('role', 'status');
    checkOkNote.hidden = true;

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
          invalidateProjectCheck();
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
    projectBody.append(projectGrid, projectActions, checkOkNote, checkResultBox, create);
    projectCard.append(projectHead.head, projectBody);

    // --- Step 3: Billing, API Enablement & Test ---
    const setupCard = ui.h('section', 'un-geap-card');
    const setupHead = makeCardHeader(ui, '3', i18n.t('ui.setup.stepTitle'), i18n.t('ui.setup.shortDesc'));
    const billingLink = makeExtLink(ui, i18n.t('ui.setup.billingLink'), 'https://console.cloud.google.com/billing');
    setupHead.badges.append(billingLink);

    const setupBody = ui.h('div', 'un-geap-card-body');
    const billing = ui.select({ options: [{ value: '', label: i18n.t('ui.setup.keepCurrentBilling') }] });
    const billingFieldWrap = ui.field(i18n.t('ui.setup.billingField'), billing);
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
    const monitorToggle = ui.checkbox(i18n.t('ui.setup.monitoring'), { checked: false, disabled: true });
    project.addEventListener('input', () => {
      monitorToggle.setChecked(false);
      paint();
    }, { signal });
    const monitorHint = ui.h('p', 'un-geap-desc', i18n.t('ui.setup.monitorHint'));
    monitorHint.id = `un-geap-monitor-help-${++nextHintId}`;
    monitorToggle.input.setAttribute('aria-describedby', monitorHint.id);
    const option = ui.h('div', 'un-geap-monitor-option');
    option.append(monitorToggle.el, monitorHint);

    const triggerEnableApi = () => void run(async () => {
      const selectedProject = project.value.trim();
      const selectedLocation = location.value;
      const selectedBilling = billing.value;
      const session = state?.session;
      const enableMonitoring = monitorToggle.checked;
      if (!selectedProject) throw new Error(i18n.t('ui.setup.selectProjectFirst'));
      if (!session || state?.pending) throw new Error(i18n.t('ui.service.stale'));
      const confirmed = await ui.confirm({
        title: i18n.t('ui.setup.confirmTitle'),
        body: (selectedBilling
          ? i18n.t('ui.setup.confirmBodyWithAccount', { project: selectedProject, billing: selectedBilling })
          : i18n.t('ui.setup.confirmBodyExisting', { project: selectedProject }))
          + (enableMonitoring ? '\n\n' + i18n.t('ui.setup.monitorConfirm') : ''),
      });
      if (!confirmed || signal.aborted) return;
      if (session !== state?.session || project.value.trim() !== selectedProject || billing.value !== selectedBilling
        || monitorToggle.checked !== enableMonitoring
        || location.value !== selectedLocation || state?.pending) throw new Error(i18n.t('ui.service.stale'));
      await invoke('select-project', { project: selectedProject, location: selectedLocation, session });
      if (signal.aborted) return;
      syncedProject = selectedProject;
      syncedLocation = selectedLocation;
      emitEntryChanged(name);
      const reply = await invoke<{ monitoring?: MonitoringActivation }>('setup', {
        project: selectedProject, session, confirmed: true, enableMonitoring, ...(selectedBilling ? { billingAccount: selectedBilling } : {}),
      });
      if (signal.aborted) return;
      monitorToggle.setChecked(false);
      projectCheck = {
        project: selectedProject,
        billingEnabled: true,
        apiEnabled: true,
        monitoring: enableMonitoring ? (reply.monitoring ?? 'unavailable') : (projectCheck?.monitoring ?? 'disabled'),
      };
      projectCheckError = null;
      freshlyCheckedOk = false;
      emitEntryChanged(name);
      await ctx.refresh();
      if (signal.aborted || session !== state?.session || project.value.trim() !== selectedProject) return;
      message.textContent = i18n.t('ui.setup.projectReady', { project: selectedProject })
        + (enableMonitoring ? ' ' + i18n.t(`ui.service.${reply.monitoring ?? 'unavailable'}`) : '');
    });

    const enableButton = ui.button(i18n.t('ui.setup.enableBtn'), {
      variant: 'primary',
      onClick: triggerEnableApi,
    });
    const billingConfigWrap = ui.h('div', 'un-geap-billing-config');
    const billingSetupRow = ui.rowbar();
    billingSetupRow.append(accountsButton, enableButton);
    billingConfigWrap.append(billingFieldWrap, option, billingSetupRow);

    const reconfigFold = makeFold(ui, i18n.t('ui.setup.reconfigSummary'));
    reconfigFold.el.hidden = true;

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
          if (state.project) {
            projectCheck = {
              project: state.project,
              billingEnabled: true,
              apiEnabled: true,
              monitoring: projectCheck?.monitoring ?? 'disabled',
              testedModel: result.model,
            };
            projectCheckError = null;
          }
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
    billingActions.append(testButton, diagnoseButton);
    setupBody.append(billingConfigWrap, reconfigFold.el, billingActions, testBox, diagBox);
    setupCard.append(setupHead.head, setupBody);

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

      lastDiagThrottled = result.hints.some(h => h === 'control-model-healthy' || h === 'fallback-region-healthy' || h === 'all-throttled' || h === 'single-region-unsupported');
      if (lastDiagThrottled) {
        routingFold.el.open = true;
      }
      paint();
    }

    // --- Optional Ticket Fold: Region & 429 Resilience ---
    const routingFold = makeFold(ui, i18n.t('ui.routing.foldTitle'));
    routingFold.el.classList.add('un-geap-routing-fold');
    const routingBody = ui.h('div', 'un-geap-routing-body');
    const routingMetaBar = ui.h('div', 'un-geap-routing-meta');
    const routingTip = makeInfoTip(ui, i18n.t('ui.routing.tipLabel'), i18n.t('ui.routing.desc'), signal);
    const usageTierLink = makeExtLink(ui, i18n.t('ui.routing.usageTierLink'), 'https://console.cloud.google.com/agent-platform/dashboard');
    routingMetaBar.append(
      ui.h('span', 'un-geap-desc', i18n.t('ui.routing.primaryDesc')),
      routingTip.el,
      usageTierLink,
    );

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
    const primarySupportedNote = ui.h('p', 'un-geap-desc');
    const regionWarnBanner = ui.h('div', 'un-geap-banner warn');
    primaryFieldWrap.append(primarySupportedNote, regionWarnBanner);

    const routingOptions = ui.h('div', 'un-geap-option-group');

    // Option A: Cross-region failover
    const failoverItem = ui.h('div', 'un-geap-option-item');
    const failoverHeadRow = ui.rowbar();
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
    const failoverTip = makeInfoTip(ui, i18n.t('ui.routing.failoverTipLabel'), i18n.t('ui.routing.failoverDesc'), signal);
    failoverHeadRow.append(failoverToggle.el, failoverTip.el);
    const failoverDesc = ui.h('p', 'un-geap-desc', i18n.t('ui.routing.failoverShort'));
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
    failoverItem.append(failoverHeadRow, failoverDesc, failoverChain, failoverDetails);

    // Option B: Single-request Priority PayGo escalation
    const escalatePriorityItem = ui.h('div', 'un-geap-option-item');
    const escalateHeadRow = ui.rowbar();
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
    const escalateTip = makeInfoTip(ui, i18n.t('ui.routing.escalateTipLabel'), i18n.t('ui.routing.escalatePriorityDesc'), signal);
    escalateHeadRow.append(escalatePriorityToggle.el, escalateTip.el);
    const escalatePriorityDesc = ui.h('p', 'un-geap-desc', i18n.t('ui.routing.escalateShort'));
    escalatePriorityItem.append(escalateHeadRow, escalatePriorityDesc);

    // Option C: Backup model fallback
    const fallbackModelItem = ui.h('div', 'un-geap-option-item');
    const fallbackHeadRow = ui.rowbar();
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
    const fallbackTip = makeInfoTip(ui, i18n.t('ui.routing.fallbackTipLabel'), i18n.t('ui.routing.fallbackModelDesc'), signal);
    fallbackHeadRow.append(fallbackModelToggle.el, fallbackTip.el);
    const fallbackModelDesc = ui.h('p', 'un-geap-desc', i18n.t('ui.routing.fallbackShort'));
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
    fallbackModelItem.append(fallbackHeadRow, fallbackModelDesc, fallbackModelField);

    routingOptions.append(fallbackModelItem, failoverItem, escalatePriorityItem);
    routingBody.append(routingMetaBar, primaryFieldWrap, routingOptions);
    routingFold.el.append(routingBody);

    const feedback = ui.h('div', 'un-geap-feedback');
    feedback.append(progress, message);

    root.append(authCard, projectCard, setupCard, routingFold.el, feedback);

    let state: Status | undefined;
    let working = false;
    let refreshing = false;
    let pendingRefresh = false;
    let refreshSeq = 0;
    let wasSignedIn = false;
    let syncedProject: string | undefined;
    let syncedLocation: string | undefined;
    let lastAuthError: string | undefined;
    let lastFailoverSignature = '';
    let lastFallbackModelSignature = '';
    let projectCheck: ReadinessRecord | null = null;
    let projectCheckError: { project: string; error: string } | null = null;
    let freshlyCheckedOk = false;
    let lastDiagThrottled = false;

    function resetLocalUi(clearState = true) {
      if (clearState) ++refreshSeq;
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
      monitorToggle.setChecked(false);
      loginLink.hidden = true;
      loginLink.removeAttribute('href');
      progress.textContent = '';
      clearTest();
      diagBox.replaceChildren();
      diagBox.hidden = true;
      lastAuthError = undefined;
      wasSignedIn = false;
      authManageOpen = false;
      lastDiagThrottled = false;
      invalidateProjectCheck();
      if (clearState && state) {
        state = {
          ...state,
          signedIn: false,
          email: undefined,
          session: undefined,
          pending: false,
          project: '',
          readiness: null,
        };
        paint();
      }
      emitSessionCleared(name);
    }

    const buttons = [
      loginButton, logoutButton, revokeButton, cancelButton, importClientButton, resetClientButton,
      listButton, saveButton, revertProjectButton, checkButton, createButton, accountsButton, enableButton,
      resetFailoverButton, testButton, diagnoseButton,
    ];

    function paintInlineCheck(hasDraftDiff: boolean) {
      checkResultBox.replaceChildren();
      checkOkNote.hidden = true;
      if (!state?.signedIn || !state.project || hasDraftDiff) {
        checkResultBox.hidden = true;
        return;
      }
      if (projectCheckError && projectCheckError.project === state.project) {
        checkResultBox.hidden = false;
        checkResultBox.dataset.tone = 'warn';
        const head = ui.h('div', 'un-geap-inline-check-head');
        head.append(
          svgIcon(document, 'warning', 14, 'un-geap-icon'),
          ui.h('strong', '', i18n.t('ui.project.checkErrHead', { project: state.project })),
        );
        const retryBtn = ui.button(i18n.t('ui.project.recheckBtn'), {
          size: 'sm',
          onClick: () => checkButton.click(),
        });
        retryBtn.disabled = working || state.busy;
        head.append(retryBtn);
        checkResultBox.append(
          head,
          ui.h('p', 'un-geap-desc', `${i18n.t('ui.project.checkErrHint')} ${projectCheckError.error}`),
        );
        return;
      }
      if (!projectCheck || projectCheck.project !== state.project) {
        checkResultBox.hidden = true;
        return;
      }

      const verified = projectCheck.billingEnabled === true && projectCheck.apiEnabled === true;
      if (verified) {
        // 卡片已亮整圈绿边，不再常驻展示重复的绿色检查横条；仅在刚主动点过检查时留一句轻提示
        checkResultBox.hidden = true;
        if (freshlyCheckedOk) {
          checkOkNote.textContent = i18n.t('ui.project.checkOkNote');
          checkOkNote.hidden = false;
        }
        return;
      }

      checkResultBox.hidden = false;
      checkResultBox.dataset.tone = projectCheck.billingEnabled === false ? 'danger' : 'warn';

      const stateText = (val: boolean | null) => i18n.t(
        val == null ? 'ui.project.unknown' : val ? 'ui.project.stateEnabled' : 'ui.project.stateDisabled',
      );
      const stateIcon = (val: boolean | null): IconId =>
        val === true ? 'check-circle' : val === false ? 'x-circle' : 'warning';

      const items = ui.h('div', 'un-geap-check-items');
      const addItem = (iconId: IconId, label: string, value: string) => {
        const span = ui.h('span', 'un-geap-check-item');
        span.append(svgIcon(document, iconId, 14, 'un-geap-icon'), document.createTextNode(`${label}：`), ui.h('strong', '', value));
        items.append(span);
      };
      addItem(stateIcon(projectCheck.billingEnabled), i18n.t('ui.project.checkBoxBilling'), stateText(projectCheck.billingEnabled));
      addItem(stateIcon(projectCheck.apiEnabled), i18n.t('ui.project.checkBoxApi'), stateText(projectCheck.apiEnabled));
      const monChecked = projectCheck.monitoring === 'enabled' || projectCheck.monitoring === 'disabled';
      addItem(
        projectCheck.monitoring === 'enabled' ? 'check-circle' : 'warning',
        i18n.t('ui.project.checkBoxMonitor'),
        projectCheck.monitoring === 'enabled'
          ? i18n.t('ui.project.stateEnabled')
          : projectCheck.monitoring === 'disabled'
            ? i18n.t('ui.project.checkBoxOptional')
            : i18n.t('ui.project.unknown'),
      );
      checkResultBox.append(items);

      if (!monChecked && projectCheck.monitoring) {
        const monKey = `ui.service.${projectCheck.monitoring}` as Parameters<typeof i18n.t>[0];
        const monNote = i18n.t(monKey);
        if (monNote !== monKey) checkResultBox.append(ui.h('p', 'un-geap-desc', monNote));
      }

      const actBar = ui.rowbar();
      const inlineEnableBtn = ui.button(i18n.t('ui.project.enableNowBtn'), {
        variant: 'primary',
        size: 'sm',
        onClick: triggerEnableApi,
      });
      inlineEnableBtn.disabled = working || state.busy || state.pending || !state.session;
      const recheckBtn = ui.button(i18n.t('ui.project.recheckBtn'), {
        size: 'sm',
        onClick: () => checkButton.click(),
      });
      recheckBtn.disabled = working || state.busy;
      actBar.append(inlineEnableBtn, recheckBtn);
      checkResultBox.append(actBar);
    }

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
        primarySupportedNote.textContent = '';
        regionWarnBanner.textContent = '';
      }

      const escalatePriorityEnabled = state.escalatePriorityOn429 === true;
      escalatePriorityToggle.setChecked(escalatePriorityEnabled);
      escalatePriorityToggle.input.disabled = working || state.busy;

      const fallbackModelEnabled = state.fallbackModelOn429 === true;
      const fallbackModelValue = state.fallbackModel ?? '';
      const defaultFallback = state.defaultFallbackModel || 'gemini-3.8-flash';
      const activeFallback = fallbackModelValue || defaultFallback;
      const sameModel = activeFallback === state.model;
      fallbackModelDesc.textContent = i18n.t(fallbackModelEnabled && sameModel ? 'ui.routing.sameModel' : 'ui.routing.fallbackShort');
      escalatePriorityDesc.textContent = i18n.t(fallbackModelEnabled && !sameModel
        ? 'ui.routing.prioritySkipped' : 'ui.routing.escalateShort');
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

      usageTierLink.href = state.project
        ? `https://console.cloud.google.com/agent-platform/dashboard?project=${encodeURIComponent(state.project)}`
        : 'https://console.cloud.google.com/agent-platform/dashboard';

      // 折叠尾部改用单行静默文本摘要，仅在触发 429 异常或开启 1.8x 加价急救时追加一枚提示胶囊
      const summaryParts = [primary];
      if (fallbackModelEnabled && !sameModel) {
        summaryParts.push(i18n.t('ui.routing.summaryBackup', { model: activeFallback }));
      }
      if (enabled) {
        summaryParts.push(i18n.t('ui.routing.summaryFailover'));
      }
      if (summaryParts.length === 1 && !escalatePriorityEnabled) {
        summaryParts.push(i18n.t('ui.routing.singleRegion'));
      }
      routingFold.badgeWrap.replaceChildren(
        ui.h('span', 'un-geap-fold-summary-text', summaryParts.join(' · ')),
      );
      if (escalatePriorityEnabled && !(fallbackModelEnabled && !sameModel)) {
        routingFold.badgeWrap.append(makePill(ui, i18n.t('ui.routing.summaryPriority'), 'warn', { noDot: true }));
      }
      if (lastDiagThrottled && !fallbackModelEnabled) {
        routingFold.badgeWrap.append(makePill(ui, 'HTTP 429', 'danger', { mono: true, icon: 'warning' }));
      }

      if (!enabled) return;
      const chain = failoverCandidates(primary, custom, supported);
      const disabled = working || state.busy;
      const sig = JSON.stringify([primary, custom, supported]);
      if (sig !== lastFailoverSignature) {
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
            disabled: isPrimary || disabled,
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
          box.input.dataset.loc = preset.id;
          failoverGrid.append(box.el);
        }
      } else {
        for (const input of failoverGrid.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
          input.disabled = input.dataset.loc === primary || disabled;
        }
      }
    }

    function paint() {
      if (!state) return;
      const hasDraftDiff = Boolean(state.signedIn && project.value.trim() !== state.project);
      const projectVerified = Boolean(
        state.signedIn && state.project && !hasDraftDiff
        && projectCheck && projectCheck.project === state.project
        && projectCheck.billingEnabled === true && projectCheck.apiEnabled === true,
      );
      const hasCheckIssue = Boolean(
        state.signedIn && state.project && !hasDraftDiff && (
          (projectCheckError && projectCheckError.project === state.project)
          || (projectCheck && projectCheck.project === state.project && !projectVerified)
        ),
      );

      // Step 1: Google Account (pending authorization overrides signed-in ready state so old email never looks stuck)
      const authReady = state.signedIn && !state.pending;
      authCard.classList.toggle('is-ready', authReady);
      authCard.classList.toggle('is-pending', state.pending);
      authCard.classList.toggle('is-active', !state.signedIn && !state.pending);
      authCard.classList.toggle('is-compact', authReady && !authManageOpen);
      authHead.stepEl.textContent = authReady ? '✓' : '1';
      authHead.descEl.hidden = authReady && !authManageOpen;
      authBody.hidden = authReady && !authManageOpen;
      authManageBtn.textContent = i18n.t(authManageOpen ? 'ui.auth.collapseBtn' : 'ui.auth.manageBtn');

      authHead.badges.replaceChildren();
      if (state.pending) {
        authHead.badges.append(makePill(ui, i18n.t('ui.auth.statusPending'), 'warn'));
      } else if (state.signedIn) {
        if (state.email) {
          authHead.badges.append(ui.h('span', 'un-geap-email-plain', maskEmail(state.email)));
        }
      } else {
        authHead.badges.append(makePill(ui, i18n.t('ui.auth.statusSignedOut'), 'plain'));
      }
      if (state.customClient) {
        authHead.badges.append(makePill(ui, i18n.t('ui.auth.customOAuthChip'), 'accent', { noDot: true }));
      }
      if (authReady) {
        authHead.badges.append(authManageBtn);
      }

      // Step 2: Project (green border when verified; omit duplicate project ID & redundant check pill when ready)
      projectCard.classList.toggle('is-later', !state.signedIn);
      projectCard.classList.toggle('is-ready', projectVerified);
      projectCard.classList.toggle('is-warn', hasDraftDiff || hasCheckIssue);
      projectCard.classList.toggle('is-active', state.signedIn && !projectVerified && !hasDraftDiff && !hasCheckIssue);
      projectHead.stepEl.textContent = projectVerified ? '✓' : '2';
      projectHead.descEl.hidden = !state.signedIn || projectVerified;
      projectBody.hidden = !state.signedIn;

      projectHead.badges.replaceChildren();
      if (!state.signedIn) {
        projectHead.badges.append(makePill(ui, i18n.t('ui.project.laterHint'), 'plain', { noDot: true }));
      } else if (hasDraftDiff) {
        projectHead.badges.append(makePill(ui, i18n.t('ui.project.draftPill'), 'warn', { icon: 'warning' }));
      } else if (!projectVerified) {
        if (state.project) {
          projectHead.badges.append(
            makePill(
              ui,
              i18n.t(hasCheckIssue ? 'ui.project.needEnablePill' : 'ui.project.pendingCheckPill'),
              hasCheckIssue ? 'warn' : 'plain',
            ),
          );
        } else {
          projectHead.badges.append(makePill(ui, i18n.t('ui.project.none'), 'plain'));
        }
      }

      // Step 3: Billing, API Enablement & Test
      const setupLater = !state.signedIn || !state.project;
      setupCard.classList.toggle('is-later', setupLater);
      setupCard.classList.toggle('is-ready', projectVerified && !lastDiagThrottled);
      setupCard.classList.toggle('is-active', !setupLater && !projectVerified);
      setupCard.classList.toggle('is-danger', Boolean(lastDiagThrottled && !state.fallbackModelOn429));
      setupHead.stepEl.textContent = projectVerified ? '✓' : '3';
      setupHead.descEl.hidden = setupLater;
      setupBody.hidden = setupLater;
      setupHead.badges.replaceChildren(
        setupLater
          ? makePill(ui, i18n.t('ui.setup.laterHint'), 'plain', { noDot: true })
          : billingLink,
      );

      if (projectVerified) {
        if (billingConfigWrap.parentElement !== reconfigFold.el) {
          reconfigFold.el.append(billingConfigWrap);
        }
        reconfigFold.el.hidden = false;
      } else {
        if (billingConfigWrap.parentElement !== setupBody) {
          setupBody.prepend(billingConfigWrap);
        }
        reconfigFold.el.hidden = true;
      }

      for (const button of buttons) button.disabled = working || state.busy;
      const locked = state.storage === 'locked' || state.storage === 'migration';
      const criticalNotice = locked || state.storage === 'memory' || (state.draftLogin && (state.signedIn || state.customClient));
      const notice = locked ? i18n.t(state.storage === 'migration' ? 'ui.auth.migration' : 'ui.auth.locked')
        : state.storage === 'memory' ? i18n.t('ui.auth.memory')
        : state.draftLogin && (state.signedIn || state.customClient) ? i18n.t('ui.auth.draft') : '';
      storageNotice.hidden = !notice;
      storageNotice.classList.toggle('is-warn', Boolean(criticalNotice));
      if (storageNotice.textContent !== notice) storageNotice.textContent = notice;

      customOAuth.hidden = locked || !!state.managedClient;
      resetClientButton.disabled ||= !state.customClient;
      location.disabled = working || state.busy;
      billing.disabled = project.disabled = projects.disabled = working || state.busy;
      enableButton.disabled ||= state.pending || !state.session;
      monitorToggle.input.disabled = enableButton.disabled || !state.signedIn;
      loginButton.disabled ||= !state.configured;
      loginButton.textContent = state.pending
        ? i18n.t('ui.auth.reopenAuth')
        : state.signedIn
          ? i18n.t('ui.auth.switchAccount')
          : i18n.t('ui.auth.signIn');
      logoutButton.hidden = !state.signedIn;
      revokeButton.hidden = !state.signedIn || !state.session || state.pending;
      cancelButton.hidden = !state.pending;
      revertProjectButton.hidden = !hasDraftDiff || !state.project;
      saveButton.classList.toggle('is-emphasized', hasDraftDiff);
      checkButton.classList.toggle('is-emphasized', Boolean(state.signedIn && state.project && !hasDraftDiff && !projectCheck));

      for (const button of [listButton, saveButton, checkButton, createButton, accountsButton, enableButton]) {
        button.disabled ||= !state.signedIn;
      }
      saveButton.disabled ||= !project.value.trim();
      checkButton.disabled ||= !project.value.trim();
      testButton.disabled ||= !state.signedIn || !state.project || !state.model;
      diagnoseButton.disabled ||= !state.signedIn || !state.project || !state.model;
      progress.textContent = state.progress ?? '';
      loginLink.hidden = !state.pending || !loginLink.hasAttribute('href');

      paintInlineCheck(hasDraftDiff);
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
      if (signal.aborted) return;
      if (refreshing) {
        pendingRefresh = true;
        return;
      }
      pendingRefresh = false;
      refreshing = true;
      const seq = ++refreshSeq;
      try {
        const next = await invoke<Status>('status');
        if (signal.aborted || seq !== refreshSeq) return;
        if (state && (state.session !== next.session || state.project !== next.project)) {
          monitorToggle.setChecked(false);
          invalidateProjectCheck();
          if (!working) message.textContent = '';
        }
        if (state?.session && next.session && state.session !== next.session) resetLocalUi(false);
        if (state && (state.model !== next.model || state.project !== next.project || state.email !== next.email || state.session !== next.session
          || state.location !== next.location || state.serviceTier !== next.serviceTier
          || (state.pending && !next.pending))) {
          clearTest();
          emitEntryChanged(name);
          diagBox.replaceChildren();
          diagBox.hidden = true;
          lastDiagThrottled = false;
        }
        state = next;
        i18n.applyOverlay(state.localeOverlay);
        authTip.setLabel(i18n.t('ui.auth.tipLabel'));
        authTip.setText(i18n.t('ui.auth.desc'));
        projectTip.setLabel(i18n.t('ui.project.tipLabel'));
        projectTip.setText(i18n.t('ui.project.tipBody'));
        routingTip.setLabel(i18n.t('ui.routing.tipLabel'));
        routingTip.setText(i18n.t('ui.routing.desc'));
        failoverTip.setLabel(i18n.t('ui.routing.failoverTipLabel'));
        failoverTip.setText(i18n.t('ui.routing.failoverDesc'));
        escalateTip.setLabel(i18n.t('ui.routing.escalateTipLabel'));
        escalateTip.setText(i18n.t('ui.routing.escalatePriorityDesc'));
        fallbackTip.setLabel(i18n.t('ui.routing.fallbackTipLabel'));
        fallbackTip.setText(i18n.t('ui.routing.fallbackModelDesc'));

        if (wasSignedIn && !state.signedIn) {
          resetLocalUi(false);
        }
        wasSignedIn = state.signedIn;
        if (state.project !== syncedProject) {
          syncedProject = state.project;
          if (document.activeElement !== project) project.value = state.project;
        }
        // 从后端持久化状态恢复已核实记录，刷新页面后绿边不丢失
        if (state.signedIn && state.project && state.readiness && state.readiness.project === state.project) {
          if (!projectCheckError || projectCheckError.project !== state.project) {
            projectCheck = state.readiness;
          }
        } else if (state.readiness === null && projectCheck && projectCheck.project !== state.project) {
          projectCheck = null;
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
        if (pendingRefresh && !signal.aborted) {
          pendingRefresh = false;
          void refresh();
        }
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
    let idleTicks = 0;
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && !signal.aborted) {
          idleTicks = 0;
          void refresh();
        }
      }, { signal });
    }
    ctx.interval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const active = Boolean(state?.pending || state?.busy);
      if (!active && (++idleTicks % 5 !== 0)) return;
      if (active) idleTicks = 0;
      void refresh();
    }, 2000);
  },
};

export default {
  panels: { google: googlePanel, 'model-studio': modelStudioPanel, balance: balancePanel },
} satisfies WebUiClientBundle;
