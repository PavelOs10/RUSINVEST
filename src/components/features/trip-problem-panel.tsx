"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button, Card, Input, Select, Textarea } from "@/components/ui";
import { TRIP_PROBLEM_SEVERITIES, TRIP_PROBLEM_STATUSES, labelOf } from "@/lib/dispatcher-constants";

type Row = {
  id: string;
  title: string;
  status: string;
  severity: string;
};

export function TripProblemPanel({
  tripId,
  basePath = "/dispatcher/problems",
  canCreate = true,
  showLinks = true,
}: {
  tripId: string;
  basePath?: string;
  canCreate?: boolean;
  showLinks?: boolean;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [title, setTitle] = useState("");
  const [severity, setSeverity] = useState("medium");
  const [description, setDescription] = useState("");

  async function load() {
    const res = await fetch(`/api/trip-problems?tripId=${tripId}&status=all`);
    const data = await res.json();
    setRows(data.problems || []);
  }

  useEffect(() => {
    void load();
  }, [tripId]);

  async function create() {
    if (title.trim().length < 3) return;
    const res = await fetch("/api/trip-problems", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tripId, title, severity, description }),
    });
    if (!res.ok) {
      alert((await res.json()).error || "Не удалось создать");
      return;
    }
    setTitle("");
    setDescription("");
    void load();
  }

  return (
    <Card title="Операционные проблемы">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">Открытых и закрытых проблем по этому рейсу нет</p>
      ) : (
        <ul className="mb-4 space-y-2 text-sm">
          {rows.map((row) => (
            <li key={row.id}>
              {showLinks ? (
                <Link href={`${basePath}/${row.id}`} className="text-brand hover:underline">
                  {row.title}
                </Link>
              ) : (
                <span className="font-medium">{row.title}</span>
              )}
              <span className="text-muted-foreground">
                {" "}
                · {labelOf(TRIP_PROBLEM_STATUSES, row.status)} · {labelOf(TRIP_PROBLEM_SEVERITIES, row.severity)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {canCreate && (
        <div className="space-y-2">
          <Input label="Новая проблема" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Select
            label="Критичность"
            options={TRIP_PROBLEM_SEVERITIES.map((s) => ({ value: s.value, label: s.label }))}
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
          />
          <Textarea label="Подтверждения / детали" value={description} onChange={(e) => setDescription(e.target.value)} />
          <Button size="sm" onClick={() => void create()}>
            Сообщить
          </Button>
        </div>
      )}
    </Card>
  );
}
