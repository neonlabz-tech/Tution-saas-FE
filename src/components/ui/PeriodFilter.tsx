import { useMemo, useState } from "react";
import { PERIOD_OPTIONS, getRange, type Period, type Range } from "@/lib/period";
import { addDays, toISO } from "@/lib/utils";
import { Input, Tabs } from "./primitives";

export function usePeriod<P extends Period = Exclude<Period, "day">>(initial: P = "year" as P) {
  const [period, setPeriod] = useState<P>(initial);
  const [custom, setCustom] = useState<Range>({ from: toISO(addDays(new Date(), -45)), to: toISO(new Date()) });
  const range = useMemo(() => getRange(period, custom), [period, custom]);
  return { period, setPeriod, custom, setCustom, range };
}

export function PeriodFilter<P extends Period>({
  state,
  includeDaily = false,
}: {
  state: ReturnType<typeof usePeriod<P>>;
  includeDaily?: boolean;
}) {
  const { period, setPeriod, custom, setCustom } = state;
  const options = includeDaily ? PERIOD_OPTIONS : PERIOD_OPTIONS.filter((p) => p.id !== "day");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Tabs items={options.map((p) => ({ id: p.id as P, label: p.label }))} value={period} onChange={setPeriod} />
      {period === "custom" && (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="date"
            value={custom.from}
            onChange={(e) => {
              if (e.target.value) setCustom((prev) => ({ ...prev, from: e.target.value }));
            }}
            className="w-full sm:w-40"
            aria-label="From date"
          />
          <span className="text-xs text-muted">to</span>
          <Input
            type="date"
            value={custom.to}
            onChange={(e) => {
              if (e.target.value) setCustom((prev) => ({ ...prev, to: e.target.value }));
            }}
            className="w-full sm:w-40"
            aria-label="To date"
          />
        </div>
      )}
    </div>
  );
}
