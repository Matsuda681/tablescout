/**
 * Independent ZIP verifier for release QA.
 * Lists contents (unzip -l equivalent), inflates every entry, and checks CRCs.
 */
import { readFile, readdir } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";
import path from "node:path";

const ROOT = path.resolve(process.cwd());
const DIST = path.join(ROOT, "dist");

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function findZip() {
  const files = await readdir(DIST);
  const zips = files.filter((file) => /^tablescout-v.+\.zip$/i.test(file)).sort();
  if (!zips.length) throw new Error("No dist/tablescout-v*.zip found. Run npm run build.");
  return path.join(DIST, zips[zips.length - 1]);
}

const zipPath = await findZip();
const zip = await readFile(zipPath);
const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
if (eocd < 0) throw new Error("EOCD not found");
const total = zip.readUInt16LE(eocd + 10);
let cursor = zip.readUInt32LE(eocd + 16);
const entries = [];
let manifestData = null;

for (let i = 0; i < total; i += 1) {
  if (zip.readUInt32LE(cursor) !== 0x02014b50) throw new Error("Bad central entry");
  const method = zip.readUInt16LE(cursor + 10);
  const crc = zip.readUInt32LE(cursor + 16);
  const compressedSize = zip.readUInt32LE(cursor + 20);
  const uncompressedSize = zip.readUInt32LE(cursor + 24);
  const nameLength = zip.readUInt16LE(cursor + 28);
  const extraLength = zip.readUInt16LE(cursor + 30);
  const commentLength = zip.readUInt16LE(cursor + 32);
  const localOffset = zip.readUInt32LE(cursor + 42);
  const name = zip.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8");
  cursor += 46 + nameLength + extraLength + commentLength;

  if (zip.readUInt32LE(localOffset) !== 0x04034b50) throw new Error(`Bad local header for ${name}`);
  const localNameLength = zip.readUInt16LE(localOffset + 26);
  const localExtraLength = zip.readUInt16LE(localOffset + 28);
  const dataStart = localOffset + 30 + localNameLength + localExtraLength;
  let data;
  if (method === 0) data = zip.subarray(dataStart, dataStart + compressedSize);
  else if (method === 8) data = inflateRawSync(zip.subarray(dataStart, dataStart + compressedSize));
  else throw new Error(`Unsupported compression method ${method}`);
  if (data.length !== uncompressedSize) throw new Error(`Size mismatch for ${name}`);
  if (crc32(data) !== crc) throw new Error(`CRC mismatch for ${name}`);
  if (name === "manifest.json") manifestData = data;
  entries.push({ name, method, compressedSize, uncompressedSize });
}

const manifestEntry = entries.find((entry) => entry.name === "manifest.json");
if (!manifestEntry || !manifestData) throw new Error("manifest.json is absent from ZIP root");
const manifest = JSON.parse(manifestData.toString("utf8"));
if (manifest.manifest_version !== 3) throw new Error("ZIP manifest is not MV3");

const forbidden = entries.filter(
  (entry) =>
    /^(tests?|scripts?|store-assets|docs|node_modules)\//i.test(entry.name) ||
    /\.(map|test|spec)\./i.test(entry.name) ||
    /\.md$/i.test(entry.name)
);
if (forbidden.length) throw new Error(`Forbidden packaged files: ${forbidden.map((entry) => entry.name).join(", ")}`);

for (const rel of [
  "manifest.json",
  "config.js",
  "background.js",
  "content.js",
  "content.css",
  "sidepanel.html",
  "sidepanel.css",
  "sidepanel.js",
  "lib/xlsx-writer.js",
  "lib/license.js",
  "icons/icon16.png",
  "icons/icon32.png",
  "icons/icon48.png",
  "icons/icon128.png"
]) {
  if (!entries.some((entry) => entry.name === rel)) throw new Error(`Missing ${rel}`);
}

console.log(`Archive: ${path.relative(ROOT, zipPath)} (${(zip.length / 1024).toFixed(1)} KB)`);
console.log("  Length      Date    Time    Name");
for (const entry of entries) {
  const ratio = entry.uncompressedSize ? Math.round((entry.compressedSize / entry.uncompressedSize) * 100) : 0;
  console.log(
    `${String(entry.uncompressedSize).padStart(9)}  ${String(ratio).padStart(3)}%    ${
      entry.method === 8 ? "deflate" : "store  "
    }  ${entry.name}`
  );
}
console.log(`\n${entries.length} files · all CRCs valid · manifest v${manifest.version} at ZIP root · MV3`);
console.log("ZIP VERIFIED");
