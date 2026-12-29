"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { activityReport, dateLabel, minimumForCopy, type Activity } from "@/lib/activity";
import { copyText } from "@/lib/clipboard";

export function OwnerActivity() {
  const [data, setData] = useState<Activity | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current: AbortController | undefined;
    async function refresh() {
      current?.abort();
      if (document.hidden) return;
      const controller = new AbortController();
      current = controller;
      try {
        const response = await fetch("/api/admin/activity", {
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const report = await response.json();
        if (!controller.signal.aborted) {
          setData(report);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setData(null);
          setFailed(true);
        }
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      current?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  if (!data) return <p role="status" className="mt-6">{failed
    ? "Activity unavailable. Check your owner sign-in. Retrying in 30 seconds."
    : "Loading activity..."}</p>;
  return <ActivityReport data={data} />;
}

export function ActivityReport({ data }: { data: Activity }) {
  const [period, setPeriod] = useState<7 | 30>(7);
  const { totals, daily, ranking, range, newsletter, other } = activityReport(data, period);
  const max = Math.max(...daily.map(d => d.calculations), 1);
  const metrics = [
    ["Active browsers", data.active.toLocaleString("en-US") + (data.capped ? "+" : ""), "Last 5 minutes"],
    ["Calculator runs", totals.calculations.toLocaleString("en-US"), "Completed scenarios"],
    ["Example opens", totals.opens.toLocaleString("en-US"), "Home and library"],
    ["Result copies", totals.copies.toLocaleString("en-US"), "Text and links"],
  ];

  return (
    <>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
        <p className="text-sm text-[var(--text-muted)]">
          {range} &middot; Updated {new Date(data.generatedAt).toISOString().slice(11, 16)} UTC
        </p>
        <div className="flex rounded-md border border-[var(--line)] p-1" aria-label="Report period" role="group">
          {([7, 30] as const).map(n => (
            <button key={n} type="button" onClick={() => setPeriod(n)} aria-pressed={period === n}
              className="cursor-pointer rounded px-4 py-2 text-sm aria-pressed:bg-[var(--accent-surface)] aria-pressed:text-[var(--accent-text)]">
              {n} days
            </button>
          ))}
        </div>
      </div>

      <dl className="my-7 grid grid-cols-2 gap-x-4 gap-y-7 border-y border-[var(--line)] py-7 lg:grid-cols-4">
        {metrics.map(([label, value, caption], i) => (
          <div key={label}>
            <dt className="text-sm">{label}</dt>
            <dd className={`metric mt-2 text-3xl md:text-4xl ${i === 0 ? "text-[var(--accent-text)]" : ""}`}>{value}</dd>
            <dd className="mt-1 text-xs text-[var(--text-muted)]">{caption}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-10 lg:grid-cols-[1.4fr_1fr]">
        <section className="min-w-0">
          <h2 className="text-2xl">Daily calculator runs</h2>
          {totals.calculations ? (
            <figure className="mt-4">
              <div className="flex h-48 items-end gap-1 border-b border-[var(--line)]">
                {daily.map(({ day, calculations }) => (
                  <div key={day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end"
                    title={dateLabel(day) + ": " + calculations}>
                    <span className={period === 7 ? "text-xs" : "sr-only"}>
                      <span className="sr-only">{dateLabel(day)}: </span>{calculations}
                    </span>
                    <div className="mt-1 w-full max-w-12 rounded-t-sm bg-[var(--accent-text)]"
                      style={{ height: (calculations / max) * 84 + "%" }} />
                  </div>
                ))}
              </div>
              <figcaption className="mt-2 flex justify-between text-xs text-[var(--text-muted)]">
                <span>{dateLabel(daily[0].day)}</span><span>Today (partial)</span>
              </figcaption>
            </figure>
          ) : <p className="mt-5 text-[var(--text-muted)]">No calculator runs recorded for this period.</p>}
        </section>

        <section>
          <h2 className="text-2xl">Top calculator examples</h2>
          <ol className="mt-3 divide-y divide-[var(--line)]">
            {ranking.map(({ name, count }) => (
              <li className="flex justify-between gap-3 py-3" key={name}>
                <span>{name}</span>
                <span className="tabular-nums text-[var(--accent-text)]">{count.toLocaleString("en-US")}</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 flex justify-between gap-3 text-sm text-[var(--text-muted)]">
            <span>Custom, default and shared runs</span>
            <span className="tabular-nums">{other.toLocaleString("en-US")}</span>
          </p>
          <p className="mt-3 text-sm text-[var(--text-muted)]">{ranking.length
            ? "Ranked by runs from selected examples."
            : "No selected examples have been calculated yet."}</p>
        </section>
      </div>

      <section className="mt-9 border-t border-[var(--line)] pt-7">
        <h2 className="text-2xl">Newsletter highlights</h2>
        {newsletter && <NewsletterCopy key={newsletter} text={newsletter} />}
        <p className="mt-3 text-sm text-[var(--text-muted)]">
          Drafts and named examples need at least {minimumForCopy} runs each. Counts are estimates and include repeat activity.
        </p>
      </section>
    </>
  );
}

function NewsletterCopy({ text }: { text: string }) {
  const [status, setStatus] = useState<"ready" | "copied" | "manual">("ready");
  async function copy() {
    try {
      await copyText(text);
      setStatus("copied");
    } catch {
      setStatus("manual");
    }
  }
  return (
    <div className="mt-5 flex flex-wrap items-start justify-between gap-5">
      <p className="max-w-2xl whitespace-pre-line leading-7">{text}</p>
      <button type="button" onClick={copy} className="outline-button inline-flex min-w-44 cursor-pointer items-center justify-center gap-2 px-5 py-3 text-sm" aria-live="polite">
        {status === "copied" ? <Check size={16} /> : <Copy size={16} />}
        {status === "copied" ? "Copied" : "Copy highlights"}
      </button>
      {status === "manual" && <p role="status">Copy unavailable. Select the draft text instead.</p>}
    </div>
  );
}
