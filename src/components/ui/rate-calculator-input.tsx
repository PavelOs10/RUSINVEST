"use client";

import { useMemo, useState } from "react";
import { Calculator } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatRatePerKm } from "@/lib/order-options";

type CalcKey =
  | "7" | "8" | "9" | "4" | "5" | "6" | "1" | "2" | "3" | "0" | "00" | "."
  | "+" | "-" | "*" | "/" | "=" | "C" | "CE" | "←" | "+/-" | "%" | "1/x" | "OK";

const ROWS: CalcKey[][] = [
  ["C", "CE", "←", "/"],
  ["7", "8", "9", "*"],
  ["4", "5", "6", "-"],
  ["1", "2", "3", "+"],
  ["+/-", "0", ".", "="],
  ["%", "00", "1/x", "OK"],
];

export function RateCalculatorInput({
  label,
  value,
  onChange,
  required,
  distanceKm,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  distanceKm?: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [display, setDisplay] = useState(value || "0");
  const [stored, setStored] = useState<number | null>(null);
  const [pendingOp, setPendingOp] = useState<string | null>(null);
  const [fresh, setFresh] = useState(false);

  const rate = Number(value) || 0;
  const perKm = useMemo(() => formatRatePerKm(rate, distanceKm), [rate, distanceKm]);

  function currentNum() {
    const n = parseFloat(display.replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  }

  function setDisplayNum(n: number) {
    const rounded = Math.round(n);
    setDisplay(String(Math.max(0, rounded)));
  }

  function applyOp(op: string, a: number, b: number) {
    switch (op) {
      case "+":
        return a + b;
      case "-":
        return a - b;
      case "*":
        return a * b;
      case "/":
        return b === 0 ? 0 : a / b;
      default:
        return b;
    }
  }

  function onDigit(key: string) {
    if (fresh) {
      setDisplay(key === "." ? "0." : key);
      setFresh(false);
      return;
    }
    if (key === ".") {
      if (display.includes(".")) return;
      setDisplay(display === "0" ? "0." : `${display}.`);
      return;
    }
    if (key === "00") {
      setDisplay(display === "0" ? "0" : `${display}00`);
      return;
    }
    setDisplay(display === "0" ? key : `${display}${key}`);
  }

  function onOperator(op: string) {
    const current = currentNum();
    if (stored !== null && pendingOp && !fresh) {
      const result = applyOp(pendingOp, stored, current);
      setStored(result);
      setDisplayNum(result);
    } else {
      setStored(current);
    }
    setPendingOp(op);
    setFresh(true);
  }

  function onEquals() {
    if (stored === null || !pendingOp) return;
    const result = applyOp(pendingOp, stored, currentNum());
    setDisplayNum(result);
    setStored(null);
    setPendingOp(null);
    setFresh(true);
  }

  function handleKey(key: CalcKey) {
    if (["7", "8", "9", "4", "5", "6", "1", "2", "3", "0", "00", "."].includes(key)) {
      onDigit(key);
      return;
    }
    switch (key) {
      case "+":
      case "-":
      case "*":
      case "/":
        onOperator(key);
        break;
      case "=":
        onEquals();
        break;
      case "C":
        setDisplay("0");
        setStored(null);
        setPendingOp(null);
        setFresh(false);
        break;
      case "CE":
        setDisplay("0");
        setFresh(false);
        break;
      case "←":
        setDisplay(display.length <= 1 || fresh ? "0" : display.slice(0, -1));
        setFresh(false);
        break;
      case "+/-":
        setDisplayNum(-currentNum());
        setFresh(false);
        break;
      case "%":
        setDisplayNum(currentNum() / 100);
        setFresh(true);
        break;
      case "1/x": {
        const n = currentNum();
        setDisplayNum(n === 0 ? 0 : 1 / n);
        setFresh(true);
        break;
      }
      case "OK":
        onChange(String(Math.max(0, Math.round(currentNum()))));
        setOpen(false);
        break;
    }
  }

  function openCalc() {
    setDisplay(value || "0");
    setStored(null);
    setPendingOp(null);
    setFresh(false);
    setOpen(true);
  }

  function onInputChange(raw: string) {
    // Разрешаем только цифры — чистый ручной ввод суммы
    const digits = raw.replace(/\D/g, "");
    onChange(digits);
  }

  return (
    <div className="space-y-1.5">
      {label && <label className="text-sm font-medium text-foreground/80">{label}</label>}
      <div className="relative">
        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={value}
          onChange={(e) => onInputChange(e.target.value)}
          required={required}
          placeholder="0"
          className={cn(
            "w-full rounded-xl border border-border bg-surface py-2.5 pl-4 pr-12 text-sm text-foreground",
            "placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15",
            "tabular-nums shadow-sm transition-all"
          )}
        />
        <button
          type="button"
          onClick={openCalc}
          title="Открыть калькулятор"
          aria-label="Открыть калькулятор"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-muted-foreground transition-colors hover:bg-brand/10 hover:text-brand"
        >
          <Calculator size={18} />
        </button>
      </div>
      {(rate > 0 || distanceKm) && (
        <p className="text-xs text-muted-foreground">
          {rate > 0 && <span>{rate.toLocaleString("ru-RU")} ₽</span>}
          {rate > 0 && distanceKm ? " · " : null}
          {distanceKm ? <span>≈ {Math.round(distanceKm)} км</span> : null}
          {rate > 0 && distanceKm ? (
            <span className="ml-1 font-medium text-brand">{perKm}</span>
          ) : null}
        </p>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-border bg-surface p-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-center justify-between">
              <p className="text-sm font-semibold text-foreground">Калькулятор ставки</p>
              <button
                type="button"
                className="rounded-lg px-2 py-1 text-xs text-muted-foreground hover:bg-surface-hover"
                onClick={() => setOpen(false)}
              >
                Закрыть
              </button>
            </div>
            <div className="mb-3 min-h-[44px] rounded-lg border border-border bg-background px-3 py-2 text-right text-2xl font-semibold tabular-nums">
              {Number(display.replace(",", ".")).toLocaleString("ru-RU")}
            </div>
            <div className="grid grid-cols-4 gap-1.5 text-sm">
              {ROWS.flat().map((key, i) => (
                <button
                  key={`${key}-${i}`}
                  type="button"
                  onClick={() => handleKey(key)}
                  className={cn(
                    "rounded-lg border border-border py-2.5 font-medium transition-colors hover:bg-surface-hover",
                    key === "OK" && "bg-brand text-white hover:bg-brand-light border-brand",
                    (key === "+" || key === "-" || key === "*" || key === "/" || key === "=") &&
                      "text-brand"
                  )}
                >
                  {key}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
