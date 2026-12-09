import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { summarizeBundle } from "./bundle-report.mjs";

// An isolated build uses only local HTTP fixtures, never hosted QA credentials.
process.env.VITE_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_fixture_only";
const { build } = await import("vite");
await build({ build: { outDir: ".bundle-test-dist" } });
const report = await summarizeBundle(".bundle-test-dist");
assert.ok(report.entry.bytes < 100000, "Entry budget exceeded");
assert.ok(report.largestChunk < 300000, "Shared chunk budget exceeded");
assert.ok(
  report.initialStaticJs.bytes < 640000,
  "Initial static graph budget exceeded",
);
for (const route of [
  "auth/AuthPage",
  "dashboard/Dashboard",
  "onboarding/Onboarding",
  "settings/AccountPage",
  "languages/LanguagesPage",
  "library/KnowledgeEditor",
]) {
  const chunk = report.manifest[`src/features/${route}.tsx`];
  assert.ok(chunk?.isDynamicEntry, `Route must remain lazy: ${route}`);
  assert.ok(
    !report.initialStaticJs.files.includes(chunk.file),
    `Route eagerly loaded: ${route}`,
  );
}
await mkdir("test-results", { recursive: true });
await writeFile(
  "test-results/bundle-report.json",
  JSON.stringify(report, null, 2),
);
console.log("Built asset budgets and deferred route graph: passed.");
