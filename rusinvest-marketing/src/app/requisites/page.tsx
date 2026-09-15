import type { Metadata } from "next";
import { COMPANY, LegalPage } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Реквизиты",
  description: "Юридические сведения ООО РУСИНВЕСТ-ЛОГИСТИК.",
  alternates: { canonical: "/requisites" },
};

export default function RequisitesPage() {
  return (
    <LegalPage title="Реквизиты" lead="Опубликованы только сведения, подтверждённые в рабочей платформе.">
      <dl className="grid gap-3 sm:grid-cols-[13rem_1fr]">
        <dt className="font-semibold text-ink">Полное наименование</dt><dd>{COMPANY.name}</dd>
        <dt className="font-semibold text-ink">ИНН</dt><dd>{COMPANY.inn}</dd>
        <dt className="font-semibold text-ink">Юридический адрес</dt><dd>{COMPANY.address}</dd>
        <dt className="font-semibold text-ink">Телефон</dt><dd><a href={`tel:${COMPANY.phone.replace(/\D/g, "")}`}>{COMPANY.phone}</a></dd>
        <dt className="font-semibold text-ink">Электронная почта</dt><dd><a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a></dd>
      </dl>
      <p>ОГРН и банковские реквизиты не публикуются до подтверждения заказчиком; они предоставляются по запросу и в договорных документах.</p>
    </LegalPage>
  );
}
