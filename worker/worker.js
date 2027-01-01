import { LOGO_256_B64, FAVICON_32_B64 } from './logo-data.js';

const APP_NAME = 'Cortico Cloud Bridge';
const PACKAGE_NAME = 'cortico-provider-gemini-enterprise';
const DOMAIN = 'cortico-cloud.sqnori.com';
const LOGO_URL = '/logo.png?v=2e77510bc79b';
const FAVICON_URL = '/favicon.png?v=7a222fd374e8';
const CONTACT_EMAIL = 'yunji@sqnori.com';
const SUPPORT_EMAIL = 'yunhui20261023@gmail.com';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const HSTS = 'max-age=86400';
const MAX_BODY_BYTES = 8 * 1024;
const LOOPBACK_REDIRECT_RE = /^http:\/\/127\.0\.0\.1:(\d{1,5})\/oauth\/callback$/;
const VERIFIER_RE = /^[A-Za-z0-9._~-]{43,128}$/;

const decodedAssets = new Map();

function decodeBase64Asset(key, b64) {
  let bytes = decodedAssets.get(key);
  if (!bytes) {
    const bin = atob(b64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    decodedAssets.set(key, bytes);
  }
  return bytes;
}

function pngResponse(key, b64, isHead) {
  const bytes = decodeBase64Asset(key, b64);
  return new Response(isHead ? null : bytes, {
    status: 200,
    headers: {
      'Content-Type': 'image/png',
      'Content-Length': String(bytes.byteLength),
      'Strict-Transport-Security': HSTS,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

const BASE_CSS = `
:root {
  color-scheme: light dark;
  --bg: #f2f9ff;
  --bg-glow-1: rgba(91, 226, 255, 0.24);
  --bg-glow-2: rgba(28, 88, 216, 0.11);
  --bg-glow-3: rgba(249, 198, 226, 0.20);
  --surface: rgba(255, 255, 255, 0.88);
  --surface-strong: #ffffff;
  --surface-soft: rgba(235, 246, 255, 0.72);
  --ink: #151c33;
  --muted: #4b5c7d;
  --line: rgba(28, 88, 216, 0.14);
  --line-strong: rgba(28, 88, 216, 0.26);
  --cobalt: #1c58d8;
  --cobalt-deep: #1543ad;
  --cobalt-soft: rgba(28, 88, 216, 0.09);
  --cyan: #15b8dc;
  --cyan-bright: #67ebff;
  --cyan-soft: rgba(91, 226, 255, 0.20);
  --blush: #f9c6e2;
  --blush-soft: rgba(249, 198, 226, 0.34);
  --blush-ink: #9d326c;
  --star-yellow: #fce56b;
  --lavender: #dfb7f7;
  --shadow: 0 14px 36px -16px rgba(24, 58, 138, 0.16), 0 2px 8px -2px rgba(24, 58, 138, 0.06);
  --shadow-lg: 0 22px 54px -22px rgba(24, 58, 138, 0.22), 0 4px 12px -4px rgba(24, 58, 138, 0.08);
  --radius: 22px;
  --radius-sm: 14px;
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg: #070f22;
    --bg-glow-1: rgba(91, 226, 255, 0.14);
    --bg-glow-2: rgba(37, 99, 235, 0.20);
    --bg-glow-3: rgba(223, 183, 247, 0.10);
    --surface: rgba(13, 24, 50, 0.82);
    --surface-strong: #101e40;
    --surface-soft: rgba(20, 36, 74, 0.72);
    --ink: #eef5ff;
    --muted: #9ab0d6;
    --line: rgba(103, 235, 255, 0.17);
    --line-strong: rgba(103, 235, 255, 0.34);
    --cobalt: #5c9dff;
    --cobalt-deep: #3d7ef2;
    --cobalt-soft: rgba(92, 157, 255, 0.16);
    --cyan: #67ebff;
    --cyan-bright: #80f0ff;
    --cyan-soft: rgba(103, 235, 255, 0.15);
    --blush: #f9c6e2;
    --blush-soft: rgba(249, 198, 226, 0.16);
    --blush-ink: #ffd1ea;
    --star-yellow: #fde774;
    --lavender: #e4c2fb;
    --shadow: 0 18px 40px -18px rgba(0, 6, 24, 0.65), 0 1px 0 rgba(103, 235, 255, 0.08) inset;
    --shadow-lg: 0 28px 64px -24px rgba(0, 6, 24, 0.78), 0 1px 0 rgba(103, 235, 255, 0.12) inset;
  }
}

* { box-sizing: border-box; }
html { scroll-padding-block-start: 6rem; }
@media (prefers-reduced-motion: no-preference) {
  html { scroll-behavior: smooth; }
}

.skip-link {
  position: fixed;
  z-index: 21;
  top: 8px;
  left: 8px;
  padding: 8px 16px;
  background: var(--surface-strong);
}
.skip-link:not(:focus) { clip-path: inset(50%); }
a:focus-visible { outline: 2px solid var(--cobalt); outline-offset: 3px; }

body {
  margin: 0;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  font: 15px/1.72 "Segoe UI Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  background-color: var(--bg);
  background-image:
    radial-gradient(640px 460px at 8% -4%, var(--bg-glow-1), transparent 70%),
    radial-gradient(760px 520px at 94% 4%, var(--bg-glow-2), transparent 68%),
    radial-gradient(520px 380px at 64% 38%, var(--bg-glow-3), transparent 72%);
  background-attachment: fixed;
  color: var(--ink);
  -webkit-font-smoothing: antialiased;
}

.wrap {
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  padding: 0 24px;
}

/* Sticky frosted celestial navbar */
header {
  position: sticky;
  top: 0;
  z-index: 20;
  border-bottom: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface-strong) 78%, transparent);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
}

nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 13px 0;
  flex-wrap: wrap;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 11px;
  text-decoration: none;
  color: var(--ink);
  font-weight: 750;
  font-size: 16px;
  letter-spacing: -0.015em;
}

.brand-mark {
  width: 36px;
  height: 36px;
  border-radius: 12px;
  display: block;
  object-fit: contain;
  filter: drop-shadow(0 3px 8px rgba(28, 88, 216, 0.22));
  transition: transform 0.22s ease;
}

.brand:hover .brand-mark {
  transform: translateY(-1px) rotate(-3deg);
}

.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}

.brand-sub {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--muted);
  letter-spacing: 0.01em;
}

.links {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.links a {
  color: var(--muted);
  text-decoration: none;
  font-size: 14px;
  font-weight: 600;
  padding: 7px 14px;
  border-radius: 999px;
  border: 1px solid transparent;
  transition: color 0.16s ease, background-color 0.16s ease, border-color 0.16s ease;
}

.links a:hover {
  color: var(--cobalt);
  background: var(--cobalt-soft);
}

.links a[aria-current="page"] {
  color: var(--cobalt);
  text-decoration: underline;
  background: linear-gradient(135deg, var(--cyan-soft), var(--cobalt-soft));
  border-color: var(--line-strong);
}

main {
  flex: 1;
  padding: 34px 0 68px;
}

/* Hero stage */
.hero {
  position: relative;
  overflow: hidden;
  display: grid;
  grid-template-columns: minmax(0, 1.24fr) minmax(240px, 0.76fr);
  align-items: center;
  gap: 32px;
  background: var(--surface);
  border: 1.5px solid var(--line);
  border-radius: 28px;
  padding: 40px 42px;
  margin-bottom: 24px;
  box-shadow: var(--shadow-lg);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
}

.hero::before {
  content: "";
  position: absolute;
  inset: 0;
  background:
    radial-gradient(420px 300px at 86% 24%, var(--cyan-soft), transparent 72%),
    radial-gradient(360px 260px at 14% 92%, var(--blush-soft), transparent 72%);
  pointer-events: none;
}

.hero > * {
  position: relative;
  z-index: 1;
}

.pill {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12.5px;
  font-weight: 650;
  color: var(--cobalt);
  background: linear-gradient(135deg, var(--cyan-soft), var(--cobalt-soft));
  border: 1px solid var(--line-strong);
  padding: 5px 13px;
  border-radius: 999px;
  margin-bottom: 16px;
}

.pill-star {
  color: var(--cobalt);
  font-size: 12px;
}

h1 {
  text-wrap: balance;
  margin: 0 0 14px;
  font-size: clamp(30px, 4.4vw, 44px);
  line-height: 1.14;
  letter-spacing: -0.03em;
  font-weight: 800;
}

.gradient-title {
  background: linear-gradient(125deg, var(--ink) 0%, var(--cobalt) 58%, var(--cyan) 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.hero-lead {
  text-wrap: pretty;
  font-size: 16px;
  line-height: 1.72;
  color: var(--muted);
  margin: 0 0 24px;
  max-width: 56ch;
}

.hero-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 24px;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 11px 20px;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 650;
  text-decoration: none;
  border: 1.5px solid transparent;
  transition: transform 0.16s ease, box-shadow 0.16s ease, background-color 0.16s ease, border-color 0.16s ease;
}

.btn-primary {
  color: #ffffff;
  background: linear-gradient(135deg, #1b56d6 0%, #2062d7 100%);
  box-shadow: 0 10px 22px -10px rgba(27, 86, 214, 0.65), 0 1px 0 rgba(128, 240, 255, 0.45) inset;
}

.btn-primary:hover {
  color: #fff;
  transform: translateY(-1px);
  box-shadow: 0 14px 26px -10px rgba(27, 86, 214, 0.78), 0 1px 0 rgba(128, 240, 255, 0.6) inset;
}

.btn-soft {
  color: var(--ink);
  background: var(--surface-strong);
  border-color: var(--line-strong);
}

.btn-soft:hover {
  transform: translateY(-1px);
  border-color: var(--cobalt);
  color: var(--cobalt);
}

.trust-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  font-size: 13px;
  font-weight: 550;
  color: var(--muted);
}

/* Cloud Bridge app icon */
.mascot-stage {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
}

.orbital-frame {
  position: relative;
  width: 232px;
  height: 232px;
  display: grid;
  place-items: center;
}

.orbital-ring {
  position: absolute;
  border-radius: 999px;
  pointer-events: none;
}

.orbital-ring.outer {
  inset: 0;
  border: 1.5px dashed rgba(21, 184, 220, 0.34);
  background: radial-gradient(circle, rgba(255, 255, 255, 0.22) 0%, var(--cyan-soft) 52%, transparent 74%);
}

.orbital-ring.inner {
  inset: 16px;
  border: 1.5px solid rgba(28, 88, 216, 0.16);
}

.spark {
  position: absolute;
  pointer-events: none;
  filter: drop-shadow(0 2px 6px rgba(28, 88, 216, 0.22));
}

.spark.s1 { top: 10px; right: 24px; width: 18px; height: 18px; }
.spark.s2 { bottom: 26px; left: 10px; width: 15px; height: 15px; }
.spark.s3 { top: 50%; right: 2px; width: 12px; height: 12px; }

.mascot-img {
  position: relative;
  z-index: 2;
  width: 196px;
  height: 196px;
  object-fit: contain;
  filter: drop-shadow(0 16px 26px rgba(24, 58, 138, 0.22));
  animation: cloudFloat 5.6s ease-in-out infinite;
}

@keyframes cloudFloat {
  0%, 100% { transform: translateY(0px); }
  50% { transform: translateY(-7px); }
}

@media (prefers-reduced-motion: reduce) {
  .mascot-img { animation: none; }
}

.pkg-chip {
  max-width: 100%;
  overflow-wrap: anywhere;
  text-align: center;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  font-weight: 600;
  color: var(--cobalt);
  background: var(--surface-strong);
  border: 1px solid var(--line-strong);
  padding: 4px 12px;
  border-radius: 999px;
  box-shadow: 0 4px 14px -6px rgba(28, 88, 216, 0.2);
}

/* Section cards */
.card {
  background: var(--surface);
  border: 1.5px solid var(--line);
  border-radius: var(--radius);
  padding: 28px 32px;
  margin-bottom: 20px;
  box-shadow: var(--shadow);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 18px;
}

h2 {
  margin: 0;
  font-size: 20px;
  line-height: 1.3;
  letter-spacing: -0.02em;
  font-weight: 750;
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.sec-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  height: 28px;
  padding: 0 8px;
  border-radius: 10px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  font-weight: 700;
  color: var(--cobalt);
  background: linear-gradient(135deg, var(--cyan-soft), var(--cobalt-soft));
  border: 1px solid var(--line-strong);
}

h3, .bento-card h2 {
  margin: 0 0 8px;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

p { margin: 0 0 12px; }
p:last-child { margin-bottom: 0; }
ul { margin: 10px 0 14px; padding-left: 20px; }
li { margin-bottom: 8px; }
li:last-child { margin-bottom: 0; }

a {
  overflow-wrap: anywhere;
  color: var(--cobalt);
  text-decoration-thickness: 1.5px;
  text-underline-offset: 3px;
}

a:hover {
  color: var(--cobalt-deep);
}

code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.88em;
  background: var(--cobalt-soft);
  border: 1px solid var(--line);
  color: var(--cobalt);
  padding: 1.5px 6.5px;
  border-radius: 7px;
  overflow-wrap: anywhere;
}

.muted { color: var(--muted); font-size: 14.5px; }

/* Feature bento grid */
.bento {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin-bottom: 20px;
}

.bento-card {
  background: var(--surface);
  border: 1.5px solid var(--line);
  border-radius: var(--radius);
  padding: 24px 24px 26px;
  box-shadow: var(--shadow);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.icon-badge {
  width: 42px;
  height: 42px;
  border-radius: 14px;
  display: grid;
  place-items: center;
  border: 1px solid var(--line-strong);
  margin-bottom: 4px;
}

.icon-badge.cyan { background: var(--cyan-soft); color: var(--cobalt); }
.icon-badge.cobalt { background: var(--cobalt-soft); color: var(--cobalt); }
.icon-badge.blush { background: var(--blush-soft); color: var(--blush-ink); border-color: rgba(249, 198, 226, 0.65); }

/* Architecture flow */
.flow {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  align-items: stretch;
  gap: 12px;
}

.flow-node {
  background: var(--surface-soft);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.flow-tag {
  display: inline-flex;
  align-self: flex-start;
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  padding: 2px 9px;
  border-radius: 999px;
  color: var(--cobalt);
  background: var(--surface-strong);
  border: 1px solid var(--line-strong);
}

.flow-node p {
  font-size: 13.5px;
  color: var(--muted);
  line-height: 1.58;
}

/* Scope list rows */
.scope-list {
  display: grid;
  gap: 12px;
}

.scope-row {
  display: grid;
  grid-template-columns: 124px minmax(0, 1fr);
  gap: 14px;
  align-items: start;
  background: var(--surface-soft);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  padding: 16px 18px;
}

.scope-kind {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: 700;
  padding: 4px 10px;
  border-radius: 999px;
  white-space: nowrap;
}

.scope-kind.id {
  color: var(--blush-ink);
  background: var(--blush-soft);
  border: 1px solid rgba(249, 198, 226, 0.7);
}

.scope-kind.cloud {
  color: var(--cobalt);
  background: linear-gradient(135deg, var(--cyan-soft), var(--cobalt-soft));
  border: 1px solid var(--line-strong);
}

.scope-codes {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 6px;
}

/* Callout */
.callout {
  position: relative;
  border: 1.5px solid var(--line-strong);
  border-left: 4px solid var(--cobalt);
  background: linear-gradient(135deg, var(--cyan-soft) 0%, var(--cobalt-soft) 100%);
  padding: 16px 20px;
  border-radius: var(--radius-sm);
  margin: 12px 0 4px;
  font-size: 14.5px;
}

/* Sub-page header card */
.doc-hero {
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  background: var(--surface);
  border: 1.5px solid var(--line);
  border-radius: 26px;
  padding: 30px 34px;
  margin-bottom: 20px;
  box-shadow: var(--shadow-lg);
}

.doc-hero::before {
  content: "";
  position: absolute;
  inset: 0;
  background: radial-gradient(380px 220px at 95% 20%, var(--cyan-soft), transparent 72%);
  pointer-events: none;
}

.doc-hero > * { position: relative; z-index: 1; }

.doc-hero-mark {
  width: 72px;
  height: 72px;
  flex: none;
  object-fit: contain;
  filter: drop-shadow(0 8px 16px rgba(24, 58, 138, 0.2));
}

/* Footer */
footer {
  border-top: 1px solid var(--line);
  background: color-mix(in srgb, var(--surface-strong) 72%, transparent);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  color: var(--muted);
  font-size: 13.5px;
}

.foot-inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 14px;
  padding: 20px 0;
}

.foot-brand {
  display: inline-flex;
  align-items: center;
  gap: 9px;
}

.foot-brand img {
  width: 24px;
  height: 24px;
  object-fit: contain;
}

.foot-links {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}

.foot-links a {
  color: var(--muted);
  text-decoration: none;
  font-weight: 550;
}

.foot-links a:hover {
  color: var(--cobalt);
}

@media (max-width: 820px) {
  header { position: static; }
  html { scroll-padding-block-start: 1rem; }
  .links a { padding-inline: 8px; }
  .hero {
    grid-template-columns: minmax(0, 1fr);
    padding: 28px 24px;
    text-align: left;
  }
  .mascot-stage {
    order: -1;
  }
  .orbital-frame {
    width: 176px;
    height: 176px;
  }
  .mascot-img {
    width: 148px;
    height: 148px;
  }
  .bento {
    grid-template-columns: 1fr;
  }
  .flow {
    grid-template-columns: 1fr;
  }
  .scope-row {
    grid-template-columns: 1fr;
    gap: 8px;
  }
  .card {
    padding: 22px 20px;
  }
  .doc-hero {
    padding: 24px 20px;
  }
  .doc-hero-mark {
    display: none;
  }
}
`;

const STAR_SVG_YELLOW = `<svg class="spark s1" viewBox="0 0 24 24" aria-hidden="true"><path fill="#FCE56B" stroke="#151C33" stroke-width="1.6" stroke-linejoin="round" d="M12 2.2l2.5 6.8 6.8 2.5-6.8 2.5L12 20.8l-2.5-6.8-6.8-2.5 6.8-2.5z"/></svg>`;
const STAR_SVG_PINK = `<svg class="spark s2" viewBox="0 0 24 24" aria-hidden="true"><path fill="#F9C6E2" stroke="#151C33" stroke-width="1.6" stroke-linejoin="round" d="M12 2.6l2.4 6.6 6.6 2.4-6.6 2.4L12 20.6l-2.4-6.6L3 11.6l6.6-2.4z"/></svg>`;
const STAR_SVG_CYAN = `<svg class="spark s3" viewBox="0 0 24 24" aria-hidden="true"><path fill="#67EBFF" stroke="#151C33" stroke-width="1.7" stroke-linejoin="round" d="M12 3l2.2 6.2L20.4 11.4l-6.2 2.2L12 19.8l-2.2-6.2-6.2-2.2 6.2-2.2z"/></svg>`;

function layout({ title, description, path, body, verificationToken }) {
  const navItem = (href, label) =>
    `<a href="${href}"${path === href ? ' aria-current="page"' : ''}>${label}</a>`;
  const verifyMeta = verificationToken
    ? `<meta name="google-site-verification" content="${verificationToken.replace(/"/g, '&quot;')}">`
    : '';
  const desc = description || `Use Gemini in Cortico or Coopanion with your own Google Cloud project. Learn how ${APP_NAME} handles Google sign-in, billing and your data.`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} — ${APP_NAME}</title>
  <meta name="description" content="${desc.replace(/"/g, '&quot;')}">
  <meta name="theme-color" content="#1c58d8">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${title} — ${APP_NAME}">
  <meta property="og:description" content="${desc.replace(/"/g, '&quot;')}">
  <meta property="og:image" content="https://${DOMAIN}${LOGO_URL}">
  <meta property="og:url" content="https://${DOMAIN}${path === '/' ? '/' : path}">
  <link rel="icon" type="image/png" sizes="32x32" href="${FAVICON_URL}">
  <link rel="apple-touch-icon" sizes="256x256" href="${LOGO_URL}">
  ${verifyMeta}
  <style>${BASE_CSS}</style>
</head>
<body>
  <a class="skip-link" href="#content">Skip to content</a>
  <header>
    <div class="wrap">
      <nav aria-label="Primary">
        <a class="brand" href="/">
          <img class="brand-mark" src="${LOGO_URL}" alt="" width="36" height="36">
          <span class="brand-text">
            <span>${APP_NAME}</span>
            <span class="brand-sub">${DOMAIN}</span>
          </span>
        </a>
        <div class="links">
          ${navItem('/', 'Overview')}
          ${navItem('/privacy', 'Privacy Policy')}
          ${navItem('/terms', 'Terms of Service')}
        </div>
      </nav>
    </div>
  </header>
  <main id="content" tabindex="-1">
    <div class="wrap">${body}</div>
  </main>
  <footer>
    <div class="wrap">
      <div class="foot-inner">
        <div class="foot-brand">
          <img src="${LOGO_URL}" alt="" width="24" height="24">
          <span><strong>${APP_NAME}</strong> · <code>${DOMAIN}</code></span>
        </div>
        <div class="foot-links">
          <a href="/privacy">Privacy Policy</a>
          <a href="/terms">Terms of Service</a>
          <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>
        </div>
      </div>
    </div>
  </footer>
</body>
</html>`;
}

function homeHtml(verificationToken) {
  return layout({
    title: 'Overview',
    path: '/',
    verificationToken,
    body: `
      <section class="hero">
        <div>
          <span class="pill"><span class="pill-star" aria-hidden="true">✦</span> Desktop extension · Cortico &amp; Coopanion</span>
          <h1><span class="gradient-title">${APP_NAME}</span></h1>
          <p class="hero-lead">
            This independent extension connects <strong>Cortico or Coopanion</strong> to Gemini through your own Google Cloud project.
            In settings, look for <strong>Gemini Enterprise Agent Platform</strong> in English or <strong lang="zh-CN">GCP 云桥</strong> in Chinese.
            Google shows <strong>${APP_NAME}</strong> when you sign in.
            Google bills model requests to your project.
          </p>
          <p class="hero-lead">
            In Coopanion, open the extension market, choose <strong>Install from npm</strong> and enter
            <code>${PACKAGE_NAME}</code>. Restart the app, add a model connection and sign in on the same computer.
            Check the project and region before testing a model. Tests and routing diagnostics can incur charges.
          </p>
          <div class="hero-actions">
            <a class="btn btn-primary" href="/privacy">Privacy Policy</a>
            <a class="btn btn-soft" href="/terms">Terms of Service</a>
          </div>
          <div class="trust-strip">
            <a href="#scopes">Why we request access</a>
            <a href="/privacy#data-security">How we protect your data</a>
          </div>
        </div>
        <div class="mascot-stage">
          <div class="orbital-frame">
            <span class="orbital-ring outer"></span>
            <span class="orbital-ring inner"></span>
            ${STAR_SVG_YELLOW}
            ${STAR_SVG_PINK}
            ${STAR_SVG_CYAN}
            <img class="mascot-img" src="${LOGO_URL}" alt="${APP_NAME} app icon" width="196" height="196">
          </div>
          <span class="pkg-chip">${PACKAGE_NAME}</span>
        </div>
      </section>

      <section class="bento" aria-label="Core capabilities">
        <article class="bento-card">
          <div class="icon-badge cyan" aria-hidden="true">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
          </div>
          <h2>Sign in with Google</h2>
          <p class="muted">
            Authorize the extension in your browser. Our relay handles the authorization code at sign-in
            and the refresh token at renewal. You can also supply your own desktop OAuth client.
          </p>
        </article>

        <article class="bento-card">
          <div class="icon-badge cobalt" aria-hidden="true">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>
          </div>
          <h2>Set up a Cloud project</h2>
          <p class="muted">
            Choose a project or create one. Check billing and API status. When you run setup,
            the extension links your chosen billing account if needed and enables <code>aiplatform.googleapis.com</code>.
          </p>
        </article>

        <article class="bento-card">
          <div class="icon-badge blush" aria-hidden="true">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.3L19 10.2l-5.1 1.9L12 17.4l-1.9-5.3L5 10.2l5.1-1.9z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z"/></svg>
          </div>
          <h2>Run and monitor Gemini</h2>
          <p class="muted">
            Choose a model and location, send messages and attachments, and check usage and estimated costs.
            Optional retries can send the request to another Google region or model when capacity is limited.
          </p>
        </article>
      </section>

      <section class="card" id="architecture">
        <div class="section-head">
          <h2><span class="sec-num">01</span> How Your Data Flows</h2>
        </div>
        <div class="flow">
          <div class="flow-node">
            <span class="flow-tag">On your computer</span>
            <h3>Account settings</h3>
            <p>
              Saved credentials are encrypted. Without secure storage, new credentials stay in memory for this session.
              You can sign out locally or revoke Google access.
            </p>
          </div>
          <div class="flow-node">
            <span class="flow-tag">Via Cloudflare</span>
            <h3>Sign-in and renewal</h3>
            <p>
              Our stateless Worker forwards token requests to Google and returns the response over HTTPS.
              Its code does not save or log authorization codes or tokens.
            </p>
          </div>
          <div class="flow-node">
            <span class="flow-tag">Direct to Google</span>
            <h3>Cloud APIs and Gemini</h3>
            <p>
              The extension calls Google APIs with your access token. Project, billing and monitoring
              requests, prompts and attachments bypass our OAuth relay.
            </p>
          </div>
        </div>
      </section>

      <section class="card" id="scopes">
        <div class="section-head">
          <h2><span class="sec-num">02</span> Google OAuth Scopes Requested</h2>
        </div>
        <div class="scope-list">
          <div class="scope-row">
            <span class="scope-kind id">Account Label</span>
            <div>
              <div class="scope-codes">
                <code>openid</code>
                <code>https://www.googleapis.com/auth/userinfo.email</code>
              </div>
              <p class="muted">
                Google identifies the account you choose. The extension displays its email address
                so you can check which account is connected.
              </p>
            </div>
          </div>
          <div class="scope-row">
            <span class="scope-kind cloud">Google Cloud</span>
            <div>
              <div class="scope-codes">
                <code>https://www.googleapis.com/auth/cloud-platform</code>
              </div>
              <p class="muted">
                This scope allows broad access within your Google Cloud permissions. The extension uses
                Cloud Resource Manager to list and create projects, Cloud Billing to check and link accounts,
                and Service Usage to check and enable the API. Read-only access would not allow these setup changes.
              </p>
              <p class="muted">
                It also uses Model Garden to list models, the Gemini API on Google Cloud to generate replies
                and run diagnostics, and Cloud Monitoring to show limits, token throughput and request counts.
                Offline access lets the extension renew your session without another browser prompt.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="section-head">
          <h2><span class="sec-num">03</span> Privacy Commitment &amp; Support</h2>
        </div>
        <div class="callout">
          <strong>Google API Services User Data Policy:</strong> ${APP_NAME}'s use and transfer to any other app of
          information received from Google APIs adheres to the
          <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">Google API Services User Data Policy</a>,
          including the Limited Use requirements.
        </div>
        <p class="muted" style="margin-top: 14px;">
          Read the <a href="/privacy">Privacy Policy</a>, including
          <a href="/privacy#deletion">how to delete local data and revoke access</a>, and the
          <a href="/terms">Terms of Service</a>.
          Questions, feedback, or support requests? Reach us at
          <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> or
          <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.
        </p>
      </section>
    `,
  });
}

function privacyHtml(verificationToken) {
  return layout({
    title: 'Privacy Policy',
    description: `How ${APP_NAME} uses and protects Google user data, where OAuth tokens go, and how to delete local data or revoke access.`,
    path: '/privacy',
    verificationToken,
    body: `
      <section class="doc-hero">
        <div>
          <span class="pill"><span class="pill-star" aria-hidden="true">✦</span> Last updated: <time datetime="2026-12-22">December 22, 2026</time></span>
          <h1>Privacy Policy</h1>
          <p class="muted">
            This policy covers <strong>${APP_NAME}</strong>, the Gemini Enterprise Agent Platform
            provider for Cortico and Coopanion (<code>${PACKAGE_NAME}</code>), and our OAuth relay at
            <code>${DOMAIN}</code>. The relay handles sign-in and token renewal. Your conversations
            and attachments go to Google without passing through the relay.
          </p>
          <p>This policy describes version 0.3.0 and the OAuth relay. Earlier test builds may have saved credentials in plaintext.
            See <a href="#data-security">how to migrate older files</a>.</p>
          <p><a href="#data-security">How we protect sensitive data</a> ·
            <a href="#deletion">Delete data or revoke access</a> · <a href="#contact">Contact us</a></p>
        </div>
        <img class="doc-hero-mark" src="${LOGO_URL}" alt="${APP_NAME}" width="72" height="72">
      </section>

      <section class="card" id="access">
        <div class="section-head"><h2><span class="sec-num">01</span> Google User Data We Access</h2></div>
        <p>When you sign in, the extension requests these Google OAuth scopes:</p>
        <ul>
          <li><code>openid</code> and <code>https://www.googleapis.com/auth/userinfo.email</code>:
            Google identifies your account. If you grant email access, the extension reads your email address from Google UserInfo to label the signed-in account in settings.</li>
          <li><code>https://www.googleapis.com/auth/cloud-platform</code>:
            This broad scope allows the extension to read and change Google Cloud resources within your account permissions.
            The features below use project IDs and names, billing account IDs, names, status and currency,
            API status, model details, usage metrics and model responses.</li>
        </ul>
        <p>Google issues an access token to authorize API requests. The extension requests offline access
          so it can use a refresh token to renew an expiring access token without asking you to sign in again.</p>
      </section>

      <section class="card" id="use">
        <div class="section-head"><h2><span class="sec-num">02</span> How Data Is Used</h2></div>
        <ul>
          <li><strong>Project setup.</strong> Choose an active project or create one. The extension checks billing and API status.
            When you run setup, it links the selected account if billing is disabled and enables <code>aiplatform.googleapis.com</code>.</li>
          <li><strong>Model requests.</strong> The extension lists models and sends the context supplied by Cortico or Coopanion
            to Google for inference. This can include instructions, conversation history, tool definitions and results, and attachments.
            It returns replies and tool calls to the host. If you enable fallback, a rate-limited request can be retried in another Google location or with another model.</li>
          <li><strong>Usage and billing.</strong> The panel shows billing details. With your confirmation each session,
            it can query Cloud Monitoring for limits,
            token throughput and request counts. The extension uses token counts and pricing to estimate costs.
            Running a region diagnostic sends short test prompts to Google and may incur charges.</li>
        </ul>
      </section>

      <section class="card" id="storage">
        <div class="section-head"><h2><span class="sec-num">03</span> Local Storage &amp; OAuth Relay</h2></div>
        <p>Before you save a new connection, its credentials stay in memory. They expire after 30 minutes of inactivity
          or when the host process exits. Copying a connection requires a separate sign-in. Renaming it preserves the login.</p>
        <p>With secure storage, the extension encrypts your access token, refresh token, expiry time and email address
          (if available) in <code>oauth-tokens.json</code> inside the saved connection’s directory.
          New profiles use <code>.gemini-enterprise-oauth/&lt;profile-id&gt;/</code> there.
          This encryption does not cover project settings or the model catalog.</p>
        <p>If the system credential store is unavailable and no external key is configured, new credentials stay
          in memory only. You will need to sign in again after restarting. Existing encrypted files are not replaced
          when the key is missing or the file cannot be verified.</p>
        <p>With the built-in client, the extension sends the authorization code and PKCE verifier at sign-in,
          or the refresh token at renewal, to <code>https://${DOMAIN}/oauth/token</code>.
          Our Cloudflare Worker validates the request, adds the app’s client credentials and forwards it to
          <code>${GOOGLE_TOKEN_URL}</code>. Google’s token response passes back through the Worker to your computer.</p>
        <p>If you provide a custom desktop OAuth client, the extension sends token requests to the HTTPS
          endpoint in that configuration, or directly to Google if no endpoint is specified.
          Only use a client configuration whose token endpoint you trust. The extension does not encrypt or delete
          original files that you manage separately.</p>
      </section>

      <section class="card" id="data-security">
        <div class="section-head"><h2><span class="sec-num">04</span> Data Security &amp; Protection of Sensitive Google User Data</h2></div>
        <p>${APP_NAME} uses the following safeguards to protect sensitive Google user data against unauthorized access or disclosure:</p>
        <ul>
          <li><strong>Encryption in transit.</strong> The extension uses HTTPS (TLS) to contact our relay and Google.
            The relay also uses HTTPS to contact Google. This protects OAuth credentials on both legs of the relay and protects account data,
            Cloud API requests, prompts, attachments and replies in transit to and from Google.</li>
          <li><strong>Sign-in protection.</strong> The extension uses OAuth 2.0 with PKCE (S256) and checks a random
            <code>state</code> value to guard against intercepted codes and forged callbacks. The browser returns the code
            over HTTP only on the same computer, at <code>127.0.0.1</code>. The listener accepts one matching callback and times out after five minutes.</li>
          <li><strong>Encryption at rest.</strong> Version 0.3.0 uses AES-256-GCM to encrypt and authenticate saved tokens,
            account email and imported OAuth client credentials. A separate key is held by Windows Credential Manager,
            macOS Keychain or a Linux Secret Service provider. An operator can instead supply a separate 256-bit key.
            On POSIX systems the extension also requests owner-only access for new state directories (<code>0700</code>)
            and files (<code>0600</code>). On Windows, file access depends on folder permissions.</li>
          <li><strong>Earlier test builds.</strong> Older installations may have unencrypted credential files.
            Version 0.3.0 checks that it can decrypt each new file before replacing the original.
            If migration fails, sign-in for that profile is blocked and an older file may remain unencrypted.
            Restore secure storage and restart to retry. A legacy profile with one owner moves into that connection’s directory.
            Shared profiles stay in their old location with an <code>.ambiguous</code> marker. Sign in separately on each connection.
            Check old profiles and backups separately for unencrypted copies.</li>
          <li><strong>Relay safeguards.</strong> The Worker processes credentials in memory, rejects redirects from Google’s
            token endpoint, rejects non-HTTPS token requests and marks token responses <code>Cache-Control: no-store</code>. Its code does not write
            authorization codes, verifiers or tokens to persistent storage or logs.</li>
          <li><strong>Error handling.</strong> The extension filters recognized token formats and masks email addresses
            in Cloud API error messages and model retry warnings. OAuth errors omit the full token response.</li>
        </ul>
      </section>

      <section class="card" id="sharing">
        <div class="section-head"><h2><span class="sec-num">05</span> Data Sharing &amp; Transfer</h2></div>
        <p><strong>Google</strong> receives API requests and access tokens to provide the features in section 02.
          The extension contacts Google directly for account details, project and billing operations, monitoring and inference.
          Google processes these requests under the terms that apply to your Google account and Cloud project.</p>
        <p><strong>Cloudflare</strong> hosts this site and runs our token relay. It processes network requests,
          including IP addresses, to deliver these services. Only the OAuth exchanges described in section 03 use
          our relay. The extension does not route Cloud project data, billing queries, conversations or attachments through it.</p>
        <p><strong>Operational logs.</strong> Cloudflare Workers Logs can retain request metadata for this site and
          the relay for up to seven days for troubleshooting. This may include your IP address, request headers,
          URL and query parameters, time and response status. Invocation logs exclude request and response bodies.
          The extension sends authorization codes and refresh tokens in the POST body, not in the URL.</p>
        <p>We do not sell, rent or trade Google user data or disclose it to advertisers or data brokers.</p>
      </section>

      <section class="card" id="limited-use">
        <div class="section-head"><h2><span class="sec-num">06</span> Google API Services User Data Policy (Limited Use)</h2></div>
        <p>We use Google user data only to provide the features described here. We do not use it for advertising,
          profiling or training AI or machine learning models. We do not use Google Workspace APIs to develop,
          improve or train non-personalized AI or machine learning models.</p>
        <p>We do not allow people to read Google user data except as permitted by the Limited Use requirements,
          for example with your explicit consent to review specific data for support, for security investigations or as required by law.</p>
        <div class="callout">
          ${APP_NAME}'s use and transfer to any other app of information received from Google APIs will adhere to the
          <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">Google API Services User Data Policy</a>,
          including the Limited Use requirements.
        </div>
      </section>

      <section class="card" id="deletion">
        <div class="section-head"><h2><span class="sec-num">07</span> Data Retention, Deletion &amp; Revocation</h2></div>
        <p>The relay keeps no account database. Saved credentials persist until replaced or removed.
          Session-only credentials are lost on process exit. The extension clears the local session when Google reports that the refresh grant is invalid.
          The host saves your project and model selection. The extension caches the
          model list with the project ID and location on disk until replaced or cleared. It reuses monitoring results
          in memory for up to one minute. To continue tool calls, it also holds a limited number of Google’s
          response signatures in memory until eviction or process exit.</p>
        <ul>
          <li><strong>Remove local account data.</strong> In the provider’s Google account panel, select <strong>Sign out locally</strong>.
            This removes that connection’s tokens and clears its model and monitoring caches.
            The saved project and model may remain. Check both before using a different account.</li>
          <li><strong>Delete a connection.</strong> The host removes the connection directory and the credentials inside it.
            This does not revoke Google access. To revoke access from the app, do so before signing out or deleting the connection.
            Remove old backups and unclaimed or shared legacy profiles separately once you know you no longer need them.</li>
          <li><strong>Remove an imported client.</strong> An imported client configuration, including any client secret,
            stays in encrypted <code>oauth-client.json</code> or session memory after sign-out. Select <strong>Use built-in default</strong> to remove the imported copy.
            Files you supply separately remain under your control.</li>
          <li><strong>Revoke Google access.</strong> Choose <strong>Revoke Google access</strong> and confirm.
            The extension sends the refresh token directly to Google over HTTPS and signs out locally after Google accepts the request.
            This may also disconnect other clients or devices using that account and OAuth project.
            You can also remove access for ${APP_NAME} or your custom client in
            <a href="https://myaccount.google.com/connections" target="_blank" rel="noopener noreferrer">Google Account connections</a>.
            Revoking there does not directly erase local files. Local sign-out alone does not revoke the grant.</li>
        </ul>
        <p>These actions do not delete your Cloud resources or the host’s conversation history. Manage those separately
          in Google Cloud and in Cortico or Coopanion.</p>
      </section>

      <section class="card" id="contact">
        <div class="section-head"><h2><span class="sec-num">08</span> Policy Updates &amp; Contact</h2></div>
        <p>We publish revisions here with the date above. Before using Google user data for a new purpose,
          we will notify you and ask for your consent.</p>
        <p>
          If you have any questions about this Privacy Policy or how ${APP_NAME} handles Google user data, please contact us at
          <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> or
          <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.
        </p>
      </section>
    `,
  });
}

function termsHtml(verificationToken) {
  return layout({
    title: 'Terms of Service',
    description: `Terms of Service for ${APP_NAME} (${PACKAGE_NAME}) and its stateless OAuth token relay on ${DOMAIN}.`,
    path: '/terms',
    verificationToken,
    body: `
      <section class="doc-hero">
        <div>
          <span class="pill"><span class="pill-star" aria-hidden="true">✦</span> Last updated: December 22, 2026</span>
          <h1>Terms of Service</h1>
          <p class="muted">
            These terms cover the desktop extension <strong>${APP_NAME}</strong>
            (<code>${PACKAGE_NAME}</code>) and the live OAuth token relay at <code>https://${DOMAIN}</code>.
          </p>
        </div>
        <img class="doc-hero-mark" src="${LOGO_URL}" alt="${APP_NAME}" width="72" height="72">
      </section>

      <section class="card">
        <div class="section-head"><h2><span class="sec-num">01</span> Your Google Cloud Account &amp; Billing</h2></div>
        <p>
          ${APP_NAME} connects to your own Google Cloud project and Cloud Billing account. Any API usage or model inference
          costs incurred through Google Cloud are billed directly by Google to your own Google Cloud Billing account under
          Google Cloud's Terms of Service. You are solely responsible for managing your own projects, quotas, and spending limits.
        </p>
      </section>

      <section class="card">
        <div class="section-head"><h2><span class="sec-num">02</span> Acceptable Use</h2></div>
        <p>
          You agree not to abuse, overload, or attempt to misuse the stateless OAuth relay at <code>https://${DOMAIN}/oauth/token</code>,
          and to comply with all applicable laws and Google's API Terms of Service when using the extension.
          We reserve the right to rate-limit or block abusive automated traffic to protect service availability.
        </p>
      </section>

      <section class="card">
        <div class="section-head"><h2><span class="sec-num">03</span> Open-Source License &amp; Warranty Disclaimer</h2></div>
        <p>
          The desktop extension software is provided under the MIT License, "AS IS", without warranty of any kind,
          express or implied. To the maximum extent permitted by law, the developer is not liable for any Google Cloud charges,
          service interruptions, or indirect damages arising from use of the software or OAuth relay.
        </p>
      </section>

      <section class="card">
        <div class="section-head"><h2><span class="sec-num">04</span> Contact</h2></div>
        <p>
          Questions regarding these Terms may be sent to <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a> or
          <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.
        </p>
      </section>
    `,
  });
}

function htmlResponse(html, status = 200, isHead = false) {
  return new Response(isHead ? null : html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'Strict-Transport-Security': HSTS,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Strict-Transport-Security': HSTS,
      'Cache-Control': 'no-store',
      'Pragma': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

async function readBoundedText(request, maxBytes) {
  const declared = request.headers.get('content-length');
  if (declared !== null && Number(declared) > maxBytes) {
    return null;
  }
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  const parts = [];
  let bytes = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      parts.push(decoder.decode(chunk.value, { stream: true }));
    }
    parts.push(decoder.decode());
    return parts.join('');
  } finally {
    reader.releaseLock();
  }
}

async function fetchTokenWithoutRedirects(body) {
  const init = {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    ...(typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? { signal: AbortSignal.timeout(15_000) }
      : {}),
  };
  // Prefer standard `redirect: 'error'` (enabled by default on Workers compatibility_date >= 2026-12-22
  // or with `fetch_redirect_error`). On older Workers compatibility dates, `new Request(..., { redirect: 'error' })`
  // throws synchronously, so fall back to `redirect: 'manual'` and fail closed on any 3xx status.
  let supportsRedirectError = false;
  try {
    new Request(GOOGLE_TOKEN_URL, { redirect: 'error' });
    supportsRedirectError = true;
  } catch {
    supportsRedirectError = false;
  }
  if (supportsRedirectError) {
    return fetch(GOOGLE_TOKEN_URL, { ...init, redirect: 'error' });
  }
  const response = await fetch(GOOGLE_TOKEN_URL, { ...init, redirect: 'manual' });
  if (response.status >= 300 && response.status < 400) {
    const err = new Error('unexpected_redirect');
    err.code = 'UNEXPECTED_REDIRECT';
    throw err;
  }
  return response;
}

async function handleTokenProxy(request, env) {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'method_not_allowed' }, 405);
  }
  // Reject cross-origin browser requests; only the local desktop Node process should invoke this relay.
  if (request.headers.get('origin')) {
    return jsonResponse({ error: 'forbidden_origin' }, 403);
  }
  const clientId = env.GOOGLE_CLIENT_ID;
  const clientSecret = env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return jsonResponse({ error: 'server_misconfigured' }, 500);
  }

  const rawBody = await readBoundedText(request, MAX_BODY_BYTES);
  if (rawBody === null) {
    return jsonResponse({ error: 'payload_too_large' }, 413);
  }

  const contentType = (request.headers.get('content-type') || '').toLowerCase();
  let params;
  if (contentType.includes('application/x-www-form-urlencoded')) {
    params = new URLSearchParams(rawBody);
  } else if (contentType.includes('application/json')) {
    try {
      const parsed = JSON.parse(rawBody);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return jsonResponse({ error: 'invalid_request' }, 400);
      }
      params = new URLSearchParams();
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'string') params.set(k, v);
      }
    } catch {
      return jsonResponse({ error: 'invalid_request' }, 400);
    }
  } else {
    return jsonResponse({ error: 'unsupported_media_type' }, 415);
  }

  const requestedClientId = params.get('client_id');
  if (requestedClientId && requestedClientId !== clientId) {
    return jsonResponse({ error: 'invalid_client' }, 400);
  }

  const grantType = params.get('grant_type') || '';
  const forward = new URLSearchParams();
  forward.set('client_id', clientId);
  forward.set('client_secret', clientSecret);

  if (grantType === 'authorization_code') {
    const code = params.get('code') || '';
    const redirectUri = params.get('redirect_uri') || '';
    const codeVerifier = params.get('code_verifier') || '';
    const match = LOOPBACK_REDIRECT_RE.exec(redirectUri);
    const port = match ? Number(match[1]) : 0;
    if (!code || code.length > 2048 || !match || port < 1 || port > 65535 || !VERIFIER_RE.test(codeVerifier)) {
      return jsonResponse({ error: 'invalid_request' }, 400);
    }
    forward.set('grant_type', 'authorization_code');
    forward.set('code', code);
    forward.set('redirect_uri', redirectUri);
    forward.set('code_verifier', codeVerifier);
  } else if (grantType === 'refresh_token') {
    const refreshToken = params.get('refresh_token') || '';
    if (!refreshToken || refreshToken.length > 2048) {
      return jsonResponse({ error: 'invalid_request' }, 400);
    }
    forward.set('grant_type', 'refresh_token');
    forward.set('refresh_token', refreshToken);
  } else {
    return jsonResponse({ error: 'unsupported_grant_type' }, 400);
  }

  let upstream;
  try {
    upstream = await fetchTokenWithoutRedirects(forward.toString());
  } catch (error) {
    if (error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      return jsonResponse({ error: 'upstream_timeout' }, 504);
    }
    const text = `${error && error.message ? error.message : ''} ${error && error.cause && error.cause.message ? error.cause.message : ''}`;
    if ((error && error.code === 'UNEXPECTED_REDIRECT') || /redirect/i.test(text)) {
      return jsonResponse({ error: 'unexpected_redirect' }, 502);
    }
    return jsonResponse({ error: 'upstream_unavailable' }, 502);
  }

  if (upstream.status >= 300 && upstream.status < 400) {
    return jsonResponse({ error: 'unexpected_redirect' }, 502);
  }

  // Stream Google's JSON response directly back without storing or logging sensitive payloads.
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
      'Strict-Transport-Security': HSTS,
      'Cache-Control': 'no-store',
      'Pragma': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';
    if (url.protocol !== 'https:') {
      if ((request.method === 'GET' || request.method === 'HEAD') &&
          ['/', '/privacy', '/terms', '/logo.png', '/favicon.png', '/favicon.ico', '/apple-touch-icon.png'].includes(pathname)) {
        return Response.redirect(`https://${DOMAIN}${pathname}`, 308);
      }
      return jsonResponse({ error: 'https_required' }, 403);
    }
    const verificationToken = env.GOOGLE_SITE_VERIFICATION || '';

    if (pathname === '/oauth/token') {
      if (url.search) return jsonResponse({ error: 'invalid_request' }, 400);
      return handleTokenProxy(request, env);
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return jsonResponse({ error: 'method_not_allowed' }, 405);
    }
    const isHead = request.method === 'HEAD';
    if (pathname === '/health') {
      return jsonResponse({ ok: true, service: 'cortico-cloud-bridge' }, 200);
    }
    if (pathname === '/logo.png' || pathname === '/apple-touch-icon.png') {
      return pngResponse('logo-256', LOGO_256_B64, isHead);
    }
    if (pathname === '/favicon.png' || pathname === '/favicon.ico') {
      return pngResponse('favicon-32', FAVICON_32_B64, isHead);
    }
    if (pathname === '/') {
      return htmlResponse(homeHtml(verificationToken), 200, isHead);
    }
    if (pathname === '/privacy') {
      return htmlResponse(privacyHtml(verificationToken), 200, isHead);
    }
    if (pathname === '/terms') {
      return htmlResponse(termsHtml(verificationToken), 200, isHead);
    }
    return htmlResponse(
      layout({
        title: 'Not Found',
        path: '',
        verificationToken,
        body: `<section class="card"><h1>404 Not Found</h1><p class="muted">The page you requested does not exist. Return to <a href="/">${APP_NAME}</a>.</p></section>`,
      }),
      404,
      isHead,
    );
  },
};
