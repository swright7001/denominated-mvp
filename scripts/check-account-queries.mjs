// Read only the metadata emitted by the installed Convex CLI.
import { readFileSync } from "node:fs";

const expectedUrl = process.env.NEXT_PUBLIC_CONVEX_URL?.replace(/\/$/, "");
let spec;
try {
  spec = JSON.parse(readFileSync(0, "utf8"));
} catch {
  throw new Error("No valid Convex function spec. Check CLI authentication and retry.");
}
if (!expectedUrl || spec?.url?.replace(/\/$/, "") !== expectedUrl) {
  throw new Error("Convex deployment does not match NEXT_PUBLIC_CONVEX_URL.");
}

function publicQuery(identifier) {
  const query = spec.functions.find(
    (fn) => fn.identifier?.replace(/\.js:/, ":") === identifier,
  );
  if (
    query?.functionType !== "Query" ||
    query.visibility?.kind !== "public" ||
    query.args?.type !== "object" ||
    Object.values(query.args.value).some((arg) => !arg.optional)
  ) {
    throw new Error(`Missing or incompatible public query: ${identifier}`);
  }
  return query;
}

publicQuery("accounts:getViewerAccount");
const list = publicQuery("savedScenarios:list");
if (list.args.value.limit?.fieldType?.type !== "number") {
  throw new Error("savedScenarios:list must accept a numeric limit.");
}
if (publicQuery("savedScenarios:cappedCount").returns?.type !== "number") {
  throw new Error("savedScenarios:cappedCount must return a number.");
}
console.log("Both account query versions are available on the expected deployment.");
