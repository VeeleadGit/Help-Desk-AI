// Bundles the backend into one file, so the package contains no node_modules folder and starts quickly.
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

const result = await build({
  absWorkingDir: root,
  entryPoints: ["src/main.ts"],
  outfile: "dist/main.js",
  bundle: true,
  platform: "node",
  target: "node22",
  format: "cjs",
  // Provided by the Functions host.
  external: ["@azure/functions-core"],
  legalComments: "none",
  metafile: true,
  logLevel: "warning",
});

// Licence texts of everything in the bundle.
const packages = new Set();
for (const input of Object.keys(result.metafile.inputs)) {
  const match = /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(input);
  if (match) packages.add(match[1]);
}
const notices = [];
for (const folder of [...packages].sort()) {
  const info = JSON.parse(await readFile(join(root, folder, "package.json"), "utf8").catch(() => "{}"));
  if (!info.name) continue;
  const file = (await readdir(join(root, folder))).find((name) => /^(licen[cs]e|copying)/i.test(name));
  const text = file ? await readFile(join(root, folder, file), "utf8") : "(The package contains no licence file.)";
  const licence = typeof info.license === "string" ? info.license : JSON.stringify(info.license ?? info.licenses ?? "unknown");
  notices.push(`${info.name} ${info.version}\nLicence: ${licence}\n\n${text.trim()}\n`);
}
await writeFile(join(dist, "THIRD-PARTY-NOTICES.txt"), `Third-party software in this package\n\n${notices.join(`\n${"-".repeat(80)}\n\n`)}`);
console.log(`Built dist/main.js with ${notices.length} third-party packages.`);
