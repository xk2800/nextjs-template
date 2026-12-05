import assert from "node:assert/strict"
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const app = mkdtempSync(join(tmpdir(), "check-deps-"))
const write = (file: string, data: object) => {
  mkdirSync(join(app, file, ".."), { recursive: true })
  writeFileSync(join(app, file), JSON.stringify(data))
}
const run = (...args: string[]) => {
  const r = Bun.spawnSync(["bun", join(app, "node_modules/tpl/scripts/check-deps.mjs"), ...args], { cwd: app })
  assert.equal(r.exitCode, 0)
  return r.stdout.toString() + r.stderr.toString()
}

try {
  write("node_modules/tpl/package.json", {
    name: "tpl", version: "2.0.0",
    dependencies: { caret: "^1.7.27", same: "^2.0.0", pre: "1.0.0", absent: "^9.0.0", local: "^9.0.0" },
    peerDependencies: { next: "^15.0.0 || ^16.0.0" },
    devDependencies: { next: "16.4.6", lint: "16.4.6" },
  })
  mkdirSync(join(app, "node_modules/tpl/scripts"))
  copyFileSync(join(import.meta.dir, "check-deps.mjs"), join(app, "node_modules/tpl/scripts/check-deps.mjs"))
  write("package.json", {
    dependencies: { tpl: "^2.0.0", caret: "^1.7.6", same: "^2.0.0", pre: "~1.0.0-beta.2", next: "16.3.0", local: "file:../x" },
    devDependencies: { lint: "16.3.0" },
  })
  for (const [name, version] of Object.entries({ caret: "1.7.6", same: "2.1.0", pre: "1.0.0-beta.2", next: "16.3.0", lint: "16.3.0" })) {
    write(`node_modules/${name}/package.json`, { name, version })
  }

  const out = run()
  assert.match(out, /package +yours +template/)
  assert.match(out, /next +16\.3\.0 +16\.4\.6/) // newest of peer and dev, not the loose peer floor
  assert.match(out, /^ {2}bun add "caret@\^1\.7\.27" "pre@~1\.0\.0"$/m)
  assert.match(out, /^ {2}bun add --exact "next@16\.4\.6"$/m)
  assert.match(out, /^ {2}bun add -d --exact "lint@16\.4\.6"$/m)
  assert.doesNotMatch(out, /same|absent|local/) // newer than the template, not in the app, not installed

  assert.deepEqual(JSON.parse(run("--json")).find((o: { name: string }) => o.name === "lint"), { name: "lint", installed: "16.3.0", wanted: "16.4.6", dev: true, prefix: "" })

  write("package.json", { dependencies: { same: "^2.0.0" } })
  assert.equal(run("--json").trim(), "[]")
  assert.equal(run(), "") // nothing outdated: silent

  writeFileSync(join(app, "package.json"), "not json")
  assert.match(run(), /Skipped the template dependency check/) // broken input never fails the install
} finally {
  rmSync(app, { recursive: true, force: true })
}
console.log("check-deps: ok")
