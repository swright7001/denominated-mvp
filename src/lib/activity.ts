import { getScenario } from "./scenarios";

export const dayMs = 86_400_000;
export const browserId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const minimumForCopy = 5;

export type ActivityDay = {
  day: number;
  calculations: number;
  opens: number;
  copies: number;
  presets: Record<string, number>;
};

export type Activity = {
  generatedAt: number;
  active: number;
  capped: boolean;
  days: ActivityDay[];
};

export function dateLabel(day: number) {
  return new Date(day * dayMs).toLocaleDateString("en-US", {
    month: "short", day: "numeric", timeZone: "UTC",
  });
}

export function activityReport(data: Activity, period: 7 | 30) {
  const today = Math.floor(data.generatedAt / dayMs);
  const start = today - period + 1;
  const daily = Array.from({ length: period }, (_, i) => {
    const day = start + i;
    return data.days.find(row => row.day === day) ??
      { day, calculations: 0, opens: 0, copies: 0, presets: {} };
  });
  const totals = { calculations: 0, copies: 0, opens: 0 };
  const counts = new Map<string, number>();
  for (const row of daily) {
    totals.calculations += row.calculations;
    totals.copies += row.copies;
    totals.opens += row.opens;
    for (const [slug, count] of Object.entries(row.presets)) {
      const name = getScenario(slug)?.itemName;
      if (name) counts.set(name, (counts.get(name) ?? 0) + count);
    }
  }
  const other = totals.calculations - Array.from(counts.values()).reduce((sum, count) => sum + count, 0);
  const ranking = Array.from(counts, ([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 5);
  const range = dateLabel(start) + " to " + dateLabel(today) + " UTC";
  const popular = ranking.filter(row => row.count >= minimumForCopy).slice(0, 3);
  const newsletter = totals.calculations < minimumForCopy ? "" : [
    "What people priced on Denominated (" + range + ")",
    "",
    "We recorded " + totals.calculations.toLocaleString("en-US") + " calculator runs during this period.",
    ...(popular.length ? ["", "The most popular examples were:",
      ...popular.map(({ name, count }) => name + ": " + count.toLocaleString("en-US") + " runs")] : []),
    "",
    "These are calculations, not purchases or unique people.",
  ].join("\n");
  return { totals, daily, ranking, range, newsletter, other };
}
