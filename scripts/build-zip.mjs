/**
 * Build dist/tablescout-v<version>.zip from extension/ only.
 * Deflate-compressed, deterministic order, manifest.json at the ZIP root.
 * Fails if any dev/test artifact sneaks in.
 */
import { readdir, readFile, stat, writeFile, mkdir } from "node:fs/promises";
import { deflateRawSync } from "node:zlib";
import path from "node:path";

const ROOT = path.resolve(process.cwd());
const EXT = path.join(ROOT, "extension");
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

function dosDateTime(date = new Date()) {
  const dosTime =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    ((Math.floor(date.getSeconds() / 2) & 0x1f) << 0);
  const dosDate =
    (((date.getFullYear() - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function u16(value) {
  return Buffer.from([value & 0xff, (value >>> 8) & 0xff]);
}

function u32(value) {
  return Buffer.from([value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff]);
}

async function collect(dir, prefix = "") {
  const entries = [];
  for (const item of await readdir(dir, { withFileTypes: true })) {
    if (item.name.startsWith(".") || item.name === "Thumbs.db") continue;
    const rel = prefix ? `${prefix}/${item.name}` : item.name;
    const full = path.join(dir, item.name);
    if (item.isDirectory()) entries.push(...(await collect(full, rel)));
    else if (item.isFile()) {
      if (/\.(map|log|md)$/i.test(item.name)) continue;
      entries.push({ rel, full, size: (await stat(full)).size });
    }
  }
  return entries;
}

function order(entries) {
  const priority = (rel) => {
    if (rel === "manifest.json") return 0;
    if (rel === "config.js") return 1;
    if (rel === "background.js") return 2;
    if (rel === "content.js") return 3;
    if (rel === "content.css") return 4;
    if (rel.startsWith("sidepanel")) return 5;
    if (rel.startsWith("lib/")) return 6;
    if (rel.startsWith("icons/")) return 7;
    return 8;
  };
  return entries.sort((a, b) => priority(a.rel) - priority(b.rel) || a.rel.localeCompare(b.rel));
}

function forbiddenZipPath(rel) {
  return (
    /^(tests?|scripts?|store-assets|docs|dist|node_modules)\//i.test(rel) ||
    /\.(test|spec)\./i.test(rel) ||
    rel === "PUBLISH_READY.md" ||
    rel === "README.md"
  );
}

async function main() {
  const manifest = JSON.parse(await readFile(path.join(EXT, "manifest.json"), "utf8"));
  const version = manifest.version;
  if (!version) throw new Error("manifest.json is missing version");
  await mkdir(DIST, { recursive: true });

  const entries = order(await collect(EXT));
  const required = [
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
  ];
  for (const rel of required) {
    if (!entries.some((entry) => entry.rel === rel)) throw new Error(`Missing required file: ${rel}`);
  }
  for (const entry of entries) {
    if (forbiddenZipPath(entry.rel)) throw new Error(`Forbidden file in extension package: ${entry.rel}`);
  }

  const { dosTime, dosDate } = dosDateTime();
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  let uncompressed = 0;
  let compressed = 0;

  for (const entry of entries) {
    const data = await readFile(entry.full);
    const compressedData = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const name = Buffer.from(entry.rel, "utf8");

    const localHeader = Buffer.concat([
      u32(0x04034b50),
      u16(20),
      u16(0x0800),
      u16(8),
      u16(dosTime),
      u16(dosDate),
      u32(crc),
      u32(compressedData.length),
      u32(data.length),
      u16(name.length),
      u16(0),
      name
    ]);

    localParts.push(localHeader, compressedData);
    centralParts.push(
      Buffer.concat([
        u32(0x02014b50),
        u16(20),
        u16(20),
        u16(0x0800),
        u16(8),
        u16(dosTime),
        u16(dosDate),
        u32(crc),
        u32(compressedData.length),
        u32(data.length),
        u16(name.length),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(offset),
        name
      ])
    );

    offset += localHeader.length + compressedData.length;
    uncompressed += data.length;
    compressed += compressedData.length;
  }

  const central = Buffer.concat(centralParts);
  const end = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(entries.length),
    u16(entries.length),
    u32(central.length),
    u32(offset),
    u16(0)
  ]);

  const zip = Buffer.concat([...localParts, central, end]);
  const outPath = path.join(DIST, `tablescout-v${version}.zip`);
  await writeFile(outPath, zip);

  // Validate the central directory we just wrote.
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error("ZIP EOCD not found");
  const total = zip.readUInt16LE(eocd + 10);
  const centralOffset = zip.readUInt32LE(eocd + 16);
  let cursor = centralOffset;
  const names = [];
  for (let i = 0; i < total; i += 1) {
    if (zip.readUInt32LE(cursor) !== 0x02014b50) throw new Error("Bad central directory entry");
    const nameLength = zip.readUInt16LE(cursor + 28);
    const extraLength = zip.readUInt16LE(cursor + 30);
    const commentLength = zip.readUInt16LE(cursor + 32);
    names.push(zip.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8"));
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  if (names[0] !== "manifest.json") throw new Error("manifest.json is not the first ZIP entry");
  if (names.length !== entries.length) throw new Error("ZIP entry count mismatch");
  for (const rel of required) if (!names.includes(rel)) throw new Error(`ZIP validation failed for ${rel}`);
  if (names.some(forbiddenZipPath)) throw new Error("Forbidden path in final ZIP");

  console.log(`Built ${path.relative(ROOT, outPath)}`);
  console.log(`Version ${version} · ${entries.length} files · ${(uncompressed / 1024).toFixed(1)} KB raw → ${(
    zip.length / 1024
  ).toFixed(1)} KB zip`);
  console.log(names.join("\n"));
}

main().catch((error) => {
  console.error("BUILD FAILED:", error?.message || error);
  process.exitCode = 1;
});
