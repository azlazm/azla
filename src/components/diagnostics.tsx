"use client";

import { useState } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { summary } from "@/lib/perf";
import { Button } from "@/components/ui/button";

/** Real measurements from this device, kept until the page is reloaded. */
export function Diagnostics() {
  const { t } = useI18n();
  const [rows, setRows] = useState(summary);
  return (
    <details onToggle={() => setRows(summary())} className="max-w-md text-sm">
      <summary className="cursor-pointer py-2 font-semibold">{t("perf.title")}</summary>
      <table className="w-full text-start tabular-nums">
        <thead><tr className="text-muted-foreground"><th /><th>n</th><th>p50</th><th>p95</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.metric}><th className="py-1 font-normal">{t(`perf.${r.metric}`)}</th><td>{r.count}</td><td>{r.p50 ?? "–"}</td><td>{r.p95 ?? "–"}</td></tr>)}</tbody>
      </table>
      <Button type="button" variant="outline" className="mt-2" onClick={() => setRows(summary())}>{t("perf.refresh")}</Button>
    </details>
  );
}
