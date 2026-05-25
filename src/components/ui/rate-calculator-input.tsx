"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { formatRatePerKm } from "@/lib/order-options";

type CalcKey =
  | "7" | "8" | "9" | "4" | "5" | "6" | "1" | "2" | "3" | "0" | "00" | "."
  | "+" | "-" | "*" | "/" | "=" | "C" | "CE" | "←" | "+/-" | "%" | "1/x" | "OK";

const ROWS: CalcKey[][] = [
  ["7", "8", "9", "+", "-", "*"],
  ["4", "5", "6", "+/-", "%", "1/x"],
  ["1", "2", "3", "=", "C", "CE"],
  ["0", "00", ".", "OK", "←", "CE"],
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
      case "+": return a + b;
      case "-": return a - b;
      case "*": return a * b;
      case "/": return b === 0 ? 0 : a / b;
      default: return b;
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

  return (
    <div className="space-y-2">
      {label && <label className="text-sm font-medium text-foreground/80">{label}</label>}
      <button
        type="button"
        onClick={openCalc}
        className="w-full rounded-xl border border-border bg-surface px-4 py-3 min-h-[52px] text-left hover:bg-surface-hover transition-colors"
      >
        <div className="text-2xl font-semibold tabular-nums">{value ? Number(value).toLocaleString("ru-RU") : "0"}</div>
        <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
          {rate > 0 && <span>{rate.toLocaleString("ru-RU")} ₽</span>}
          {distanceKm ? <span>≈ {distanceKm} км</span> : null}
          {rate > 0 && distanceKm ? <span className="text-brand font-medium">{perKm}</span> : null}
        </div>
      </button>
      <input type="hidden" value={value} required={required} />

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={() => setOpen(false)}>
          <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="rounded-lg border border-border bg-background px-3 py-2 mb-3 text-right text-2xl font-semibold tabular-nums min-h-[44px]">
              {Number(display.replace(",", ".")).toLocaleString("ru-RU")}
            </div>
            <div className="grid grid-cols-6 gap-1.5 text-sm">
              {ROWS.flat().map((key, i) => (
                <button
                  key={`${key}-${i}`}
                  type="button"
                  onClick={() => handleKey(key)}
                  className={cn(
                    "rounded-lg border border-border py-2.5 font-medium hover:bg-surface-hover",
                    (key === "+" || key === "-" || key === "*" || key === "/" || key === "=" || key === "C" || key === "CE" || key === "OK") && "text-red-500"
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
