// Writes out/released-package.zip. The same source always gives the same bytes, so the hash can be compared.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const info = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const runtimePackage = { name: info.name, version: info.version, private: true, main: "dist/main.js", engines: info.engines };

const files = {
  "THIRD-PARTY-NOTICES.txt": await readFile(join(root, "dist/THIRD-PARTY-NOTICES.txt")),
  "dist/main.js": await readFile(join(root, "dist/main.js")),
  "host.json": await readFile(join(root, "host.json")),
  "package.json": `${JSON.stringify(runtimePackage, null, 2)}\n`,
};
const zip = new JSZip();
for (const [name, content] of Object.entries(files)) zip.file(name, content, { date: new Date("2026-01-01T00:00:00Z"), createFolders: false, unixPermissions: 0o644 });
const bytes = await zip.generateAsync({ type: "nodebuffer", platform: "UNIX", compression: "DEFLATE", compressionOptions: { level: 9 } });
const hash = createHash("sha256").update(bytes).digest("hex");
await mkdir(join(root, "out"), { recursive: true });
await writeFile(join(root, "out/released-package.zip"), bytes);
await writeFile(join(root, "out/released-package.zip.sha256"), `${hash}  released-package.zip\n`);
console.log(`Wrote out/released-package.zip (${Math.round(bytes.length / 1024)} KB)\nSHA-256 ${hash}`);
