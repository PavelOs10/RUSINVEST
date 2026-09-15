"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, FileText } from "lucide-react";
import type { HelpTopic } from "@/lib/carrier-help-content";
import { cn } from "@/lib/utils";

export function HelpTopicExplorer({
  title,
  subtitle,
  items,
  footer,
}: {
  title: string;
  subtitle: string;
  items: HelpTopic[];
  footer?: React.ReactNode | ((topic: HelpTopic) => React.ReactNode);
}) {
  const [activeId, setActiveId] = useState(items[0]?.id ?? "");
  const active = useMemo(
    () => items.find((item) => item.id === activeId) ?? items[0],
    [items, activeId]
  );

  if (!active) {
    return (
      <div className="rounded-2xl border border-border bg-surface px-6 py-12 text-center text-sm text-muted-foreground">
        Материалов пока нет
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(240px,300px)_minmax(0,1fr)] lg:items-start">
        <aside className="rounded-2xl border border-border bg-surface p-2 shadow-sm">
          <p className="px-3 pb-2 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Содержание
          </p>
          <ul className="space-y-0.5">
            {items.map((item) => {
              const selected = item.id === active.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveId(item.id)}
                    onFocus={() => setActiveId(item.id)}
                    onClick={() => setActiveId(item.id)}
                    className={cn(
                      "w-full rounded-xl px-3 py-2.5 text-left transition-all duration-200",
                      selected
                        ? "bg-brand/10 text-brand shadow-sm"
                        : "text-foreground/80 hover:bg-surface-hover hover:text-foreground"
                    )}
                  >
                    {item.kicker && (
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {item.kicker}
                      </span>
                    )}
                    <span className="mt-0.5 block text-sm font-medium leading-snug">{item.title}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        <article
          key={active.id}
          className="help-topic-enter min-h-[280px] rounded-2xl border border-border bg-surface p-6 shadow-sm lg:p-8"
        >
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {active.kicker && (
              <span className="rounded-full bg-brand/10 px-2.5 py-0.5 font-semibold text-brand">
                {active.kicker}
              </span>
            )}
            {active.date && <span>{active.date}</span>}
          </div>
          <h2 className="mt-3 text-xl font-bold leading-snug tracking-tight">{active.title}</h2>
          <div className="mt-4 space-y-3 text-sm leading-relaxed text-foreground/85">
            {active.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
          {typeof footer === "function" ? footer(active) : footer}
        </article>
      </div>
    </div>
  );
}

export function HelpLegalFooter({ privacyHref = "/privacy" }: { privacyHref?: string }) {
  return (
    <div className="mt-6 flex flex-wrap gap-3 border-t border-border pt-5">
      <Link
        href={privacyHref}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-medium text-brand transition-colors hover:bg-brand/5"
      >
        <FileText size={15} />
        Открыть политику
        <ArrowUpRight size={14} />
      </Link>
    </div>
  );
}
