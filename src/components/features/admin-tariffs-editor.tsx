"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Textarea } from "@/components/ui";

export function AdminTariffsEditor() {
  const router = useRouter();
  const [rate, setRate] = useState("5.19");
  const [from, setFrom] = useState("2026-03-01");
  const [to, setTo] = useState("2027-01-31");
  const [source, setSource] = useState("https://platon.ru");
  const [note, setNote] = useState("");
  const [csv, setCsv] = useState(
    "road_ref;entry_code;exit_code;price_rub;vehicle_category;valid_from\nM-4;NVR;MSK;13500;IV;2026-01-01"
  );
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState("");

  async function savePlaton() {
    setSaving("platon");
    setMsg("");
    const res = await fetch("/api/admin/tariffs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "platon",
        ratePerKm: Number(rate.replace(",", ".")),
        validFrom: from,
        validTo: to || null,
        sourceUrl: source,
        note,
      }),
    });
    const json = await res.json();
    setSaving("");
    if (!res.ok) {
      setMsg(json.error || "Не удалось сохранить тариф Платона");
      return;
    }
    setMsg("Тариф Платона опубликован. Старые снимки расчётов не меняются.");
    router.refresh();
  }

  async function importCsv() {
    setSaving("csv");
    setMsg("");
    const res = await fetch("/api/admin/tariffs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "toll-csv", csv }),
    });
    const json = await res.json();
    setSaving("");
    if (!res.ok) {
      setMsg(json.error || "Не удалось импортировать CSV");
      return;
    }
    setMsg(`Добавлено тарифов Автодора: ${json.created}`);
    router.refresh();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-3 rounded-2xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Новый тариф Платона</h2>
        <Input label="Ставка, ₽/км" value={rate} onChange={(e) => setRate(e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Действует с" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input label="По" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <Input label="Источник" value={source} onChange={(e) => setSource(e.target.value)} />
        <Input label="Примечание" value={note} onChange={(e) => setNote(e.target.value)} />
        <Button type="button" onClick={() => void savePlaton()} disabled={Boolean(saving)}>
          {saving === "platon" ? "Сохранение…" : "Опубликовать"}
        </Button>
      </div>
      <div className="space-y-3 rounded-2xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">Импорт Автодора (CSV)</h2>
        <p className="text-xs text-muted-foreground">
          Колонки: road_ref, entry_code, exit_code, price_rub. Разделитель ; или ,. Подтверждённые расчёты заявок не
          перезаписываются.
        </p>
        <Textarea value={csv} onChange={(e) => setCsv(e.target.value)} className="min-h-[140px] font-mono text-xs" />
        <Button type="button" variant="secondary" onClick={() => void importCsv()} disabled={Boolean(saving)}>
          {saving === "csv" ? "Импорт…" : "Загрузить CSV"}
        </Button>
      </div>
      {msg ? <p className="text-sm text-muted-foreground lg:col-span-2">{msg}</p> : null}
    </div>
  );
}
