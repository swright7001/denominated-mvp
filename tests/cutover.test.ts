import assert from "node:assert/strict";
import test from "node:test";
import { compareSnapshots, manifest } from "../scripts/verify-cutover";

function archive(extra: string) {
  const names = ["accounts", "savedScenarios", "emailDeliveries", extra];
  const files: Record<string, string> = {
    "_tables/documents.jsonl": names.map((name, id) => JSON.stringify({ name, id })).join("\n"),
    "_storage/documents.jsonl": "",
  };
  for (const name of names) {
    files[name + "/documents.jsonl"] = '{"id":1}\n{"id":2}\n';
    files[name + "/generated_schema.jsonl"] = "";
  }
  return files;
}

const load = (files: Record<string, string>) => manifest(Object.keys(files), (key) => files[key]);
const a = archive("supportThreads");
const b = archive("checkoutReservations");
const free = load(a);
const staged = load(b);

test("cutover tolerates row order only and checks source and target independently", () => {
  const key = "savedScenarios/documents.jsonl";
  const reordered = load({ ...a, [key]: '{"id":2}\n{"id":1}\n' });
  assert.deepEqual(compareSnapshots(free, staged, reordered, staged), {
    sourceUnchanged: true, targetUnchanged: true,
  });
  for (const entry of Object.keys(a).filter((name) => !name.startsWith("_"))) {
    for (const value of ['{"id":1}\n{"id":3}', '{"id":2}', a[entry] + '{"id":2}']) {
      const edited = load({ ...a, [entry]: value });
      assert.equal(compareSnapshots(free, staged, edited, staged).sourceUnchanged, false);
    }
  }
  assert.deepEqual(compareSnapshots(free, staged, free, load({ ...b, [key]: "" })), {
    sourceUnchanged: true, targetUnchanged: false,
  });
  assert.throws(() => compareSnapshots(staged, free, staged, free));
});

test("cutover stops on missing, duplicate, unsupported or unexpected archive entries", () => {
  const partial = { ...a };
  delete partial["accounts/documents.jsonl"];
  assert.throws(() => load(partial));
  assert.throws(() => load({ ...a, "_storage/documents.jsonl": "{}" }));
  assert.throws(() => load({ ...a, "extra/documents.jsonl": "" }));
  assert.throws(() => load({ ...a, "_tables/documents.jsonl": '{"name":"../unknown"}' }));
  assert.throws(() => manifest([...Object.keys(a), "_tables/documents.jsonl"], (key) => a[key]));
});
