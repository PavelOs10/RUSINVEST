"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { inspectionTypeLabel } from "@/lib/inspection-options";

type Task = {
  id: string;
  type: string;
  status: string;
  dueAt: string;
  vehicle: { id: string; truckNumber: string; displayName: string | null; odometerKm: number | null; assignedTrailerId: string | null } | null;
  trailer: { id: string; truckNumber: string } | null;
  trip: { id: string; startCity?: string; endCity?: string; number?: string | null; route?: string; order?: { orderNumber: string } | null } | null;
};

export function DriverInspectionBanner() {
  const [tasks, setTasks] = useState<Task[]>([]);

  useEffect(() => {
    fetch("/api/driver-inspections?bootstrap=1")
      .then((r) => r.json())
      .then((j) => setTasks(j.tasks || []))
      .catch(() => undefined);
  }, []);

  if (!tasks.length) return null;
  const first = tasks[0];

  return (
    <Card className="border-brand/30 bg-brand/5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 font-semibold">
            <ClipboardCheck size={18} className="text-brand" />
            Пройти осмотр перед выездом
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {inspectionTypeLabel(first.type)}
            {first.vehicle ? ` · ${first.vehicle.displayName || first.vehicle.truckNumber}` : ""}
            {first.dueAt ? ` · до ${new Date(first.dueAt).toLocaleString("ru-RU")}` : ""}
            {first.trip && "order" in first.trip && first.trip.order?.orderNumber ? ` · ${first.trip.order.orderNumber}` : first.trip && "number" in first.trip && first.trip.number ? ` · ${first.trip.number}` : ""}
            {first.status === "missed" || (first.dueAt && new Date(first.dueAt).getTime() < Date.now()) ? " · Просрочен" : ""}
          </p>
        </div>
        <Link href="/driver/inspections">
          <Button>Открыть чек-лист</Button>
        </Link>
      </div>
    </Card>
  );
}
