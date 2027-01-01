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

let nextTipSeq = 0;
const wiredTipDocs = new WeakSet<Document>();

function ensureTipDocListeners(doc: Document): void {
  if (wiredTipDocs.has(doc)) return;
  wiredTipDocs.add(doc);

  const supportsPopover = typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;
  if (supportsPopover) {
    const probe = doc.createElement('div') as HTMLElement & { popover?: string };
    try {
      probe.popover = 'hint';
    } catch { /* ignore unsupported value */ }
    if (probe.popover !== 'hint') {
      doc.addEventListener('beforetoggle', (event) => {
        const target = event.target as (HTMLElement & { popover?: string }) | null;
        const newState = (event as Event & { newState?: string }).newState;
        if (!target || newState !== 'open') return;
        if (target.getAttribute?.('popover') === 'hint' && target.classList?.contains('un-geap-tip-pop')) {
          target.popover = 'auto';
        }
      }, true);
    }
    doc.addEventListener('toggle', (event) => {
      const target = event.target as HTMLElement | null;
      if (!target || !target.id || !target.classList?.contains('un-geap-tip-pop')) return;
      const expanded = String((event as Event & { newState?: string }).newState === 'open');
      for (const trigger of doc.querySelectorAll(`[popovertarget="${target.id}"]`)) {
        trigger.setAttribute('aria-expanded', expanded);
      }
    }, true);
  }
}

/**
 * Accessible toggletip (`?` button + popover="hint" tooltip) for secondary mechanism explanations.
 * Follows Modern Web Guidance with graceful fallback when Popover API is unavailable.
 */
export function makeInfoTip(
  ui: WebUiPanelContext['ui'],
  label: string,
  text: string,
  signal?: AbortSignal,
): {
  el: HTMLSpanElement;
  button: HTMLButtonElement;
  pop: HTMLDivElement;
  setLabel: (next: string) => void;
  setText: (next: string) => void;
} {
  ensureTipDocListeners(document);
  const id = `un-geap-tip-${++nextTipSeq}`;
  const el = ui.h('span', 'un-geap-tip-wrap');
  const button = ui.h('button', 'un-geap-tip-btn', '?');
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('interestfor', id);
  button.setAttribute('popovertarget', id);
  button.setAttribute('popovertargetaction', 'show');

  const pop = ui.h('div', 'un-geap-tip-pop', text);
  pop.id = id;
  pop.setAttribute('popover', 'hint');
  pop.setAttribute('role', 'tooltip');

  const supportsPopover = typeof HTMLElement !== 'undefined' && 'popover' in HTMLElement.prototype;
  if (!supportsPopover) {
    pop.hidden = true;
    button.addEventListener('click', () => {
      const open = pop.hidden;
      pop.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
    }, signal ? { signal } : undefined);
  }

  el.append(button, pop);
  return {
    el,
    button,
    pop,
    setLabel(next: string) { button.setAttribute('aria-label', next); },
    setText(next: string) { pop.textContent = next; },
  };
}
