"use client";

import Link from "next/link";
import { Ship, Truck } from "lucide-react";
import { Button, Card } from "@/components/ui";

export function FinancingFleetPage() {
  return (
    <div className="space-y-6">
      <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-emerald-900 to-slate-800 p-8 text-white md:p-12">
        <div className="max-w-2xl space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs">
            <Ship size={14} /> РУСИНВЕСТ Флот
          </div>
          <h1 className="text-3xl font-bold md:text-4xl">Техника под ваш грузопоток</h1>
          <p className="text-white/85">
            Подбор тягачей и прицепов, лизинг и оборотное финансирование для контейнерных и генеральных грузов —
            в одной экосистеме РУСИНВЕСТ.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link href="/carrier/financing/leasing">
              <Button className="bg-white text-slate-900 hover:bg-white/90">Авто в лизинг</Button>
            </Link>
            <Link href="/carrier/financing/business">
              <Button variant="secondary" className="border-white/30 bg-white/10 text-white hover:bg-white/20">
                Финансирование бизнеса
              </Button>
            </Link>
          </div>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <Truck className="mb-3 h-8 w-8 text-brand" />
          <h2 className="font-semibold">Каталог техники</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Грузовые ТС и прицепы с ежемесячным платежом под логистику.
          </p>
        </Card>
        <Card>
          <h2 className="font-semibold">Финансирование рейсов</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            ГСМ, Платон, Автодор и ТО с погашением из будущих перевозок.
          </p>
        </Card>
        <Card>
          <h2 className="font-semibold">Сопровождение</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Менеджер РУСИНВЕСТ помогает с заявкой на лизинг и документами.
          </p>
        </Card>
      </div>
    </div>
  );
}
