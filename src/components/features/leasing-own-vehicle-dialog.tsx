"use client";

import { useState } from "react";
import { FileUp } from "lucide-react";
import { Button, Input, Select } from "@/components/ui";
import { DialogModal } from "@/components/ui/dialog-modal";
import { maskPhoneInput } from "@/lib/formatters";
import { LEASING_CALC, LEASING_REGIONS, LEASING_VEHICLE_KINDS } from "@/lib/leasing";

export function LeasingOwnVehicleDialog({
  open,
  onClose,
  onCreated,
  companyName,
  fullName,
  phone,
  email,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
  companyName: string;
  fullName: string;
  phone: string;
  email: string;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({
    brand: "",
    model: "",
    year: "",
    vehicleKind: "truck",
    dealer: "",
    qty: "1",
    price: "",
    city: "",
    termMonths: String(LEASING_CALC.defaultTermMonths),
    advancePct: String(LEASING_CALC.defaultAdvancePct),
    desiredPayment: "",
    contactName: fullName,
    contactPhone: maskPhoneInput(phone) || phone,
    contactEmail: email,
    consent1: false,
    consent2: false,
  });

  function patch<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function submit(draft: boolean) {
    setError("");
    if (!draft) {
      if (!form.consent1 || !form.consent2) {
        setError("Примите оба согласия, чтобы отправить заявку");
        return;
      }
      if (!form.brand.trim() || !form.model.trim()) {
        setError("Укажите марку и модель техники");
        return;
      }
    }
    setSaving(true);
    const fd = new FormData();
    fd.set("vehicleBrand", form.brand);
    fd.set("vehicleModel", form.model);
    fd.set("vehicleYear", form.year);
    fd.set("vehicleKind", form.vehicleKind);
    fd.set("dealerName", form.dealer);
    fd.set("quantity", form.qty);
    fd.set("vehiclePrice", form.price);
    fd.set("city", form.city);
    fd.set("termMonths", form.termMonths);
    fd.set("advancePct", form.advancePct);
    fd.set("desiredPayment", form.desiredPayment);
    fd.set("contactName", form.contactName);
    fd.set("contactPhone", form.contactPhone);
    fd.set("contactEmail", form.contactEmail);
    fd.set("consentPersonal", String(form.consent1));
    fd.set("draft", String(draft));
    if (file) fd.set("dealerOffer", file);
    const res = await fetch("/api/leasing-applications", { method: "POST", body: fd });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Не удалось сохранить заявку");
      return;
    }
    onCreated(json.application.id);
    onClose();
  }

  return (
    <DialogModal
      open={open}
      onClose={onClose}
      title="Своя техника / КП дилера"
      width={640}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Отмена
          </Button>
          <Button variant="outline" onClick={() => void submit(true)} disabled={saving}>
            Черновик
          </Button>
          <Button onClick={() => void submit(false)} disabled={saving}>
            {saving ? "Отправка…" : "Отправить заявку"}
          </Button>
        </>
      }
    >
      <div className="max-h-[70vh] space-y-5 overflow-y-auto pr-1">
        <p className="text-sm text-muted-foreground">
          Заявка для техники, которой нет в каталоге, или по коммерческому предложению дилера. Компания{" "}
          <span className="font-medium text-foreground">{companyName}</span> подставится автоматически — повторно
          вводить реквизиты не нужно.
        </p>
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Информация по авто</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Марка *" value={form.brand} onChange={(e) => patch("brand", e.target.value)} />
            <Input
              label="Модель *"
              value={form.model}
              disabled={!form.brand.trim()}
              onChange={(e) => patch("model", e.target.value)}
            />
            <Input
              label="Год"
              type="number"
              value={form.year}
              disabled={!form.model.trim()}
              onChange={(e) => patch("year", e.target.value)}
            />
            <Select
              label="Тип ТС"
              value={form.vehicleKind}
              onChange={(e) => patch("vehicleKind", e.target.value)}
              options={LEASING_VEHICLE_KINDS.map((k) => ({ value: k.value, label: k.label }))}
            />
            <Input label="Дилер" value={form.dealer} onChange={(e) => patch("dealer", e.target.value)} />
            <Input label="Количество" type="number" min={1} value={form.qty} onChange={(e) => patch("qty", e.target.value)} />
            <Input
              label="Стоимость, ₽"
              type="number"
              value={form.price}
              onChange={(e) => patch("price", e.target.value)}
            />
            <Select
              label="Город / регион"
              value={form.city}
              onChange={(e) => patch("city", e.target.value)}
              options={[{ value: "", label: "Не указан" }, ...LEASING_REGIONS]}
            />
          </div>
        </section>
        <section className="space-y-2">
          <h3 className="text-sm font-semibold">Коммерческое предложение дилера</h3>
          <label
            className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-surface-elevated px-4 py-6 text-center text-sm hover:border-brand/40"
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) setFile(dropped);
            }}
          >
            <FileUp className="mb-2 text-brand" size={22} />
            <span className="font-medium">{file ? file.name : "Перетащите файл или выберите с компьютера"}</span>
            <span className="mt-1 text-xs text-muted-foreground">PDF, Word, Excel · до 12 МБ</span>
            <input
              type="file"
              className="hidden"
              accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Параметры лизинга</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <Select
              label="Срок, мес."
              value={form.termMonths}
              onChange={(e) => patch("termMonths", e.target.value)}
              options={LEASING_CALC.termMonths.map((m) => ({ value: String(m), label: `${m} мес.` }))}
            />
            <Input
              label="Аванс, % (от 5%)"
              type="number"
              min={5}
              value={form.advancePct}
              onChange={(e) => patch("advancePct", e.target.value)}
            />
            <Input
              label="Желаемый платёж, ₽/мес."
              type="number"
              value={form.desiredPayment}
              onChange={(e) => patch("desiredPayment", e.target.value)}
            />
          </div>
        </section>
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Контакты</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Контактное лицо" value={form.contactName} onChange={(e) => patch("contactName", e.target.value)} />
            <Input
              label="Телефон"
              value={form.contactPhone}
              onChange={(e) => patch("contactPhone", maskPhoneInput(e.target.value))}
            />
            <Input
              label="Email"
              className="sm:col-span-2"
              value={form.contactEmail}
              onChange={(e) => patch("contactEmail", e.target.value)}
            />
          </div>
        </section>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1 accent-[var(--brand)]"
            checked={form.consent1}
            onChange={(e) => patch("consent1", e.target.checked)}
          />
          Согласие на обработку персональных данных
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1 accent-[var(--brand)]"
            checked={form.consent2}
            onChange={(e) => patch("consent2", e.target.checked)}
          />
          Согласие с направлением заявки партнёрам РУСИНВЕСТ
        </label>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </DialogModal>
  );
}
