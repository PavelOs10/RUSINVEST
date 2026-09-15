import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui";
import { formatDate, decimalToNumber } from "@/lib/utils";
import { AdminTariffsEditor } from "@/components/features/admin-tariffs-editor";

export default async function AdminTariffsPage() {
  const session = await requireSession(["admin"]);
  if (!session) redirect("/login");

  const [platon, tolls] = await Promise.all([
    prisma.platonTariff.findMany({ orderBy: { validFrom: "desc" } }),
    prisma.tollRate.findMany({ orderBy: [{ roadRef: "asc" }, { entryCode: "asc" }] }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Тарифы дорог</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ставки версионируются по дате выезда. Платон и Автодор не хардкодятся в интерфейсе — только из этих таблиц
          (или консервативного каталога с пометкой «оценка»). Подтверждённый снимок расчёта маршрута не перезаписывается.
        </p>
      </div>

      <AdminTariffsEditor />

      <Card title="Платон (₽/км федеральных бесплатных)">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="py-2 pr-3">Ставка</th>
                <th className="py-2 pr-3">С</th>
                <th className="py-2 pr-3">По</th>
                <th className="py-2 pr-3">Статус</th>
                <th className="py-2">Источник / примечание</th>
              </tr>
            </thead>
            <tbody>
              {platon.map((row) => (
                <tr key={row.id} className="border-b border-border/70">
                  <td className="py-2 pr-3 font-medium">{decimalToNumber(row.ratePerKm).toFixed(2)} ₽/км</td>
                  <td className="py-2 pr-3">{formatDate(row.validFrom)}</td>
                  <td className="py-2 pr-3">{row.validTo ? formatDate(row.validTo) : "бессрочно"}</td>
                  <td className="py-2 pr-3">{row.status}</td>
                  <td className="py-2 text-muted-foreground">
                    {[row.sourceUrl, row.note].filter(Boolean).join(" — ") || "—"}
                  </td>
                </tr>
              ))}
              {!platon.length && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-muted-foreground">
                    Нет записей. Тариф создаётся при первом расчёте маршрута (5,19 ₽/км с 01.03.2026).
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Автодор — въезд/выезд (категория IV)">
        <p className="mb-3 text-xs text-muted-foreground">
          Цена — не «км × ставка», а типичная пара въезд–выезд по коридору М-4 / М-11 / М-12. Неизвестные участки —
          «нужна проверка», не 0 ₽.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-muted-foreground">
                <th className="py-2 pr-3">Дорога</th>
                <th className="py-2 pr-3">Въезд</th>
                <th className="py-2 pr-3">Выезд</th>
                <th className="py-2 pr-3">Кат.</th>
                <th className="py-2 pr-3">Цена</th>
                <th className="py-2 pr-3">С</th>
                <th className="py-2">Статус</th>
              </tr>
            </thead>
            <tbody>
              {tolls.map((row) => (
                <tr key={row.id} className="border-b border-border/70">
                  <td className="py-2 pr-3">
                    {row.roadRef}
                    {row.roadName ? <span className="text-muted-foreground"> · {row.roadName}</span> : null}
                  </td>
                  <td className="py-2 pr-3">{row.entryCode}</td>
                  <td className="py-2 pr-3">{row.exitCode}</td>
                  <td className="py-2 pr-3">{row.vehicleCategory}</td>
                  <td className="py-2 pr-3 font-medium">
                    {Math.round(decimalToNumber(row.priceRub)).toLocaleString("ru-RU")} ₽
                  </td>
                  <td className="py-2 pr-3">{formatDate(row.validFrom)}</td>
                  <td className="py-2">{row.status}</td>
                </tr>
              ))}
              {!tolls.length && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-muted-foreground">
                    Справочник пуст. Строки появятся при первом расчёте, если таблица пустая.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
