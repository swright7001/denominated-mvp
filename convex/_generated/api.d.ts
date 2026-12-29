/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as accounts from "../accounts.js";
import type * as activity from "../activity.js";
import type * as billing from "../billing.js";
import type * as crons from "../crons.js";
import type * as emailDeliveries from "../emailDeliveries.js";
import type * as presets from "../presets.js";
import type * as savedScenarios from "../savedScenarios.js";
import type * as weeklyReportDelivery from "../weeklyReportDelivery.js";
import type * as weeklyReports from "../weeklyReports.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  accounts: typeof accounts;
  activity: typeof activity;
  billing: typeof billing;
  crons: typeof crons;
  emailDeliveries: typeof emailDeliveries;
  presets: typeof presets;
  savedScenarios: typeof savedScenarios;
  weeklyReportDelivery: typeof weeklyReportDelivery;
  weeklyReports: typeof weeklyReports;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
