import { readFile, readdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import path from "node:path";

// Counts every static dependency of the entry, rather than only index-*.js.
export async function summarizeBundle(directory = "dist") {
  const manifest = JSON.parse(
    await readFile(path.join(directory, ".vite/manifest.json"), "utf8"),
  );
  const entry = Object.values(manifest).find((x) => x.isEntry);
  if (!entry) throw new Error("Missing Vite entry");
  const seen = new Set();
  function visit(chunk) {
    if (seen.has(chunk.file)) return;
    seen.add(chunk.file);
    for (const key of chunk.imports ?? []) visit(manifest[key]);
  }
  visit(entry);
  const chunks = await Promise.all(
    (await readdir(path.join(directory, "assets")))
      .filter((x) => x.endsWith(".js"))
      .map(async (file) => {
        const content = await readFile(path.join(directory, "assets", file));
        return {
          file: `assets/${file}`,
          bytes: content.length,
          gzipBytes: gzipSync(content).length,
        };
      }),
  );
  const sum = (rows) => ({
    files: rows.map((x) => x.file),
    bytes: rows.reduce((n, x) => n + x.bytes, 0),
    gzipBytes: rows.reduce((n, x) => n + x.gzipBytes, 0),
  });
  return {
    entry: chunks.find((x) => x.file === entry.file),
    initialStaticJs: sum(chunks.filter((x) => seen.has(x.file))),
    totalJs: sum(chunks),
    largestChunk: Math.max(...chunks.map((x) => x.bytes)),
    chunks,
    manifest,
  };
}
