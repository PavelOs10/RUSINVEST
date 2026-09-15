"use client";

import { defaultAxleLayout, parseAxleLayout, type AxleLayout, type AxleWheelKind } from "@/lib/axle-layout";
import { cn } from "@/lib/utils";

const AXLE_COUNTS = [1, 2, 3, 4, 5, 6, 7, 8];

function WheelDot({ dual }: { dual: boolean }) {
  if (!dual) {
    return <span className="h-3.5 w-3.5 rounded-full border-2 border-foreground/70 bg-surface" />;
  }
  return (
    <span className="flex items-center gap-0.5">
      <span className="h-3.5 w-3.5 rounded-full border-2 border-foreground/70 bg-surface" />
      <span className="h-3.5 w-3.5 rounded-full border-2 border-foreground/70 bg-surface" />
    </span>
  );
}

export function AxleLayoutEditor({
  kind,
  value,
  readOnly,
  onChange,
}: {
  kind: "truck" | "trailer";
  value: unknown;
  readOnly?: boolean;
  onChange: (next: AxleLayout) => void;
}) {
  const layout = parseAxleLayout(value, kind);
  const isTrailer = kind === "trailer";

  function setCount(count: number) {
    const next = parseAxleLayout({ ...layout, axleCount: count }, kind);
    onChange(next);
  }

  function setAxle(index: number, wheel: AxleWheelKind) {
    const axles = layout.axles.map((a, i) => (i === index ? wheel : a));
    onChange({ ...layout, axles });
  }

  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold">Колёсная схема</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Сколько осей у {isTrailer ? "прицепа" : "тягача"} и где стоят одиночные колёса или спарка. Схема шин
          на учёте покрышек строится автоматически.
        </p>
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-muted-foreground">Количество осей</p>
        <div className="flex flex-wrap gap-1.5">
          {AXLE_COUNTS.map((n) => (
            <button
              key={n}
              type="button"
              disabled={readOnly}
              onClick={() => setCount(n)}
              className={cn(
                "h-9 w-9 rounded-xl border text-sm font-medium transition-colors",
                layout.axleCount === n
                  ? "border-brand bg-brand/10 text-brand"
                  : "border-border text-muted-foreground hover:border-brand/40 hover:text-foreground",
                readOnly && "cursor-default opacity-70"
              )}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        {layout.axles.map((wheel, i) => {
          const axleName = isTrailer
            ? `Ось ${i + 1}`
            : i === 0
              ? "1 ось — рулевая"
              : `${i + 1} ось`;
          return (
            <div
              key={i}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-3 py-2.5"
            >
              <p className="text-sm font-medium">{axleName}</p>
              <div className="flex gap-1 rounded-full bg-surface-hover p-0.5">
                {(["single", "dual"] as const).map((kindValue) => (
                  <button
                    key={kindValue}
                    type="button"
                    disabled={readOnly}
                    onClick={() => setAxle(i, kindValue)}
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                      wheel === kindValue
                        ? "bg-surface text-brand shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {kindValue === "single" ? "Одиночные" : "Спарка"}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {!isTrailer && (
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={layout.spare}
            disabled={readOnly}
            onChange={(e) => onChange({ ...layout, spare: e.target.checked })}
          />
          Запасное колесо на схеме
        </label>
      )}

      <div className="rounded-2xl border border-dashed border-border bg-surface-hover/40 px-4 py-4">
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Как будет выглядеть схема
        </p>
        <div className="flex items-center justify-center gap-6">
          <div className="flex flex-col items-center gap-3">
            {layout.axles.map((wheel, i) => (
              <div key={i} className="flex items-center gap-8">
                <WheelDot dual={wheel === "dual"} />
                <span className="h-px w-10 bg-border" />
                <WheelDot dual={wheel === "dual"} />
              </div>
            ))}
            {layout.spare && (
              <div className="flex items-center gap-2 pt-1 text-[11px] text-muted-foreground">
                <WheelDot dual={false} />
                запаска
              </div>
            )}
          </div>
        </div>
        <p className="mt-3 text-center text-[11px] text-muted-foreground">
          {layout.axles.reduce((s, a) => s + (a === "dual" ? 4 : 2), 0) + (layout.spare ? 1 : 0)} колёс
          {" · "}
          {layout.axleCount} {layout.axleCount === 1 ? "ось" : layout.axleCount < 5 ? "оси" : "осей"}
        </p>
        <button
          type="button"
          disabled={readOnly}
          className="mt-2 text-xs text-muted-foreground hover:text-foreground"
          onClick={() => onChange(defaultAxleLayout(kind))}
        >
          Сбросить к стандартной схеме
        </button>
      </div>
    </section>
  );
}
