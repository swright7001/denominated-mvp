import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";

const url = "https://test.convex.cloud";
const viewer = {
  functionType: "Query",
  visibility: { kind: "public" },
  identifier: "accounts.js:getViewerAccount",
  args: { type: "object", value: {} },
};
const list = {
  ...viewer,
  identifier: "savedScenarios.js:list",
  args: {
    type: "object",
    value: { limit: { fieldType: { type: "number" }, optional: true } },
  },
};
const count = {
  ...viewer,
  identifier: "savedScenarios.js:cappedCount",
  returns: { type: "number" },
};

function check(functions: unknown[], expectedUrl = url) {
  return spawnSync(process.execPath, ["scripts/check-account-queries.mjs"], {
    input: JSON.stringify({ url, functions }),
    env: { NODE_ENV: "test", NEXT_PUBLIC_CONVEX_URL: expectedUrl },
    encoding: "utf8",
  });
}

test("account release checks both client contracts on the configured backend", () => {
  const current = [viewer, list, count];
  assert.equal(check(current).status, 0);
  assert.match(check([viewer, list]).stderr, /savedScenarios:cappedCount/);
  assert.match(check([viewer, count]).stderr, /savedScenarios:list/);
  assert.match(check(current, "https://other.convex.cloud").stderr, /does not match/);
  assert.notEqual(check(current, "").status, 0);
});

test("account release rejects private, non-query or incompatible counts", () => {
  for (const override of [
    { visibility: { kind: "internal" } },
    { functionType: "Mutation" },
    { returns: { type: "string" } },
    { args: { type: "object", value: { id: { optional: false } } } },
  ]) {
    assert.notEqual(check([viewer, list, { ...count, ...override }]).status, 0);
  }
});
