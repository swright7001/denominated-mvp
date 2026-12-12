import assert from "node:assert/strict";
import test from "node:test";
import { verifyHosting } from "../scripts/verify-commercial-hosting";

const alias = { alias: "getdenominated.com", projectId: "prj_Denominated", deploymentId: "dpl_1" };
const project = {
  name: "denominated-mvp", id: alias.projectId, accountId: "team_1",
  targets: { production: { id: alias.deploymentId, readyState: "READY" } },
};
const scope = "denominated";
const billing = { plan: "pro", status: "active" };
const team = { id: project.accountId, slug: scope, billing };

test("hosting verification rejects unrelated Pro teams, redirects and inactive deployments", () => {
  for (const mismatch of [
    { alias: "example.com" }, { redirect: "example.com" }, { deletedAt: 1 },
    { deploymentId: "dpl_old" }, { projectId: "prj_Other" },
  ]) {
    assert.throws(() => verifyHosting(scope, { ...alias, ...mismatch }, project, team));
  }
  assert.throws(() => verifyHosting(scope, alias, project, { ...team, id: "team_other" }));
  assert.throws(() => verifyHosting("other", alias, project, team));
  assert.throws(() => verifyHosting(scope, alias, { ...project, targets: {} }, team));
  const production = { ...project.targets.production, readyState: "BUILDING" };
  assert.throws(() => verifyHosting(scope, alias, { ...project, targets: { production } }, team));
});

test("only an active non-trial commercial plan passes the ownership check", () => {
  for (const plan of ["pro", "enterprise"]) {
    assert.equal(verifyHosting(scope, alias, project, { ...team, billing: { ...billing, plan } }), true);
  }
  for (const invalid of [
    undefined, { ...billing, plan: "hobby" }, { ...billing, plan: "unknown" },
    { ...billing, status: "past_due" }, { ...billing, trial: {} }, { ...billing, commercialTrial: true },
  ]) {
    assert.equal(verifyHosting(scope, alias, project, { ...team, billing: invalid }), false);
  }
});
