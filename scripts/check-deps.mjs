// Ships in @xk2800/nextjs-template and runs from the app's postinstall: lists packages
// where the app is older than what this template release declares. Warns only, never
// fails an install, and changes nothing. Runs on import and reads the app from cwd.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const readJson = (path) => JSON.parse(readFileSync(path, 'utf-8'));

// [major, minor, patch, prerelease] of a plain version
const parse = (v) => {
  const m = v.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([\w.-]+))?(?:\+[\w.-]+)?$/);
  return m && [+m[1], +(m[2] ?? 0), +(m[3] ?? 0), m[4] ?? ''];
};
const compare = (a, b) => {
  const [x, y] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  if (x[3] === y[3]) return 0;
  if (!x[3] || !y[3]) return x[3] ? -1 : 1; // a prerelease is older than its release
  return x[3].localeCompare(y[3], 'en', { numeric: true });
};

// Lowest version a range allows. Only exact, ^, ~, >= and || of those; null for
// anything else (file:, workspace:, "latest", "*"), which is then not compared.
const floor = (range) => {
  const versions = range.split('||').map((r) => r.trim().replace(/^(\^|~|>=)\s*/, ''));
  return versions.every(parse) ? versions.sort(compare)[0] : null;
};

try {
  const template = readJson(new URL('../package.json', import.meta.url));
  const app = readJson(join(process.cwd(), 'package.json'));
  const outdated = [];
  for (const [section, dev] of [['dependencies', false], ['devDependencies', true]]) {
    for (const [name, spec] of Object.entries(app[section] ?? {})) {
      if (name === template.name) continue;
      // A package can be a peer (loose) and a devDependency (what the template is built with): take the newest.
      const wanted = ['dependencies', 'peerDependencies', 'devDependencies']
        .map((s) => floor(template[s]?.[name] ?? '')).filter(Boolean).sort(compare).at(-1);
      if (!wanted) continue;
      let installed;
      try { installed = readJson(join(process.cwd(), 'node_modules', name, 'package.json')).version; } catch { continue; }
      if (!parse(installed ?? '') || compare(installed, wanted) >= 0) continue;
      // keep the app's range style: ^ and ~ stay, an exact pin stays exact
      const prefix = /^\d/.test(spec) ? '' : spec.startsWith('~') ? '~' : '^';
      outdated.push({ name, installed, wanted, dev, prefix });
    }
  }
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(outdated)); // read by `create-nextjs upgrade`
  } else if (outdated.length) {
    const rows = [['package', 'yours', 'template'], ...outdated.map((o) => [o.name, o.installed, o.wanted])];
    const [nameWidth, yoursWidth] = [0, 1].map((i) => Math.max(...rows.map((r) => r[i].length)));
    const commands = new Map();
    for (const o of outdated) {
      const command = `bun add${o.dev ? ' -d' : ''}${o.prefix ? '' : ' --exact'}`;
      commands.set(command, [...(commands.get(command) ?? []), `"${o.name}@${o.prefix}${o.wanted}"`]);
    }
    console.log([
      '',
      `${template.name} ${template.version} uses newer versions than your app:`,
      ...rows.map(([name, yours, theirs]) => `  ${name.padEnd(nameWidth)}  ${yours.padEnd(yoursWidth)}  ${theirs}`),
      '',
      'Optional. To update:',
      ...[...commands].map(([command, specs]) => `  ${command} ${specs.join(' ')}`),
      '',
    ].join('\n'));
  }
} catch (err) {
  console.warn(`Skipped the template dependency check: ${err.message}`);
}
