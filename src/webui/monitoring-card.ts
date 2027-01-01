import type { WebUiPanelContext } from 'cortico/web/shared/client-panel.ts';
import type { MonitoringIssue, MonitoringResult, MonitoringSnapshot } from '../monitoring.ts';
import type { MonitoringActivation } from '../cloud.ts';
import { createClientI18n, type ClientLocaleKey } from './i18n.ts';
import { onEntryChanged, onSessionCleared } from './session-bus.ts';
import { makeExtLink, makeInfoTip, makeKvItem, makePill } from './ui-kit.ts';

const issueLabels: Record<MonitoringIssue, ClientLocaleKey> = {
  'quota-project': 'ui.service.quota-project',
  disabled: 'ui.monitor.disabled', permission: 'ui.monitor.permission', auth: 'ui.monitor.auth',
  throttled: 'ui.monitor.throttledApi', partial: 'ui.monitor.partial', unavailable: 'ui.monitor.unavailable',
};

export function monitoringCard(ctx: WebUiPanelContext, name: string): HTMLElement {
  const { ui, signal } = ctx;
  const i18n = createClientI18n(ctx.language);
  const { t } = i18n;
  const locale = i18n.isZh ? 'zh-CN' : 'en-US';
  const number = new Intl.NumberFormat(locale).format;
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 }).format;
  const time = new Intl.DateTimeFormat(locale, {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format;
  const card = ui.h('section', 'un-geap-card');
  const header = ui.h('div', 'un-geap-card-head');
  const headMain = ui.h('div', 'un-geap-head-main');
  const title = ui.h('div', 'un-geap-card-title');
  const titleText = document.createTextNode('');
  const monitorTip = makeInfoTip(ui, t('ui.monitor.tipLabel'), `${t('ui.monitor.desc')} ${t('ui.monitor.limitHint')}`, signal);
  title.append(titleText, monitorTip.el);
  const desc = ui.h('p', 'un-geap-desc');
  headMain.append(title, desc);
  const controls = ui.h('div', 'un-geap-badges un-geap-monitor-actions');
  const hours = ui.select({
    value: '12',
    options: [1, 12, 24].map(n => ({ value: String(n), label: t('ui.monitor.hours', { hours: n }) })),
  });
  const read = ui.button(t('ui.monitor.read'), { size: 'sm', onClick: () => { void load(); } });
  const result = ui.h('div', 'un-geap-monitor-result');
  const notice = ui.msgline();
  const actions = ui.h('div', 'un-geap-badges un-geap-monitor-repair');
  notice.setAttribute('role', 'status');
  result.setAttribute('aria-live', 'polite');
  controls.append(hours, read);
  header.append(headMain, controls);
  card.append(header, result, notice, actions);

  let revision = 0;
  function reset() {
    titleText.textContent = t('ui.monitor.title');
    desc.textContent = t('ui.monitor.shortDesc');
    monitorTip.setLabel(t('ui.monitor.tipLabel'));
    monitorTip.setText(`${t('ui.monitor.desc')} ${t('ui.monitor.limitHint')}`);
    read.textContent = t('ui.monitor.read');
    read.disabled = false;
    hours.disabled = false;
    actions.replaceChildren();
    hours.setAttribute('aria-label', t('ui.monitor.interval'));
    for (const option of hours.options) option.text = t('ui.monitor.hours', { hours: option.value });
    result.replaceChildren();
    notice.textContent = '';
    notice.classList.remove('bad');
  }
  reset();
  const clear = () => { revision++; reset(); };
  hours.addEventListener('change', clear, { signal });
  const invalidate = (instance: string) => { if (instance === name) clear(); };
  ctx.own(onSessionCleared(invalidate));
  ctx.own(onEntryChanged(invalidate));

  function render(data: MonitoringSnapshot, activation?: string) {
    const { limits: { standard, priority }, throughput, requests, issues } = data;
    const tier = standard && /^TIER_(\d+)_LIMIT$/.exec(standard.type)?.[1];
    const scope = ui.h('div', 'un-geap-badges');
    scope.append(
      makePill(ui, `Usage Tier ${tier ?? '-'}`, tier ? 'accent' : 'plain', { noDot: true }),
      ui.h('span', 'un-geap-desc', `${data.project} / ${data.model}`),
    );
    result.append(scope, ui.h('p', 'un-geap-desc', t('ui.monitor.window', { start: time(data.start), end: time(data.end) })));
    const grid = ui.h('div', 'un-geap-kv-grid');
    const add = (key: ClientLocaleKey, value?: string, sub?: string) => {
      grid.append(makeKvItem(ui, t(key), value ?? t('ui.monitor.empty'), { muted: !value, sub }));
    };
    const limit = (key: ClientLocaleKey, row: typeof standard) => {
      if (!row) return add(key);
      const tpm = row.unit === 'TPS' ? ` ≈ ${number(row.value * 60)} TPM` : '';
      add(key, `${number(row.value)} ${row.unit}${tpm}`, `${row.type} · ${time(row.at)}`);
    };
    if (!issues.limits) {
      limit('ui.monitor.standard', standard);
      limit('ui.monitor.priority', priority);
    }
    if (!issues.throughput) {
      add('ui.monitor.latest', throughput ? `${number(throughput.last)} TPM` : undefined, throughput ? time(throughput.lastAt) : undefined);
      add('ui.monitor.peak', throughput ? `${number(throughput.peak)} TPM` : undefined, throughput ? time(throughput.peakAt) : undefined);
    }
    if (!issues.requests) {
      const rate = requests?.total ? ` · ${percent(requests.throttled / requests.total)}` : '';
      add('ui.monitor.throttled', requests ? `${number(requests.throttled)} / ${number(requests.total)}${rate}` : undefined,
        requests ? time(requests.lastAt) : undefined);
      add('ui.monitor.downgraded', requests ? number(requests.downgraded) : undefined,
        requests ? t('ui.monitor.down429', { count: number(requests.downgraded429) }) : undefined);
    }
    if (grid.childElementCount) result.append(grid);
    const peak = throughput?.standardPeak;
    if (standard?.unit === 'TPS' && standard.value > 0 && peak != null) {
      result.append(ui.h('p', 'un-geap-desc', t('ui.monitor.ratio', {
        peak: number(peak), ratio: percent(peak / (standard.value * 60)),
      })));
    }
    const problems = new Map<MonitoringIssue, string[]>();
    for (const metric of ['limits', 'throughput', 'requests'] as const) {
      const issue = issues[metric];
      if (issue === 'disabled' && data.diagnosis) continue;
      if (issue) problems.set(issue, [...(problems.get(issue) ?? []), t(`ui.monitor.${metric}`)]);
    }
    const messages = [...problems].map(([issue, fields]) => `${fields.join(' / ')}: ${t(issueLabels[issue])}`);
    if (data.diagnosis) {
      const { state } = data.diagnosis;
      messages.unshift(t(`ui.service.${state}`));
      if (state === 'disabled' && activation) {
        const at = revision;
        const button = ui.button(t('ui.monitor.enable'), {
          size: 'sm', variant: 'primary', onClick: () => void enable(button, at, data.project, activation),
        });
        actions.append(button);
      }
      if (state !== 'other-project' && state !== 'other-service' && state !== 'usage-disabled') {
        actions.append(makeExtLink(ui, t('ui.monitor.console'),
          `https://console.cloud.google.com/apis/library/monitoring.googleapis.com?project=${encodeURIComponent(data.project)}`));
      }
    }
    notice.classList.toggle('bad', messages.length > 0 && data.diagnosis?.state !== 'disabled');
    notice.textContent = messages.join(' ');
  }

  async function enable(button: HTMLButtonElement, at: number, project: string, activation: string) {
    const stale = () => signal.aborted || revision !== at;
    if (stale() || button.disabled || read.disabled) return;
    button.disabled = read.disabled = hours.disabled = true;
    try {
      const confirmed = await ui.confirm({ title: t('ui.monitor.enableTitle'), body: t('ui.monitor.enableBody', { project }) });
      if (!confirmed || stale()) return;
      notice.textContent = t('ui.monitor.enabling');
      button.remove();
      const { monitoring } = await ctx.invoke<{ monitoring: MonitoringActivation }>('enable-monitoring',
        [{ name, project, activation, confirmed: true }]);
      if (stale()) return;
      const done = monitoring === 'enabled' || monitoring === 'already';
      if (done || monitoring === 'stale') actions.replaceChildren();
      notice.classList.toggle('bad', !done && monitoring !== 'pending');
      notice.textContent = t(`ui.service.${monitoring}`);
    } catch {
      if (stale()) return;
      notice.classList.add('bad');
      notice.textContent = t('ui.service.unavailable');
    } finally {
      if (!stale()) {
        button.disabled = read.disabled = hours.disabled = false;
        (button.isConnected ? button : read).focus({ preventScroll: true });
      }
    }
  }

  async function load() {
    if (signal.aborted || read.disabled) return;
    const current = ++revision;
    read.disabled = true;
    actions.replaceChildren();
    result.replaceChildren();
    notice.classList.remove('bad');
    notice.textContent = t('ui.monitor.reading');
    try {
      const query = { name, hours: Number(hours.value) };
      let reply = await ctx.invoke<MonitoringResult>('monitoring-status', [query]);
      if (signal.aborted || current !== revision) return;
      if (reply.status === 'consent-required') {
        notice.textContent = '';
        const consent = await ui.confirm({ title: t('ui.monitor.consentTitle'), body: t('ui.monitor.consentBody') });
        if (signal.aborted || current !== revision) return;
        if (!consent) { reset(); return; }
        reply = await ctx.invoke<MonitoringResult>('monitoring-status', [{ ...query, consent: reply.session }]);
      }
      if (signal.aborted || current !== revision) return;
      i18n.applyOverlay(reply.localeOverlay);
      reset();
      if (reply.status === 'ready') render(reply.snapshot, reply.activation);
      else notice.textContent = t(reply.status === 'consent-required' ? 'ui.monitor.consentTitle'
        : reply.status === 'signed-out' ? 'ui.balance.signInFirst'
        : reply.status === 'no-project' ? 'ui.balance.selectProjectFirst' : 'ui.monitor.noModel');
    } catch {
      if (signal.aborted || current !== revision) return;
      read.disabled = false;
      notice.classList.add('bad');
      notice.textContent = t('ui.monitor.unavailable');
    }
  }
  return card;
}
