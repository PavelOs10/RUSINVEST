import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { COMPANY } from "@/components/legal-page";

const POSITIONING =
  "РУСИНВЕСТ — цифровой экспедитор, который объединяет заказчиков, перевозчиков и сервисы контейнерной логистики в одной системе.";

const LEGAL_LINKS = [
  { href: "/privacy", label: "Политика конфиденциальности" },
  { href: "/terms", label: "Условия использования" },
  { href: "/tariffs", label: "Тарифы" },
  { href: "/requisites", label: "Реквизиты" },
  { href: "/contacts", label: "Контакты" },
];

const NAV_LINKS = [
  { href: "/search", label: "Доступные грузы" },
  { href: "/#calculator", label: "Получить ставку" },
  { href: "/#how-it-works", label: "Как работаем" },
  { href: "/zakazchikam", label: "Заказчикам" },
  { href: "/perevozchikam", label: "Перевозчикам" },
  { href: "/konteynernye-avtoperevozki", label: "Контейнерные автоперевозки" },
];

const phoneHref = `tel:${COMPANY.phone.replace(/\D/g, "")}`;

export function Footer() {
  return (
    <footer className="border-t border-white/10 bg-[#101311] text-white">
      <div className="mx-auto grid max-w-[88rem] gap-12 px-5 py-16 md:grid-cols-[1.4fr_0.7fr_1fr] md:px-8 lg:px-12 lg:py-20">
        <div>
          <BrandLogo variant="light" />
          <p className="mt-6 max-w-md text-sm leading-relaxed text-white/55">{POSITIONING}</p>
          <p className="mt-8 font-display text-xs tracking-[0.22em] text-brand-light">ДАЛЬШЕ — БОЛЬШЕ</p>
        </div>

        <div>
          <h3 className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-white/40">Навигация</h3>
          <ul className="mt-4 space-y-2.5 text-sm text-white/80">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="hover:text-white">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-white/40">Документы и контакты</h3>
          <ul className="mt-4 space-y-2.5 text-sm text-white/80">
            {LEGAL_LINKS.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="hover:text-white">
                  {link.label}
                </Link>
              </li>
            ))}
            <li>
              <a href={phoneHref} className="hover:text-white">
                {COMPANY.phone}
              </a>
            </li>
            <li>
              <a href={`mailto:${COMPANY.email}`} className="hover:text-white">
                {COMPANY.email}
              </a>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-[88rem] flex-col gap-2 px-5 py-6 text-[0.7rem] uppercase tracking-wider text-white/35 md:flex-row md:items-center md:justify-between md:px-8 lg:px-12">
          <span>© 2026 {COMPANY.name}. Все права защищены.</span>
          <span>
            ИНН {COMPANY.inn} · <a href={phoneHref} className="hover:text-white/70">{COMPANY.phone}</a> ·{" "}
            <a href={`mailto:${COMPANY.email}`} className="hover:text-white/70">
              {COMPANY.email}
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}
