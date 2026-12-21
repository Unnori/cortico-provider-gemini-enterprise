import type { WebUiPanelContext } from 'cortico/web/shared/client-panel.ts';
import { svgIcon, type IconId } from './icons.ts';

/**
 * Host-first semantic tones mapped directly onto Cortico / Coopanion theme tokens
 * (--accent, --ok, --warn, --danger, --ink-soft).
 */
export type SemanticTone = 'accent' | 'ok' | 'warn' | 'danger' | 'plain';

export function makePill(
  ui: WebUiPanelContext['ui'],
  text: string,
  tone: SemanticTone = 'plain',
  opts?: { mono?: boolean; noDot?: boolean; icon?: IconId },
): HTMLSpanElement {
  const hasIcon = Boolean(opts?.icon);
  const cls = `un-geap-pill${opts?.mono ? ' mono' : ''}${opts?.noDot || hasIcon ? ' no-dot' : ''}`;
  const el = ui.h('span', cls);
  el.dataset.tone = tone;
  if (opts?.icon) {
    el.append(svgIcon(document, opts.icon, 13, 'un-geap-icon'));
  }
  el.append(document.createTextNode(text));
  return el;
}

export function makeExtLink(
  ui: WebUiPanelContext['ui'],
  label: string,
  href?: string,
): HTMLAnchorElement {
  const link = ui.h('a', 'un-geap-link');
  if (href) link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.append(document.createTextNode(label), svgIcon(document, 'arrow-up-right', 13, 'un-geap-icon'));
  return link;
}

export function makeKvItem(
  ui: WebUiPanelContext['ui'],
  label: string,
  value: string,
  opts?: { mono?: boolean; muted?: boolean; sub?: string },
): HTMLDivElement {
  const item = ui.h('div', 'un-geap-kv-item');
  const valCls = `un-geap-kv-value${opts?.mono ? ' mono' : ''}${opts?.muted ? ' muted' : ''}`;
  item.append(ui.h('div', 'un-geap-kv-label', label), ui.h('div', valCls, value));
  if (opts?.sub) item.append(ui.h('div', 'un-geap-kv-sub', opts.sub));
  return item;
}

/**
 * Collapsible disclosure drawer with an optical bundled SVG caret inside `<summary>`,
 * avoiding misaligned native `list-style-position: outside` disclosure triangles.
 */
export function makeFold(
  ui: WebUiPanelContext['ui'],
  label: string,
): { el: HTMLDetailsElement; summary: HTMLElement; labelEl: HTMLSpanElement; badgeWrap: HTMLSpanElement } {
  const el = ui.h('details', 'un-geap-fold');
  const summary = ui.h('summary', 'un-geap-fold-summary');
  const caret = svgIcon(document, 'caret-right', 13, 'un-geap-icon un-geap-fold-caret');
  const labelEl = ui.h('span', 'un-geap-fold-label', label);
  const badgeWrap = ui.h('span', 'un-geap-fold-tail');
  summary.append(caret, labelEl, badgeWrap);
  el.append(summary);
  return { el, summary, labelEl, badgeWrap };
}
