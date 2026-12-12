"use client";

import { useUser } from "@clerk/nextjs";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import {
  CalendarDays,
  Check,
  Mail,
  Plus,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { AccountStorageBoundary } from "./AccountStorageBoundary";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";
import {
  defaultEmailPreferences,
  emailPreferencesKey,
  parseEmailPreferences,
  serializeEmailPreferences,
  signupEmailKey,
  type EmailPreferences,
} from "@/lib/account";
import { calculateScenario, formatBTC } from "@/lib/calculations";
import { formatCurrency, normalizeCurrencyCode } from "@/lib/currency";
import {
  getMockPlanTierFromStorage,
  isProEntitled,
  type PlanTier,
} from "@/lib/entitlements";
import { applyBTCPriceToScenarios } from "@/lib/live-scenarios";
import { getProConversionCopy } from "@/lib/pro-copy";
import { scenarios } from "@/lib/scenarios";
import {
  buildSavedScenarioImpactCopy,
  buildScenarioChangeInsight,
  calculateScenarioImpact,
  getBiggestImpact,
  type ScenarioImpact,
} from "@/lib/scenario-insights";
import type { SavedScenario } from "@/lib/types";
import {
  parseSavedScenarios,
  WATCHLIST_STORAGE_KEY,
  watchlistChangedEvent,
} from "@/lib/watchlist";
import { useBTCPrices } from "@/lib/use-btc-prices";
import { DISCLAIMER } from "./Footer";
import { ProUpgradePromptFromCopy } from "./ProUpgradePrompt";

const emptyWatchlist: SavedScenario[] = [];
let cachedWatchlistRaw: string | null = null;
let cachedWatchlistSnapshot: SavedScenario[] = emptyWatchlist;

export function RecurringDashboard({
  realAccountsEnabled = false,
}: {
  realAccountsEnabled?: boolean;
}) {
  if (realAccountsEnabled) {
    return <AccountRecurringDashboard />;
  }

  return <LocalRecurringDashboard />;
}

function LocalRecurringDashboard() {
  const savedScenarios = useSyncExternalStore(
    subscribeToWatchlist,
    getWatchlistSnapshot,
    getServerWatchlistSnapshot,
  );
  const [email] = useState(() =>
    typeof window === "undefined"
      ? ""
      : (window.localStorage.getItem(signupEmailKey) ?? ""),
  );
  const [preferences, setPreferences] = useState<EmailPreferences>(() =>
    typeof window === "undefined"
      ? defaultEmailPreferences
      : parseEmailPreferences(window.localStorage.getItem(emailPreferencesKey)),
  );
  const planTier = useSyncExternalStore(
    subscribeToPlanTier,
    getPlanTierSnapshot,
    getServerPlanTierSnapshot,
  );
  const btcPrices = useBTCPrices(savedScenarios);
  const impacts = useMemo(
    () =>
      savedScenarios.map((savedScenario) => {
        const currencyCode = normalizeCurrencyCode(
          savedScenario.scenario.currencyCode,
        );
        return calculateScenarioImpact(
          savedScenario,
          btcPrices[currencyCode]?.price ??
            savedScenario.scenario.currentBTCPriceUSD,
        );
      }),
    [btcPrices, savedScenarios],
  );
  const hasProAccess = isProEntitled(planTier);

  function updatePreference(key: keyof EmailPreferences) {
    setPreferences((current) => {
      const next = { ...current, [key]: !current[key] };
      window.localStorage.setItem(
        emailPreferencesKey,
        serializeEmailPreferences(next),
      );
      return next;
    });
  }

  return (
    <div className="container py-10">
      <div className="mb-8 grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
        <div>
          <p className="eyebrow">Dashboard</p>
          <h1 className="mt-3 text-4xl font-medium text-[var(--text-primary)] md:text-6xl">
            Your <em>purchasing power</em>
          </h1>
          <p className="mt-4 max-w-2xl text-lg leading-8 text-[var(--text-muted)]">
            Track saved expenses, review today&apos;s BTC-term movement, and
            keep the next scenario close at hand.
          </p>
        </div>
        <Link
          className="copper-button inline-flex items-center justify-center gap-2 rounded-md px-5 py-3 font-semibold"
          href="/calculator"
        >
          <Plus size={18} />
          Run a Scenario
        </Link>
      </div>

      {hasProAccess ? (
        <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-6">
            <DailySnapshot
              impacts={impacts}
              savedCount={savedScenarios.length}
            />
            <RecentScenarioChanges impacts={impacts} />
            <SavedScenarioSummary savedScenarios={savedScenarios} />
          </div>
          <div className="space-y-6">
            <WeeklyReportPreview
              savedScenarios={savedScenarios}
              impacts={impacts}
              usdBTCPrice={btcPrices.USD?.price ?? 80000}
            />
            <EmailPreferencesPanel
              email={email}
              preferences={preferences}
              onToggle={updatePreference}
              accountBacked={false}
            />
          </div>
        </div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-6">
            <ProUpgradePromptFromCopy
              copy={getProConversionCopy("dailySnapshot")}
            />
            <SavedScenarioSummary savedScenarios={savedScenarios.slice(0, 1)} />
          </div>
          <div className="space-y-6">
            <ProUpgradePromptFromCopy
              copy={getProConversionCopy("weeklyReport")}
            />
            <ProUpgradePromptFromCopy
              copy={getProConversionCopy("exportPrivateShare")}
              compact
            />
            <ProUpgradePromptFromCopy
              copy={getProConversionCopy("customCategoriesPresets")}
              compact
            />
          </div>
        </div>
      )}
    </div>
  );
}

function AccountRecurringDashboard() {
  const { isLoaded, isSignedIn, user } = useUser();

  if (!isLoaded) {
    return <DashboardLoadingState />;
  }

  if (!isSignedIn) {
    return <DashboardSignInState />;
  }

  return (
    <AccountStorageBoundary loading={<DashboardLoadingState />}>
      <SignedInAccountRecurringDashboard
        email={user.primaryEmailAddress?.emailAddress ?? ""}
      />
    </AccountStorageBoundary>
  );
}

function SignedInAccountRecurringDashboard({ email }: { email: string }) {
  const savedScenarioDocs = useQuery(api.savedScenarios.list, { limit: 100 });
  const account = useQuery(api.accounts.getViewerAccount);
  const updateEmailPreferences = useMutation(
    api.accounts.updateEmailPreferences,
  );
  const setWeeklySubscription = useMutation(api.accounts.setWeeklyReportSubscription);
  const savedScenarios = useMemo(
    () => (savedScenarioDocs ?? []).map(toSavedScenario),
    [savedScenarioDocs],
  );
  const btcPrices = useBTCPrices(savedScenarios);
  const preferences = account?.emailPreferences ?? defaultEmailPreferences;
  const planTier: PlanTier = account?.planTier ?? "freeAccount";
  const impacts = useMemo(
    () =>
      savedScenarios.map((savedScenario) => {
        const currencyCode = normalizeCurrencyCode(
          savedScenario.scenario.currencyCode,
        );
        return calculateScenarioImpact(
          savedScenario,
          btcPrices[currencyCode]?.price ??
            savedScenario.scenario.currentBTCPriceUSD,
        );
      }),
    [btcPrices, savedScenarios],
  );
  const hasProAccess = isProEntitled(planTier);

  async function updatePreference(key: keyof EmailPreferences) {
    await updateEmailPreferences({
      preferences: {
        ...preferences,
        [key]: !preferences[key],
      },
    });
  }

  return (
    <div className="container py-10">
      <div className="mb-8 grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
        <div>
          <p className="eyebrow">Account dashboard</p>
          <h1 className="mt-3 text-4xl font-medium text-[var(--text-primary)] md:text-6xl">
            Your <em>purchasing power</em>
          </h1>
          <p className="mt-4 max-w-2xl text-lg leading-8 text-[var(--text-muted)]">
            Track saved expenses from your Denominated account, review
            BTC-term movement, and keep your next scenario close at hand.
          </p>
        </div>
        <Link
          className="copper-button inline-flex items-center justify-center gap-2 rounded-md px-5 py-3 font-semibold"
          href="/calculator"
        >
          <Plus size={18} />
          Run a Scenario
        </Link>
      </div>

      {!savedScenarioDocs || account === undefined ? (
        <DashboardLoadingState />
      ) : hasProAccess ? (
        <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-6">
            <DailySnapshot
              impacts={impacts}
              savedCount={savedScenarios.length}
            />
            <RecentScenarioChanges impacts={impacts} />
            <SavedScenarioSummary savedScenarios={savedScenarios} />
          </div>
          <div className="space-y-6">
            <WeeklyReportPreview
              savedScenarios={savedScenarios}
              impacts={impacts}
              usdBTCPrice={btcPrices.USD?.price ?? 80000}
            />
            <EmailPreferencesPanel
              email={account?.email ?? email}
              preferences={preferences}
              onToggle={updatePreference}
              accountBacked
              subscribed={account?.weeklyReportSubscribed === true}
              onSubscribe={(enabled) => setWeeklySubscription({ enabled })}
            />
          </div>
        </div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-6">
            <ProUpgradePromptFromCopy
              copy={getProConversionCopy("dailySnapshot")}
            />
            <SavedScenarioSummary savedScenarios={savedScenarios.slice(0, 1)} />
          </div>
          <div className="space-y-6">
            <ProUpgradePromptFromCopy
              copy={getProConversionCopy("weeklyReport")}
            />
            <ProUpgradePromptFromCopy
              copy={getProConversionCopy("exportPrivateShare")}
              compact
            />
            <ProUpgradePromptFromCopy
              copy={getProConversionCopy("customCategoriesPresets")}
              compact
            />
          </div>
        </div>
      )}
    </div>
  );
}

function toSavedScenario(doc: Doc<"savedScenarios">): SavedScenario {
  const currencyCode = normalizeCurrencyCode(doc.scenario.currencyCode);
  return {
    id: doc._id,
    scenario: { ...doc.scenario, currencyCode },
    savedAt: doc.savedAt,
    baselineBTCPriceUSD: doc.baselineBTCPriceUSD,
    baselineItemCostBTC: doc.baselineItemCostBTC,
    baselineCurrencyCode: normalizeCurrencyCode(
      doc.baselineCurrencyCode ?? currencyCode,
    ),
  };
}

function DailySnapshot({
  impacts,
  savedCount,
}: {
  impacts: ScenarioImpact[];
  savedCount: number;
}) {
  const biggestImpact = getBiggestImpact(impacts);

  return (
    <section className="panel rounded-lg p-5 sm:p-7">
      <div className="flex items-start gap-4">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-[var(--accent-line)] bg-[var(--accent-surface)] text-[var(--accent-text)]">
          {biggestImpact && biggestImpact.btcDifference < 0 ? (
            <TrendingDown size={22} />
          ) : (
            <TrendingUp size={22} />
          )}
        </div>
        <div className="min-w-0">
          <p className="eyebrow mb-3">Today&apos;s purchasing power</p>
          <h2 className="text-2xl font-medium text-[var(--text-primary)]">
            {biggestImpact
              ? buildScenarioChangeInsight({
                  itemName: biggestImpact.itemName,
                  btcDifference: biggestImpact.btcDifference,
                  percentDifference: biggestImpact.percentDifference,
                  windowLabel: "today",
                  usePercent: true,
                })
              : "Save a scenario to see today&apos;s BTC-term movement."}
          </h2>
          <p className="mt-3 text-sm leading-6 text-[var(--text-muted)]">
            {biggestImpact
              ? `BTC price used: ${formatCurrency(
                  biggestImpact.currentBTCPriceUSD,
                  biggestImpact.currencyCode,
                )}. `
              : ""}
            {savedCount > 0
              ? "This compares today's BTC price against your saved baseline."
              : "Run a calculator scenario and save it to start a daily snapshot."}
          </p>
        </div>
      </div>
    </section>
  );
}

function RecentScenarioChanges({ impacts }: { impacts: ScenarioImpact[] }) {
  if (impacts.length === 0) {
    return (
      <section className="panel rounded-lg p-5 sm:p-7">
        <p className="eyebrow mb-3">Recent changes</p>
        <h2 className="text-2xl font-medium text-[var(--text-primary)]">
          No saved scenario changes yet.
        </h2>
        <p className="mt-3 text-sm leading-6 text-[var(--text-muted)]">
          Save your first expense to compare its BTC-denominated cost against a
          future snapshot.
        </p>
      </section>
    );
  }

  return (
    <section className="panel rounded-lg p-5 sm:p-7">
      <p className="eyebrow mb-4">Recent changes</p>
      <div className="space-y-3">
        {impacts.slice(0, 4).map((impact) => (
          <div
            key={`${impact.itemName}-${impact.comparisonDate}`}
            className="rounded-md border border-[var(--neutral-line-soft)] bg-[var(--surface-soft)] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-medium text-[var(--text-primary)]">{impact.itemName}</p>
              <p
                className={`text-sm ${
                  impact.btcDifference <= 0
                    ? "text-[var(--accent-text)]"
                    : "text-[var(--text-primary)]"
                }`}
              >
                {impact.btcDifference <= 0 ? "Cheaper" : "Higher"} in BTC
              </p>
            </div>
            <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
              {buildSavedScenarioImpactCopy(impact)}
            </p>
            <p className="mt-2 text-xs font-medium text-[var(--text-subtle)]">
              {formatBTC(impact.priorBTCCost)} BTC baseline to{" "}
              {formatBTC(impact.currentBTCCost)} BTC today
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}

function SavedScenarioSummary({
  savedScenarios,
}: {
  savedScenarios: SavedScenario[];
}) {
  return (
    <section className="panel rounded-lg p-5 sm:p-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="eyebrow mb-3">Saved scenarios</p>
          <h2 className="text-2xl font-medium text-[var(--text-primary)]">
            {savedScenarios.length > 0
              ? `${savedScenarios.length} saved goal${
                  savedScenarios.length === 1 ? "" : "s"
                }`
              : "Your watchlist is empty"}
          </h2>
        </div>
        <Link className="text-sm text-[var(--accent-text)]" href="/watchlist">
          Open Watchlist
        </Link>
      </div>
      {savedScenarios.length === 0 ? (
        <p className="text-sm leading-6 text-[var(--text-muted)]">
          Start with something real: a truck, rent, elder care, tuition, or any
          expense you want to understand in purchasing-power terms.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {savedScenarios.slice(0, 4).map((savedScenario) => {
            const result = calculateScenario(savedScenario.scenario);
            return (
              <div
                key={savedScenario.id}
                className="rounded-md border border-[var(--neutral-line-soft)] bg-[var(--surface-soft)] p-4"
              >
                <p className="font-medium text-[var(--text-primary)]">
                  {savedScenario.scenario.itemName}
                </p>
                <p className="mt-2 text-sm text-[var(--text-muted)]">
                  {formatCurrency(
                    savedScenario.scenario.currentItemPriceUSD,
                    normalizeCurrencyCode(savedScenario.scenario.currencyCode),
                  )} ={" "}
                  <span className="text-[var(--accent-text)]">
                    {formatBTC(result.currentItemCostBTC)} BTC
                  </span>
                </p>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function WeeklyReportPreview({
  savedScenarios,
  impacts,
  usdBTCPrice,
}: {
  savedScenarios: SavedScenario[];
  impacts: ScenarioImpact[];
  usdBTCPrice: number;
}) {
  const reportDate = new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date());
  const biggestImpact = getBiggestImpact(impacts);
  const pricedExamples = applyBTCPriceToScenarios(
    scenarios.slice(0, 3),
    usdBTCPrice,
  );

  return (
    <section className="panel rounded-lg p-5 sm:p-7">
      <div className="mb-5 flex items-start gap-4">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[var(--accent-line)] bg-[var(--accent-surface)] text-[var(--accent-text)]">
          <CalendarDays size={20} />
        </div>
        <div>
          <p className="eyebrow mb-3">Weekly report preview</p>
          <h2 className="text-2xl font-medium text-[var(--text-primary)]">
            Cost-of-life report
          </h2>
          <p className="mt-2 text-sm text-[var(--text-muted)]">
            {reportDate} at {formatCurrency(usdBTCPrice, "USD")} BTC
          </p>
        </div>
      </div>

      <div className="space-y-5">
        <ReportSection title="Your saved scenarios">
          {savedScenarios.length > 0 ? (
            <ul className="space-y-2 text-sm leading-6 text-[var(--text-muted)]">
              {impacts.slice(0, 3).map((impact) => (
                <li key={impact.itemName}>{buildSavedScenarioImpactCopy(impact)}</li>
              ))}
            </ul>
          ) : (
            <p className="text-sm leading-6 text-[var(--text-muted)]">
              No saved scenarios yet. The report can include popular examples
              until a user saves their first goal.
            </p>
          )}
        </ReportSection>

        <ReportSection title="Biggest BTC-term change">
          <p className="text-sm leading-6 text-[var(--text-muted)]">
            {biggestImpact
              ? buildScenarioChangeInsight({
                  itemName: biggestImpact.itemName,
                  btcDifference: biggestImpact.btcDifference,
                  percentDifference: biggestImpact.percentDifference,
                  windowLabel: "this week",
                  usePercent: true,
                })
              : "Popular examples are ready to fill this section until saved scenarios exist."}
          </p>
        </ReportSection>

        <ReportSection title="Popular life-cost examples">
          <div className="grid gap-2">
            {pricedExamples.map((scenario) => {
              const result = calculateScenario(scenario);
              return (
                <p
                  key={scenario.slug}
                  className="text-sm leading-6 text-[var(--text-muted)]"
                >
                  {scenario.itemName}:{" "}
                  <span className="text-[var(--text-primary)]">
                    {formatBTC(result.currentItemCostBTC)} BTC
                  </span>{" "}
                  today
                </p>
              );
            })}
          </div>
        </ReportSection>

        <ReportSection title="Educational note of the week">
          <p className="text-sm leading-6 text-[var(--text-muted)]">
            A price can rise in dollars while falling in BTC terms. Denominated
            is measuring purchasing power, not predicting future prices.
          </p>
        </ReportSection>
      </div>

      <p className="mt-5 text-xs leading-5 text-[var(--text-subtle)]">{DISCLAIMER}</p>
      <p className="mt-3 text-xs leading-5 text-[var(--text-subtle)]">
        Review your weekly summary here or request a copy from Email reports.
      </p>
    </section>
  );
}

function EmailPreferencesPanel({
  email,
  preferences,
  onToggle,
  accountBacked,
  subscribed = false,
  onSubscribe,
}: {
  email: string;
  preferences: EmailPreferences;
  onToggle: (key: keyof EmailPreferences) => void | Promise<void>;
  accountBacked: boolean;
  subscribed?: boolean;
  onSubscribe?: (enabled: boolean) => Promise<null>;
}) {
  const [saving, setSaving] = useState(false);
  const [preferenceError, setPreferenceError] = useState("");
  async function savePreference(action: () => void | Promise<unknown>) {
    setSaving(true);
    setPreferenceError("");
    try { await action(); } catch { setPreferenceError("Your preference could not be saved. Please try again."); }
    finally { setSaving(false); }
  }
  const [reportStatus, setReportStatus] = useState<
    "idle" | "sending" | "sent" | "error"
  >("idle");
  const [reportMessage, setReportMessage] = useState("");
  const options: Array<{
    key: keyof EmailPreferences;
    label: string;
    description: string;
  }> = [
    {
      key: "weeklyReport",
      label: "Weekly purchasing-power report",
      description: "A readable summary of saved scenarios and examples.",
    },
    {
      key: "scenarioUpdates",
      label: "Saved scenario updates",
      description: "Changes in BTC terms for the goals you care about.",
    },
    {
      key: "educationLessons",
      label: "Educational lessons",
      description: "Plain-English purchasing-power concepts.",
    },
    {
      key: "popularExamples",
      label: "Popular examples",
      description: "Cars, housing, elder care, tuition, and other life costs.",
    },
  ];

  async function sendWeeklyReport() {
    setReportStatus("sending");
    setReportMessage("");

    try {
      const response = await fetch("/api/email/weekly-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!response.ok) {
        setReportStatus("error");
        setReportMessage(
          payload?.error ?? "The weekly report could not be sent right now.",
        );
        return;
      }

      setReportStatus("sent");
      setReportMessage("This week's report was sent to your account email.");
    } catch {
      setReportStatus("error");
      setReportMessage("The weekly report could not be sent right now.");
    }
  }

  return (
    <section className="panel rounded-lg p-5 sm:p-7">
      <div className="mb-5 flex items-start gap-4">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[var(--accent-line)] bg-[var(--accent-surface)] text-[var(--accent-text)]">
          <Mail size={20} />
        </div>
        <div>
          <p className="eyebrow mb-3">Email reports</p>
          <h2 className="text-2xl font-medium text-[var(--text-primary)]">
            {email ? "Education preferences" : "No email saved yet"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-[var(--text-muted)]">
            {email
              ? `${accountBacked ? "Account email" : "Local preview email"}: ${email}`
              : "Sign in with a verified email to request purchasing-power reports."}
          </p>
        </div>
      </div>
      {accountBacked ? (
        <div className="mb-5 rounded-md border border-[var(--neutral-line-soft)] bg-[var(--surface-soft)] p-4">
          {onSubscribe ? (
            <label className="mb-5 flex items-start gap-3 text-sm leading-6 text-[var(--text-primary)]">
              <input type="checkbox" className="mt-1" checked={subscribed} disabled={saving}
                onChange={(event) => { const enabled = event.target.checked; void savePreference(() => onSubscribe(enabled)); }} />
              <span>Send me the weekly purchasing-power email automatically on Mondays.
                <span className="block text-[var(--text-muted)]">You can turn this off here at any time. Delivery uses your verified account email and requires Pro or Lifetime access.</span>
              </span>
            </label>
          ) : null}
          <p className="font-medium text-[var(--text-primary)]">Send this week&apos;s report</p>
          <p className="mt-1 text-sm leading-6 text-[var(--text-muted)]">
            Pro and Lifetime accounts can request one purchasing-power report
            per week.
          </p>
          <button
            type="button"
            className="outline-button mt-3 inline-flex items-center justify-center rounded-md px-4 py-3 text-sm font-medium text-[var(--accent-text)]"
            disabled={!preferences.weeklyReport || reportStatus === "sending" || reportStatus === "sent"}
            onClick={sendWeeklyReport}
          >
            {reportStatus === "sending" ? "Sending..." : reportStatus === "sent" ? "Report sent" : "Email this report"}
          </button>
          {reportMessage ? (
            <p
              role="status"
              className={`mt-3 text-sm leading-6 ${
                reportStatus === "sent" ? "text-[var(--accent-text)]" : "text-[var(--text-muted)]"
              }`}
            >
              {reportMessage}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="space-y-3">
        {options.map((option) => (
          <button
            key={option.key}
            type="button"
            aria-pressed={preferences[option.key]}
            className="flex w-full items-start gap-3 rounded-md border border-[var(--neutral-line-soft)] bg-[var(--surface-soft)] p-4 text-left"
            disabled={saving}
            onClick={() => void savePreference(() => onToggle(option.key))}
          >
            <span
              className={`mt-1 grid h-5 w-5 shrink-0 place-items-center rounded border ${
                preferences[option.key]
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--text-on-accent)]"
                  : "border-[var(--neutral-line)] text-transparent"
              }`}
            >
              <Check size={14} />
            </span>
            <span>
              <span className="block font-medium text-[var(--text-primary)]">
                {option.label}
              </span>
              <span className="mt-1 block text-sm leading-6 text-[var(--text-muted)]">
                {option.description}
              </span>
            </span>
          </button>
        ))}
      </div>
      <p className="mt-4 text-xs leading-5 text-[var(--text-subtle)]">
        {preferenceError ? <span role="alert" className="block">{preferenceError}</span> : null}
        Phone/SMS is not required. {accountBacked
          ? "These preferences are saved to your Denominated account."
          : "These settings stay on this device until you sign in."}
      </p>
    </section>
  );
}

function ReportSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-md border border-[var(--neutral-line-soft)] bg-[var(--surface-soft)] p-4">
      <h3 className="mb-2 text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
      {children}
    </div>
  );
}

function DashboardLoadingState() {
  return (
    <div className="container py-10">
      <section className="panel rounded-lg p-7 text-center sm:p-10">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full border border-[var(--accent-line)] bg-[var(--accent-surface)] text-[var(--accent-text)]">
          <CalendarDays size={24} />
        </div>
        <h1 className="mt-5 text-3xl font-medium text-[var(--text-primary)]">
          Loading your dashboard
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-[var(--text-muted)]">
          We are checking your account-backed scenarios and purchasing-power
          settings.
        </p>
      </section>
    </div>
  );
}

function DashboardSignInState() {
  return (
    <div className="container py-10">
      <section className="panel rounded-lg p-7 text-center sm:p-10">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full border border-[var(--accent-line)] bg-[var(--accent-surface)] text-[var(--accent-text)]">
          <CalendarDays size={24} />
        </div>
        <h1 className="mt-5 text-3xl font-medium text-[var(--text-primary)]">
          Sign in to open your dashboard
        </h1>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-[var(--text-muted)]">
          The calculator stays free. A Denominated account keeps saved
          scenarios and purchasing-power updates available across devices.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            className="copper-button inline-flex items-center justify-center rounded-md px-5 py-3 font-semibold"
            href="/sign-up"
          >
            Create account
          </Link>
          <Link
            className="outline-button inline-flex items-center justify-center rounded-md px-5 py-3 font-semibold text-[var(--accent-text)]"
            href="/sign-in"
          >
            Sign in
          </Link>
        </div>
      </section>
    </div>
  );
}

function subscribeToWatchlist(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(watchlistChangedEvent, onStoreChange);

  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(watchlistChangedEvent, onStoreChange);
  };
}

function getWatchlistSnapshot() {
  const raw = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);

  if (raw === cachedWatchlistRaw) {
    return cachedWatchlistSnapshot;
  }

  cachedWatchlistRaw = raw;
  cachedWatchlistSnapshot = parseSavedScenarios(raw);

  return cachedWatchlistSnapshot;
}

function getServerWatchlistSnapshot() {
  return emptyWatchlist;
}

function subscribeToPlanTier(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);

  return () => window.removeEventListener("storage", onStoreChange);
}

function getPlanTierSnapshot(): PlanTier {
  return getMockPlanTierFromStorage(window.localStorage);
}

function getServerPlanTierSnapshot(): PlanTier {
  return "noAccount";
}
