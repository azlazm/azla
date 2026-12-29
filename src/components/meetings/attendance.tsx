"use client";

import { formatDateTime } from "@/lib/time";
import { useState } from "react";
import { useI18n } from "@/lib/i18n/provider";
import { download, toCsv, type AttendanceRow } from "@/lib/meetings/files";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";

export function Attendance({ meeting, code }: { meeting: string; code: string }) {
  const { t, locale } = useI18n();
  const [failed, setFailed] = useState(false);
  async function save() {
    const { data, error } = await createClient().rpc("attendance", { p_meeting: meeting });
    setFailed(Boolean(error));
    if (error) return;
    const time = (value: string | null) => (value ? formatDateTime(value, locale) : "");
    const header = [t("auth.name"), t("report.role"), t("report.joined"), t("report.left")];
    const rows = (data as AttendanceRow[]).map((r) => [r.display_name, r.role, time(r.joined_at), time(r.left_at)]);
    download(`attendance-${code}.csv`, toCsv([header, ...rows]), "text/csv");
  }
  return (
    <div className="grid justify-items-start gap-2">
      <Button type="button" variant="outline" onClick={save}>{t("report.download")}</Button>
      {failed && <p role="alert" className="text-sm text-red-500">{t("auth.failed")}</p>}
      <p className="text-xs text-muted-foreground">{t("report.hint")}</p>
    </div>
  );
}
