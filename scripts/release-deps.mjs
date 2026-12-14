// Prepares a patch release for updated runtime dependencies: bumps the version and writes the
// changelog. Does nothing if no runtime dependency changed since the last release.
// Prints version=... for the release workflow and writes the release notes to the given file.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1e8 }).trim();
const read = (f) => readFileSync(f, 'utf8');
const stop = (msg) => { console.error(`::error::${msg}`); process.exit(1); };

const runtime = (lock) => new Map(Object.entries(JSON.parse(lock).packages)
  .filter(([path, p]) => path && !p.dev)
  .map(([path, p]) => [path.replace(/^.*node_modules\//, ''), p.version]));

const tag = git('describe', '--tags', '--abbrev=0', '--match', 'v*');
const before = runtime(git('show', `${tag}:package-lock.json`));
const after = runtime(read('package-lock.json'));
const changes = [...after].filter(([name, v]) => before.get(name) !== v)
  .map(([name, to]) => ({ name, from: before.get(name), to }));
if (!changes.length) {
  console.error(`No runtime dependency changed since ${tag}, nothing to release.`);
  process.exit(0);
}

// These need a human: unfinished card work on main, or a major update.
if (git('diff', '--name-only', tag, '--', 'src')) stop(`src/ has unreleased changes since ${tag}; release by hand.`);
const major = changes.filter((c) => c.from && c.from.split('.')[0] !== c.to.split('.')[0]);
if (major.length) stop(`Major update of ${major.map((c) => c.name).join(', ')}; test and release by hand.`);

const old = JSON.parse(read('package.json')).version;
if (`v${old}` !== tag) stop(`package.json is at ${old} but the last release is ${tag}; release by hand.`);
const [maj, min, patch] = old.split('.').map(Number);
const version = `${maj}.${min}.${patch + 1}`;

const replace = (file, from, to) => {
  const text = read(file);
  if (!text.includes(from)) stop(`Could not find "${from}" in ${file}.`);
  writeFileSync(file, text.replace(from, () => to));
};
for (const file of ['package.json', 'package-lock.json']) {
  const json = JSON.parse(read(file));
  json.version = version;
  if (json.packages) json.packages[''].version = version;
  writeFileSync(file, `${JSON.stringify(json, null, 2)}\n`);
}
replace('src/card.js', `const VERSION = '${old}';`, `const VERSION = '${version}';`);

const notes = `### Changed\n${changes.map((c) => `- Updated \`${c.name}\` ${c.from ? `from ${c.from} ` : ''}to ${c.to}.`).join('\n')}\n`;
const date = new Date().toISOString().slice(0, 10);
replace('CHANGELOG.md', `## [${old}]`, `## [${version}] - ${date}\n\n${notes}\n## [${old}]`);
if (process.argv[2]) writeFileSync(process.argv[2], notes);
console.log(`version=${version}`);
