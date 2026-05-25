"use client";

import { useEffect, useState } from "react";
import { Button, Card, Input } from "@/components/ui";

type Instruction = {
  id: string;
  fileName: string;
  shippingLine: string;
  uploadedAt: string;
};

export function EmptyEquipmentSection() {
  const [current, setCurrent] = useState<Instruction | null>(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    fetch("/api/empty-equipment")
      .then((r) => r.json())
      .then((d) => setCurrent(d.instruction || null));
  }, []);

  async function upload(file: File) {
    setUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/empty-equipment", { method: "POST", body: fd });
    const data = await res.json();
    if (res.ok) setCurrent(data.instruction);
    else alert(data.error || "Ошибка загрузки");
    setUploading(false);
  }

  return (
    <Card title="Сдача порожнего оборудования">
      <div className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Скачайте шаблон Excel, заполните инструкцию по сдаче порожних контейнеров и загрузите файл обратно.
          Актуальная версия будет доступна всем участникам перевозок с вашей морской линией.
        </p>
        <div className="flex flex-wrap gap-3">
          <a href="/api/empty-equipment/template" download>
            <Button type="button" variant="secondary">Скачать шаблон</Button>
          </a>
          <Input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
            disabled={uploading}
          />
        </div>
        {current && (
          <div className="rounded-xl border border-border p-3 flex items-center justify-between gap-3">
            <div>
              <p className="font-medium">{current.fileName}</p>
              <p className="text-xs text-muted-foreground">
                Линия: {current.shippingLine} · обновлено {new Date(current.uploadedAt).toLocaleString("ru-RU")}
              </p>
            </div>
            <a href={`/api/empty-equipment/${current.id}`} className="text-brand shrink-0" target="_blank" rel="noreferrer">
              Скачать
            </a>
          </div>
        )}
      </div>
    </Card>
  );
}
