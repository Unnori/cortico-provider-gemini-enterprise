import type { WebUiPanel } from 'cortico/web/shared/client-panel.ts';
import { onEntryChanged, onSessionCleared } from './session-bus.ts';
import { createClientI18n } from './i18n.ts';
import { makeExtLink, makeKvItem, makePill } from './ui-kit.ts';
import { monitoringCard } from './monitoring-card.ts';

interface BillingStatus {
  status: 'signed-out' | 'no-project' | 'unavailable';
  project: string;
  remaining: null;
  currency?: string | null;
  billingEnabled?: boolean;
  billingAccount?: string | null;
  billingAccountDisplayName?: string | null;
  billingAccountOpen?: boolean | null;
  creditsUrl: string;
  reportsUrl?: string;
  budgetsUrl?: string;
  usageTierUrl?: string;
  localeOverlay?: Record<string, string>;
}

export const balancePanel: WebUiPanel = {
  async mount(ctx) {
    const { ui, root, signal } = ctx;
    const name = ctx.scope.instance;
    if (!name) return;
    const i18n = createClientI18n(ctx.language);
    root.classList.add('un-geap-root');

    const card = ui.h('section', 'un-geap-card is-ticket');
    const head = ui.h('div', 'un-geap-card-head');
    const headMain = ui.h('div', 'un-geap-head-main');
    const title = ui.h('div', 'un-geap-card-title', i18n.t('ui.balance.title'));
    const desc = ui.h('p', 'un-geap-desc', i18n.t('ui.balance.desc'));
    headMain.append(title, desc);
    const headRight = ui.h('div', 'un-geap-badges');
    const refresh = ui.button(i18n.t('ui.balance.readBtn'), {
      size: 'sm',
      onClick: () => { void show(); },
    });
    headRight.append(makePill(ui, i18n.t('ui.balance.notQueried'), 'plain'), refresh);
    head.append(headMain, headRight);

    const divider = ui.h('hr', 'un-geap-divider');
    const grid = ui.h('div', 'un-geap-kv-grid');
    grid.append(
      makeKvItem(ui, i18n.t('ui.balance.remainingLabel'), i18n.t('ui.balance.notExposed'), { muted: true }),
      makeKvItem(ui, i18n.t('ui.balance.billingStatusLabel'), i18n.t('ui.balance.clickToRead'), { muted: true }),
    );

    const links = ui.rowbar();
    const creditsLink = makeExtLink(ui, i18n.t('ui.balance.creditsLink'), 'https://console.cloud.google.com/billing/credits');
    const reportsLink = makeExtLink(ui, i18n.t('ui.balance.reportsLink'), 'https://console.cloud.google.com/billing/reports');
    const budgetsLink = makeExtLink(ui, i18n.t('ui.balance.budgetsLink'), 'https://console.cloud.google.com/billing/budgets');
    const usageTierLink = makeExtLink(ui, i18n.t('ui.balance.usageTierLink'), 'https://console.cloud.google.com/agent-platform/dashboard');
    links.append(creditsLink, reportsLink, budgetsLink, usageTierLink);

    const hint = ui.h('p', 'un-geap-desc', i18n.t('ui.balance.hint'));
    const message = ui.msgline();

    card.append(head, divider, grid, links, hint);
    root.append(monitoringCard(ctx, name), card, message);
    let billingRevision = 0;

    function safeConsoleHref(value: string | undefined, fallback: string): string {
      if (!value) return fallback;
      try {
        const parsed = new URL(value);
        if (parsed.origin === 'https://console.cloud.google.com') return parsed.href;
      } catch { /* fallback */ }
      return fallback;
    }

    function updateExtLinkLabel(link: HTMLAnchorElement, label: string) {
      const first = link.firstChild;
      if (first && first.nodeType === Node.TEXT_NODE) first.textContent = label;
    }

    function resetView(signedOut: boolean) {
      billingRevision++;
      refresh.disabled = false;
      card.classList.remove('is-ready');
      creditsLink.href = 'https://console.cloud.google.com/billing/credits';
      reportsLink.href = 'https://console.cloud.google.com/billing/reports';
      budgetsLink.href = 'https://console.cloud.google.com/billing/budgets';
      usageTierLink.href = 'https://console.cloud.google.com/agent-platform/dashboard';
      headRight.replaceChildren(makePill(ui, i18n.t(signedOut ? 'ui.balance.pillSignedOut' : 'ui.balance.notQueried'), 'plain'), refresh);
      grid.replaceChildren(
        makeKvItem(ui, i18n.t('ui.balance.statusLabel'), i18n.t(signedOut ? 'ui.balance.signInFirst' : 'ui.balance.clickToRead'), { muted: true }),
      );
      message.textContent = '';
      message.classList.remove('bad');
    }

    ctx.own(onSessionCleared(instance => {
      if (instance === name) resetView(true);
    }));
    ctx.own(onEntryChanged(instance => {
      if (instance === name) resetView(false);
    }));

    async function show() {
      if (signal.aborted || refresh.disabled) return;
      const current = ++billingRevision;
      refresh.disabled = true;
      message.textContent = '';
      message.classList.remove('bad');
      try {
        const state = await ctx.invoke<BillingStatus>('billing-status', [{ name }]);
        if (signal.aborted || current !== billingRevision) return;
        i18n.applyOverlay(state.localeOverlay);

        title.textContent = i18n.t('ui.balance.title');
        desc.textContent = i18n.t('ui.balance.desc');
        refresh.textContent = i18n.t('ui.balance.readBtn');
        hint.textContent = i18n.t('ui.balance.hint');
        updateExtLinkLabel(creditsLink, i18n.t('ui.balance.creditsLink'));
        updateExtLinkLabel(reportsLink, i18n.t('ui.balance.reportsLink'));
        updateExtLinkLabel(budgetsLink, i18n.t('ui.balance.budgetsLink'));
        updateExtLinkLabel(usageTierLink, i18n.t('ui.balance.usageTierLink'));

        creditsLink.href = safeConsoleHref(state.creditsUrl, 'https://console.cloud.google.com/billing/credits');
        reportsLink.href = safeConsoleHref(state.reportsUrl, 'https://console.cloud.google.com/billing/reports');
        budgetsLink.href = safeConsoleHref(state.budgetsUrl, 'https://console.cloud.google.com/billing/budgets');
        usageTierLink.href = safeConsoleHref(state.usageTierUrl, 'https://console.cloud.google.com/agent-platform/dashboard');

        card.classList.toggle('is-ready', state.status === 'unavailable' && state.billingEnabled === true);
        const nextPill = state.status === 'signed-out'
          ? makePill(ui, i18n.t('ui.balance.pillSignedOut'), 'plain')
          : state.status === 'no-project'
            ? makePill(ui, i18n.t('ui.balance.pillNoProject'), 'warn', { icon: 'warning' })
            : state.billingEnabled
              ? makePill(ui, i18n.t('ui.balance.pillEnabled'), 'ok', { icon: 'check-circle' })
              : makePill(ui, i18n.t('ui.balance.pillDisabled'), 'danger', { icon: 'x-circle' });
        headRight.replaceChildren(nextPill, refresh);

        grid.replaceChildren();
        if (state.status === 'signed-out') {
          grid.append(makeKvItem(ui, i18n.t('ui.balance.statusLabel'), i18n.t('ui.balance.signInFirst'), { muted: true }));
          return;
        }
        if (state.status === 'no-project') {
          grid.append(makeKvItem(ui, i18n.t('ui.balance.statusLabel'), i18n.t('ui.balance.selectProjectFirst'), { muted: true }));
          return;
        }

        const accountTitle = state.billingAccountDisplayName || state.billingAccount || i18n.t('ui.balance.accountNone');
        const accountSub = state.billingAccountDisplayName && state.billingAccount ? state.billingAccount : undefined;
        const openSuffix = state.billingAccountOpen === true
          ? i18n.t('ui.balance.accountOpen')
          : state.billingAccountOpen === false
            ? i18n.t('ui.balance.accountClosed')
            : '';
        const currencyLabel = state.currency
          ? (openSuffix ? `${state.currency} · ${openSuffix}` : state.currency)
          : (openSuffix || i18n.t('ui.balance.accountUnknown'));

        grid.append(
          makeKvItem(ui, i18n.t('ui.balance.projectLabel'), state.project, { mono: true }),
          makeKvItem(ui, i18n.t('ui.balance.accountLabel'), accountTitle, { mono: !state.billingAccountDisplayName, sub: accountSub }),
          makeKvItem(ui, i18n.t('ui.balance.currencyLabel'), currencyLabel),
          makeKvItem(ui, i18n.t('ui.balance.remainingLabel'), i18n.t('ui.balance.unavailableApi'), { muted: true, sub: i18n.t('ui.balance.useLinksBelow') }),
        );
      } catch (error) {
        if (!signal.aborted && current === billingRevision) {
          message.textContent = String(error);
          message.classList.add('bad');
        }
      } finally {
        if (!signal.aborted && current === billingRevision) refresh.disabled = false;
      }
    }
  },
};
