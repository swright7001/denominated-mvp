import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

// DEN-142 only: compare complete, small, storage-free exports to the two
// separately restored baselines. Never extract files or print record contents.
export function manifest(entries: string[], read: (entry: string) => string) {
  const names = new Set(entries);
  const index = "_tables/documents.jsonl";
  const storage = "_storage/documents.jsonl";
  if (names.size !== entries.length || !names.delete(index) ||
      !names.delete(storage) || read(storage).trim()) throw Error();
  names.delete("README.md");
  const lines = (entry: string) => read(entry).split("\n").filter(Boolean).sort();
  const tables = lines(index);
  const records = new Map([[index, tables]]);
  for (const line of tables) {
    const { name } = JSON.parse(line);
    if (typeof name !== "string" || !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(name)) throw Error();
    for (const file of ["documents", "generated_schema"]) {
      const path = name + "/" + file + ".jsonl";
      if (!names.delete(path)) throw Error();
      records.set(path, lines(path));
    }
  }
  if (names.size || !records.has("accounts/documents.jsonl") ||
      !records.has("savedScenarios/documents.jsonl")) throw Error();
  return records;
}

function snapshot(path: string) {
  const unzip = (...args: string[]) => execFileSync("unzip", args, {
    encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 5000,
    maxBuffer: 4 * 1024 * 1024,
  });
  const entries = unzip("-Z1", path).trimEnd().split("\n");
  if (entries.length > 100) throw Error();
  return manifest(entries, (name) => unzip("-p", path, name));
}

export function compareSnapshots(
  free: ReturnType<typeof manifest>, staged: ReturnType<typeof manifest>,
  currentFree: ReturnType<typeof manifest>, currentTarget: ReturnType<typeof manifest>,
) {
  if (!free.has("supportThreads/documents.jsonl") ||
      !staged.has("checkoutReservations/documents.jsonl") ||
      isDeepStrictEqual(free, staged)) throw Error();
  return {
    sourceUnchanged: isDeepStrictEqual(free, currentFree),
    targetUnchanged: isDeepStrictEqual(staged, currentTarget),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const paths = process.argv.slice(2).map((path) => resolve(path));
    if (paths.length !== 4) throw Error();
    const ids = paths.map((path) => {
      const file = statSync(path);
      if (!file.isFile() || (file.mode & 0o077) !== 0) throw Error();
      return file.dev + ":" + file.ino;
    });
    if (new Set(ids).size !== paths.length) throw Error();
    const [free, staged, currentFree, currentTarget] = paths.map(snapshot);
    const result = compareSnapshots(free, staged, currentFree, currentTarget);
    console.log(result);
    if (!result.sourceUnchanged || !result.targetUnchanged) process.exitCode = 1;
  } catch {
    console.error("STOP: expected four distinct private Convex exports: free, staged, fresh free, fresh target.");
    process.exitCode = 1;
  }
}
