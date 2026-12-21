/**
 * Unnori 通用真实 .tgz 发布包验收脚本（零第三方依赖）。
 * 用法：node scripts/check-release-package.mjs <path-to-packed.tgz>
 */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { posix as path } from 'node:path';
import { gunzipSync } from 'node:zlib';

const tgzPath = process.argv[2];
if (!tgzPath) {
  console.error('Usage: node scripts/check-release-package.mjs <packed.tgz>');
  process.exit(2);
}

function readTarGz(filePath) {
  const buf = gunzipSync(readFileSync(filePath));
  const entries = new Map();
  let offset = 0;
  while (offset + 512 <= buf.length) {
    const header = buf.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;
    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const fullName = (prefix ? `${prefix}/${rawName}` : rawName).replace(/^\.\//, '');
    const sizeOct = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim();
    const typeFlag = header[156];
    const size = sizeOct ? Number.parseInt(sizeOct, 8) : 0;
    const dataStart = offset + 512;
    const dataEnd = dataStart + size;
    const rel = fullName.slice('package/'.length);
    if (!fullName.startsWith('package/') || /\\|(?:^|\/)\.{0,2}(?:\/|$)/.test(rel) ||
        entries.has(rel) || ![0, 48].includes(typeFlag) || !/^[0-7]+$/.test(sizeOct) || dataEnd > buf.length)
      throw new Error(`Unexpected archive entry: ${fullName}`);
    entries.set(rel, buf.subarray(dataStart, dataEnd));
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  return entries;
}

const files = readTarGz(tgzPath);
const errors = [];
const requireNonEmpty = (relPath, label) => {
  const normalized = String(relPath).replace(/^\.\//, '');
  const data = files.get(normalized);
  if (!data) errors.push(`Missing ${label}: ${normalized}`);
  else if (data.byteLength === 0) errors.push(`Empty ${label}: ${normalized}`);
  return data;
};

const pkgBytes = requireNonEmpty('package.json', 'manifest');
if (!pkgBytes) {
  console.error(errors.join('\n'));
  process.exit(1);
}

const pkg = JSON.parse(pkgBytes.toString('utf8'));
const root = new URL('../', import.meta.url);
const source = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
if (source.private || pkg.private || pkg.name !== 'cortico-provider-gemini-enterprise' ||
    pkg.publishConfig?.access !== 'public' || pkg.repository?.url !== `git+https://github.com/Unnori/${pkg.name}.git` ||
    !isDeepStrictEqual(pkg, source)) {
  errors.push('Expected a public package matching the checked-out manifest and repository');
}
if (pkg.cortico?.api !== 6 || pkg.cortico.kind !== 'provider' || pkg.cortico.screenshots ||
    pkg.main !== './src/index.ts' || pkg.cortico.icon !== 'assets/icon.png' || pkg.cortico.describe !== 'describe.json')
  errors.push('Invalid Provider v6 metadata');
const expected = new Set([
  'package.json', 'assets/icon.png', 'resources/desktop-oauth.json', 'describe.json',
  'README.md', 'README_en.md', 'CHANGELOG.md', 'LICENSE', 'ASSETS_LICENSE.md', 'THIRD-PARTY-NOTICES.md',
  source.cortico.webUiClient, source.cortico.webUiStyle,
  'assets/icons/phosphor/LICENSE.txt',
  ...['arrow-up-right', 'caret-right', 'check-circle', 'warning', 'x-circle']
    .map(name => `assets/icons/phosphor/${name}-duotone.svg`),
]);
for (const rel of readdirSync(new URL('src/', root), { recursive: true })) {
  const name = rel.replaceAll('\\', '/');
  if (/^(?:webui\/|locales\/)?[\w-]+\.ts$|^locales\/(?:en|zh)\.json$|^webui\/(?:style\.css|google-g\.png)$/.test(name))
    expected.add(`src/${name}`);
}
for (const name of expected) {
  if (!files.get(name)?.equals(readFileSync(new URL(name, root)))) errors.push(`Missing or changed file: ${name}`);
}
for (const [name, data] of files) {
  if (!expected.has(name)) errors.push(`Unexpected file: ${name}`);
  if (!name.endsWith('.png') && /(?:[A-Z]:[\\/](?:WorkShop|Users|Program_Files)|ya29\.[\w.-]{16,}|GOCSPX-[\w-]{14,}|1\/\/[\w.-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY|\bAIza[\w-]{30,})/i.test(data.toString()))
    errors.push(`Check for credentials or local paths in ${name}`);
}
const oauth = JSON.parse(requireNonEmpty('resources/desktop-oauth.json', 'OAuth client'));
if (Object.keys(oauth).join() !== 'installed' || Object.keys(oauth.installed).sort().join() !== 'client_id,token_uri' ||
    !oauth.installed.client_id?.endsWith('.apps.googleusercontent.com') ||
    oauth.installed.token_uri !== 'https://cortico-cloud.sqnori.com/oauth/token')
  errors.push('Expected only the public Google client ID and Cloud Bridge token URL');
if (pkg.dependencies && Object.prototype.hasOwnProperty.call(pkg.dependencies, 'cortico')) {
  errors.push('cortico must stay in devDependencies, never in dependencies');
}
if (pkg.main) requireNonEmpty(pkg.main, 'main entry');
if (pkg.cortico?.icon) requireNonEmpty(pkg.cortico.icon, 'cortico.icon');
if (pkg.cortico?.describe) requireNonEmpty(pkg.cortico.describe, 'cortico.describe');

for (const doc of [
  'README.md',
  'README_en.md',
  'CHANGELOG.md',
  'LICENSE',
  'ASSETS_LICENSE.md',
  'THIRD-PARTY-NOTICES.md',
  'assets/icons/phosphor/LICENSE.txt',
]) {
  requireNonEmpty(doc, 'release doc');
}

for (const field of ['webUiClient', 'webUiStyle']) {
  const rel = pkg.cortico?.[field];
  if (!rel) throw new Error(`Missing ${field}`);
  const data = requireNonEmpty(rel, `cortico.${field}`);
  const hashMatch = /^dist\/webui-([a-f0-9]{12})\.(?:js|css)$/.exec(rel);
  if (!hashMatch || !rel.endsWith(field === 'webUiClient' ? '.js' : '.css')) errors.push(`Invalid build path: ${rel}`);
  if (data && hashMatch) {
    const actual = createHash('sha256').update(data.toString('utf8').replace(/\r\n?/g, '\n'), 'utf8').digest('hex').slice(0, 12);
    if (actual !== hashMatch[1]) {
      errors.push(`Hash mismatch for ${rel}: filename=${hashMatch[1]}, actual=${actual}`);
    }
  }
}

const importRe = /(?:^|[\s;])(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/gm;
for (const [rel, data] of files.entries()) {
  if (!/\.(?:ts|mts|js|mjs)$/.test(rel) || rel.startsWith('dist/')) continue;
  const text = data.toString('utf8');
  for (const m of text.matchAll(importRe)) {
    const spec = m[1] || m[2];
    if (!spec) continue;
    const resolved = path.normalize(path.join(path.dirname(rel), spec));
    const candidates = [resolved, `${resolved}.ts`, `${resolved}.js`, path.join(resolved, 'index.ts'), path.join(resolved, 'index.js')];
    if (!candidates.some((c) => files.has(c))) {
      errors.push(`Broken relative import in ${rel}: ${spec} -> ${resolved}`);
    }
  }
}

if (errors.length > 0) {
  console.error(`Release package check failed (${errors.length} issue(s)):\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log(`Release package OK: ${pkg.name}@${pkg.version} (${files.size} files)`);
