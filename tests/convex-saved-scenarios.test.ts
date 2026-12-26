import test from "node:test";
import assert from "node:assert/strict";
import { defineTestApp } from "convex-test";
import schema from "../convex/schema";
import * as accounts from "../convex/accounts";
import * as savedScenarios from "../convex/savedScenarios";
import { toConvexSavedScenarioInput } from "../src/lib/convex-storage";
import { defaultScenario } from "../src/lib/scenarios";
import { buildSavedScenario } from "../src/lib/watchlist";

const { getSavedScenarioImportDecision } = savedScenarios;
const { api, createTest } = defineTestApp({ schema }).defineModules({
  accounts,
  savedScenarios,
});

test("both account clients work before storage activation and reject signed-out reads", async () => {
  const t = createTest();
  const owner = t.withIdentity({ tokenIdentifier: "new-owner" });
  assert.equal(await owner.query(api.accounts.getViewerAccount), null);
  assert.deepEqual(await owner.query(api.savedScenarios.list, { limit: 100 }), []);
  assert.equal(await owner.query(api.savedScenarios.cappedCount), 0);
  await assert.rejects(t.query(api.accounts.getViewerAccount), /Sign in/);
  await assert.rejects(t.query(api.savedScenarios.list, { limit: 100 }), /Sign in/);
});

test("the account count requires sign-in and only includes the viewer's scenarios", async () => {
  const t = createTest();
  await assert.rejects(t.query(api.savedScenarios.cappedCount), /Sign in/);
  const owner = t.withIdentity({ tokenIdentifier: "owner" });
  const other = t.withIdentity({ tokenIdentifier: "other" });
  assert.equal(await owner.query(api.savedScenarios.cappedCount), 0);

  const id = await t.run((ctx) =>
    ctx.db.insert("savedScenarios", {
      ...toConvexSavedScenarioInput(buildSavedScenario(defaultScenario)),
      ownerTokenIdentifier: "owner",
      createdAt: 1,
      updatedAt: 1,
    }),
  );
  assert.equal(await owner.query(api.savedScenarios.cappedCount), 1);
  assert.equal(await other.query(api.savedScenarios.cappedCount), 0);
  await owner.mutation(api.savedScenarios.remove, { id });
  assert.equal(await owner.query(api.savedScenarios.cappedCount), 0);
});

test("the account count preserves the list cap and bounds database reads", async () => {
  const t = createTest({ transactionLimits: { documentsRead: 100 } });
  const owner = t.withIdentity({ tokenIdentifier: "owner" });
  const input = toConvexSavedScenarioInput(buildSavedScenario(defaultScenario));
  await t.run(async (ctx) => {
    for (let i = 0; i < 101; i++) {
      await ctx.db.insert("savedScenarios", {
        ...input,
        clientId: String(i),
        ownerTokenIdentifier: "owner",
        createdAt: i,
        updatedAt: i,
      });
    }
  });
  assert.equal(await owner.query(api.savedScenarios.cappedCount), 100);
  const list = await owner.query(api.savedScenarios.list, { limit: 200 });
  assert.equal(list.length, 100);
  assert.equal(list[0].clientId, "100");
  const report = await owner.query(api.savedScenarios.list, { limit: 20 });
  assert.equal(report.length, 20);
});

test("free account import allows one new saved scenario", () => {
  assert.deepEqual(getSavedScenarioImportDecision("freeAccount", 0, 1), {
    allowed: true,
  });
});

test("free account import blocks new scenarios beyond the one-scenario limit", () => {
  assert.deepEqual(getSavedScenarioImportDecision("freeAccount", 0, 2), {
    allowed: false,
    reason: "Upgrade to Pro to import more than one saved scenario.",
  });

  assert.deepEqual(getSavedScenarioImportDecision("freeAccount", 1, 1), {
    allowed: false,
    reason: "Upgrade to Pro to import more than one saved scenario.",
  });
});

test("free account import allows updates that do not create new saved scenarios", () => {
  assert.deepEqual(getSavedScenarioImportDecision("freeAccount", 1, 0), {
    allowed: true,
  });
});

test("pro and lifetime imports allow batch migration within the mutation cap", () => {
  assert.deepEqual(getSavedScenarioImportDecision("pro", 12, 38), {
    allowed: true,
  });
  assert.deepEqual(getSavedScenarioImportDecision("lifetime", 12, 38), {
    allowed: true,
  });
});
