"use client";

import { Button } from "@/components/ui";

export function Pagination({
  page,
  totalPages,
  onPage,
  totalItems,
  compact,
}: {
  page: number;
  totalPages: number;
  onPage: (p: number) => void;
  totalItems: number;
  compact?: boolean;
}) {
  if (totalPages <= 1) return null;

  const pages: number[] = [];
  const start = Math.max(1, page - 2);
  const end = Math.min(totalPages, page + 2);
  for (let i = start; i <= end; i++) pages.push(i);

  const controls = (
    <div className="flex flex-wrap gap-1">
      <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Назад
      </Button>
      {pages.map((p) => (
        <Button
          key={p}
          size="sm"
          variant={p === page ? "primary" : "secondary"}
          onClick={() => onPage(p)}
        >
          {p}
        </Button>
      ))}
      <Button size="sm" variant="secondary" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
        Далее
      </Button>
    </div>
  );

  if (compact) return controls;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border/50 mt-4">
      <p className="text-xs text-muted-foreground">
        Показано страница {page} из {totalPages} ({totalItems} записей)
      </p>
      {controls}
    </div>
  );
}

export function paginate<T>(items: T[], page: number, pageSize: number) {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return { slice: items.slice(start, start + pageSize), totalPages, safePage };
}
