"use client";

import { useEffect, useState } from "react";
import type { ScenarioInput, ScenarioResult } from "@/lib/types";

type Props = { scenario: ScenarioInput; result: ScenarioResult };
type Chart = typeof import("./BTCComparisonChart").BTCComparisonChart;

export function DetailedCostChart(props: Props) {
  const [open, setOpen] = useState(false);

  return (
    <details
      className="my-7"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="mb-4 copper-text">Detailed cost chart</summary>
      {open && <ChartPanel {...props} />}
    </details>
  );
}

function ChartPanel(props: Props) {
  const [Chart, setChart] = useState<Chart | null>();

  useEffect(() => {
    // Keep a failed chunk local to this panel. Reopening starts a new attempt.
    import("./BTCComparisonChart").then(
      (module) => setChart(() => module.BTCComparisonChart),
      () => setChart(null),
    );
  }, []);

  if (Chart === null) {
    return (
      <p role="status" className="muted">
        The chart couldn’t load. Reopen it to try again.
      </p>
    );
  }
  if (!Chart) {
    return (
      <p role="status" className="grid h-96 place-items-center muted">
        Loading chart. Your results are ready above.
      </p>
    );
  }
  return <Chart {...props} />;
}
