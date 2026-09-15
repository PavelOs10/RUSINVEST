import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatPrice(value: number) {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatWeight(tons: number) {
  return `${tons.toLocaleString("ru-RU")} т`;
}

const VAT_LABELS: Record<string, string> = {
  no_vat: "Без НДС",
  vat_0: "НДС 0%",
  vat_5: "НДС 5%",
  vat_7: "НДС 7%",
  vat_10: "НДС 10%",
  vat_20: "НДС 20%",
  vat_22: "НДС 22%",
};

export function formatVatMode(value: string | null | undefined) {
  if (!value) return "По условиям рейса";
  return VAT_LABELS[value] || value;
}
