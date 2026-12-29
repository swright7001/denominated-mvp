"use client";

import { useEffect, useState, type ComponentProps } from "react";

type Chart = typeof import("./BTCComparisonChart").BTCComparisonChart;

export function ExampleCostChart(props: ComponentProps<Chart>) {
  const [Chart, setChart] = useState<Chart | null>();

  // Prefetching an example from the library shouldn't download Recharts.
  function loadChart() {
    import("./BTCComparisonChart").then(
      (module) => setChart(() => module.BTCComparisonChart),
      () => setChart(null),
    );
  }

  useEffect(loadChart, []);

  if (Chart) return <Chart {...props} />;

  return (
    <section className="panel min-w-0 rounded-lg p-5 sm:p-7">
      <p className="eyebrow mb-5">Cost over time</p>
      <div className="grid h-80 min-h-80 place-items-center">
        {Chart === null ? (
          <div>
            <p role="status">The chart couldn’t load.</p>
            <button
              type="button"
              className="outline-button mt-3"
              onClick={() => {
                setChart(undefined);
                loadChart();
              }}
            >
              Retry chart
            </button>
          </div>
        ) : (
          <p className="muted">Loading chart…</p>
        )}
      </div>
    </section>
  );
}
