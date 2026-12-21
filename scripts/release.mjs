import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const { name, version, private: hidden } = JSON.parse(readFileSync('package.json', 'utf8'));
const { GITHUB_REF, GITHUB_REPOSITORY, GITHUB_OUTPUT, GITHUB_EVENT_NAME } = process.env;
const mode = process.argv[2];
if (hidden || name !== 'cortico-provider-gemini-enterprise' || !/^\d+\.\d+\.\d+$/.test(version))
  throw new Error('Expected a public, stable Gemini Enterprise package');

if (mode === 'notes') {
  const sections = readFileSync('CHANGELOG.md', 'utf8').split(/^## /m).slice(1);
  const matches = sections.filter(section => section.split(/\s/)[0] === version);
  const notes = matches[0]?.split('\n').slice(1).join('\n').trim();
  if (matches.length !== 1 || !notes || sections.some(section => section.trim().length >= 2000))
    throw new Error('Missing, duplicate or oversized changelog section');
  writeFileSync(process.argv[3], notes + '\n');
} else {
  if (!['preflight', 'confirm'].includes(mode) || GITHUB_REPOSITORY !== `Unnori/${name}` || GITHUB_REF !== `refs/tags/v${version}`)
    throw new Error('Release requires the matching upstream version tag');
  const files = readdirSync('npm-package');
  if (files.length !== 1 || files[0] !== `${name}-${version}.tgz`) throw new Error('Expected one verified archive');
  const bytes = readFileSync(`npm-package/${files[0]}`);
  const integrity = `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
  const url = `https://registry.npmjs.org/${name}/${version}`;
  let response;
  for (let attempt = 0; attempt < 6; attempt++) {
    response = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'error', cache: 'no-store' });
    if (mode !== 'confirm' || response.status !== 404 || attempt === 5) break;
    await delay(5000);
  }
  if (response.status === 404 && mode === 'preflight' && GITHUB_EVENT_NAME === 'push' && version !== '0.3.0') {
    appendFileSync(GITHUB_OUTPUT, 'publish=true\n');
  } else {
    // The initial release is staged and approved by a maintainer before tagging.
    // A dispatch may finish a release, but must never publish a missing version.
    if (!response.ok) throw new Error(`npm returned ${response.status} for ${name}@${version}; release blocked`);
    const remote = await response.json();
    if (remote.name !== name || remote.version !== version || remote.dist?.integrity !== integrity)
      throw new Error('The npm version differs from this archive; release blocked');
    console.log(`${name}@${version}: npm integrity matches`);
  }
}
