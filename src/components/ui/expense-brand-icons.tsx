import { cn } from "@/lib/utils";

type IconProps = { className?: string; title?: string };

/** Фирменная плитка дизельного топлива: тёмно-синий фон, белая колонка и жёлтая капля. */
export function DieselBrandIcon({ className, title = "ДТ" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-5 w-5", className)} aria-label={title} role="img">
      <rect x="1" y="1" width="22" height="22" rx="6" fill="#0B3C91" />
      <circle cx="18.5" cy="5.5" r="8" fill="#fff" fillOpacity="0.08" />
      <rect x="5" y="17.4" width="10.2" height="1.8" rx="0.9" fill="#fff" />
      <rect x="6.2" y="5.6" width="7.8" height="12" rx="1.7" fill="#fff" />
      <rect x="7.7" y="7.3" width="4.8" height="3.3" rx="0.7" fill="#0B3C91" />
      <path d="M7.9 13.2h4.4" stroke="#0B3C91" strokeWidth="1.1" strokeLinecap="round" />
      <path
        d="M14.4 9.4h1.4c.7 0 1.2.5 1.2 1.2v3.9c0 .9.7 1.6 1.6 1.6s1.6-.7 1.6-1.6v-2.9"
        stroke="#fff"
        strokeWidth="1.3"
        fill="none"
        strokeLinecap="round"
      />
      <path d="M20.2 4.6c1 1.4 1.6 2.4 1.6 3.1a1.6 1.6 0 0 1-3.2 0c0-.7.6-1.7 1.6-3.1Z" fill="#FFC734" />
    </svg>
  );
}

/** Значок системы «Платон»: фирменный синий, белая литера P и дорожная лента. */
export function PlatonBrandIcon({ className, title = "Платон" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-5 w-5", className)} aria-label={title} role="img">
      <rect x="1" y="1" width="22" height="22" rx="6" fill="#0057B8" />
      <circle cx="19" cy="5" r="7.5" fill="#fff" fillOpacity="0.09" />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6.9 4.6h5.4c2.9 0 4.8 1.7 4.8 4.3s-1.9 4.4-4.9 4.4H9.7v2.3H6.9V4.6Zm2.8 2.4v3.9h2.5c1.4 0 2.2-.75 2.2-1.95S13.6 7 12.2 7H9.7Z"
        fill="#fff"
      />
      <path
        d="M3.4 19.1c2.9-1.9 5.1.5 8.6-.6 3-1 4.4-2.4 8.6-2.1"
        stroke="#fff"
        strokeWidth="2.2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M3.4 19.1c2.9-1.9 5.1.5 8.6-.6 3-1 4.4-2.4 8.6-2.1"
        stroke="#0057B8"
        strokeWidth="0.7"
        strokeLinecap="round"
        strokeDasharray="1.4 1.8"
        fill="none"
      />
    </svg>
  );
}

/** Значок «Автодор»: фирменный оранжевый, мост над магистралью. */
export function AvtodorBrandIcon({ className, title = "Автодор" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-5 w-5", className)} aria-label={title} role="img">
      <rect x="1" y="1" width="22" height="22" rx="6" fill="#F36F21" />
      <circle cx="5" cy="19" r="8" fill="#fff" fillOpacity="0.09" />
      <path d="M4.8 10.2C6.4 5.9 8.9 3.9 12 3.9s5.6 2 7.2 6.3" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      <path d="M3.9 10.4h16.2" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M9.1 20.1 10.85 11.9h2.3l1.75 8.2H9.1Z" fill="#fff" />
      <path d="M12 13.4v5.4" stroke="#F36F21" strokeWidth="1.1" strokeLinecap="round" strokeDasharray="1.4 1.6" />
    </svg>
  );
}

export function PerDiemBrandIcon({ className, title = "Суточные" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-5 w-5", className)} aria-label={title} role="img">
      <rect x="1" y="1" width="22" height="22" rx="6" fill="#9B1F22" fillOpacity="0.12" />
      <path d="M8 16.5c1.4-1.8 2.4-3.7 2.4-5.3 0-1.4-.8-2.3-2-2.3S6.4 9.8 6.4 11.2c0 1.6 1 3.5 2.4 5.3Zm8 0c1.4-1.8 2.4-3.7 2.4-5.3 0-1.4-.8-2.3-2-2.3s-2 .9-2 2.3c0 1.6 1 3.5 2.4 5.3Z" stroke="#9B1F22" strokeWidth="1.4" fill="none" />
      <path d="M9.2 16.8h5.6" stroke="#9B1F22" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export function DriverPayBrandIcon({ className, title = "Зарплата водителя" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-5 w-5", className)} aria-label={title} role="img">
      <rect x="1" y="1" width="22" height="22" rx="6" fill="#9B1F22" fillOpacity="0.12" />
      <circle cx="12" cy="9" r="2.4" stroke="#9B1F22" strokeWidth="1.4" fill="none" />
      <path d="M6.8 18c.8-2.6 2.6-4 5.2-4s4.4 1.4 5.2 4" stroke="#9B1F22" strokeWidth="1.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function RepairBrandIcon({ className, title = "Ремонт" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-5 w-5", className)} aria-label={title} role="img">
      <rect x="1" y="1" width="22" height="22" rx="6" fill="#9B1F22" fillOpacity="0.12" />
      <path d="M15.2 8.2a3.2 3.2 0 0 0-4.4 4.4l-3.6 3.6 1.6 1.6 3.6-3.6a3.2 3.2 0 0 0 4.4-4.4l-1.8 1.8-1.4-1.4 1.6-2Z" stroke="#9B1F22" strokeWidth="1.4" fill="none" strokeLinejoin="round" />
    </svg>
  );
}

export function OtherExpenseBrandIcon({ className, title = "Прочие" }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={cn("h-5 w-5", className)} aria-label={title} role="img">
      <rect x="1" y="1" width="22" height="22" rx="6" fill="#9B1F22" fillOpacity="0.12" />
      <circle cx="8" cy="12" r="1.3" fill="#9B1F22" />
      <circle cx="12" cy="12" r="1.3" fill="#9B1F22" />
      <circle cx="16" cy="12" r="1.3" fill="#9B1F22" />
    </svg>
  );
}

export const EXPENSE_BRAND_ICONS = {
  gsm: DieselBrandIcon,
  fuel: DieselBrandIcon,
  dt: DieselBrandIcon,
  platon: PlatonBrandIcon,
  avtodor: AvtodorBrandIcon,
  per_diem: PerDiemBrandIcon,
  driver: DriverPayBrandIcon,
  repair: RepairBrandIcon,
  other: OtherExpenseBrandIcon,
} as const;
