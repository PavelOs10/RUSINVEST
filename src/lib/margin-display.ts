export type MarginBand = "high" | "medium" | "low" | "negative" | "pending";

export type MarginDisplay = {
  band: MarginBand;
  percent: number | null;
  text: string;
  className: string;
};

/**
 * Маржинальность: число + текстовый статус.
 * высокая — зелёный, средняя — жёлтый, низкая/нейтральная — серый, отрицательная — красный.
 */
export function marginDisplay(params: {
  revenue: number;
  profit: number;
  costsEntered?: boolean;
}): MarginDisplay {
  if (params.costsEntered === false && params.revenue > 0) {
    return {
      band: "pending",
      percent: null,
      text: "Расчёт затрат",
      className: "text-amber-700 dark:text-amber-400",
    };
  }
  if (!params.revenue) {
    return {
      band: "low",
      percent: null,
      text: "Нейтральная",
      className: "text-muted-foreground",
    };
  }
  const percent = Math.round((params.profit / params.revenue) * 100);
  if (params.profit < 0) {
    return {
      band: "negative",
      percent,
      text: "Отрицательная",
      className: "text-red-600 dark:text-red-400",
    };
  }
  if (percent >= 25) {
    return {
      band: "high",
      percent,
      text: "Высокая",
      className: "text-emerald-600 dark:text-emerald-400",
    };
  }
  if (percent >= 12) {
    return {
      band: "medium",
      percent,
      text: "Средняя",
      className: "text-amber-600 dark:text-amber-400",
    };
  }
  return {
    band: "low",
    percent,
    text: percent === 0 ? "Нулевая" : "Низкая",
    className: "text-muted-foreground",
  };
}

export function formatExpenseShare(expenses: number, revenue: number) {
  if (!revenue) return `${expenses.toLocaleString("ru-RU")} ₽`;
  const pct = Math.round((expenses / revenue) * 100);
  return `${expenses.toLocaleString("ru-RU")} ₽ · ${pct}% от выручки`;
}
