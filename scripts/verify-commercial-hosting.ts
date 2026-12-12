import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

type Alias = { alias: string; projectId: string; deploymentId: string; redirect?: string; deletedAt?: number };
type Project = {
  name: string; id: string; accountId: string;
  targets?: { production?: { id: string; readyState: string } };
};
type Team = {
  id: string; slug: string;
  billing?: { plan: string; status: string; trial?: unknown; commercialTrial?: unknown };
};

// This is an operator check, not a request-time dependency or a billing change.
export function verifyHosting(scope: string, alias: Alias, project: Project, team: Team) {
  const production = project.targets?.production;
  if (alias.alias !== "getdenominated.com" || alias.redirect || alias.deletedAt ||
      project.name !== "denominated-mvp" || !/^prj_[a-zA-Z0-9]+$/.test(project.id) ||
      project.id !== alias.projectId || !alias.deploymentId ||
      production?.id !== alias.deploymentId || production.readyState !== "READY" ||
      team.slug !== scope || !team.id || project.accountId !== team.id) {
    throw Error("Production binding not verified");
  }
  const billing = team.billing;
  return Boolean(billing && ["pro", "enterprise"].includes(billing.plan) &&
    billing.status === "active" && !billing.trial && !billing.commercialTrial);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const scope = process.argv[2];
    if (!scope || !/^[a-z0-9][a-z0-9-]*$/.test(scope)) throw Error();
    const read = (path: string) => JSON.parse(execFileSync("vercel", ["api", path, "--scope", scope], {
      encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 20000,
    }));
    const project: Project = read("/v9/projects/denominated-mvp");
    if (!/^team_[a-zA-Z0-9]+$/.test(project.accountId)) throw Error();
    const team: Team = read("/v2/teams/" + project.accountId);
    const alias: Alias = read("/v4/aliases/getdenominated.com");
    const eligible = verifyHosting(scope, alias, project, team);
    console.log({
      domain: alias.alias, deployment: alias.deploymentId, team: scope,
      plan: team.billing?.plan, status: team.billing?.status, eligible,
    });
    if (eligible) console.log("Verified project:", project.id);
    else process.exitCode = 1;
  } catch {
    console.error("Hosting not verified. Check CLI access, team, project and production domain.");
    process.exitCode = 1;
  }
}
