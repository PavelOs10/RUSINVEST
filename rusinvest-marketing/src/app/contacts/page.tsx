import type { Metadata } from "next";
import { COMPANY, LegalPage } from "@/components/legal-page";

export const metadata: Metadata = {
  title: "Контакты",
  description: "Контакты ООО РУСИНВЕСТ-ЛОГИСТИК.",
  alternates: { canonical: "/contacts" },
};

export default function ContactsPage() {
  return (
    <LegalPage title="Контакты" lead="Свяжитесь с РУСИНВЕСТ по вопросам перевозок, регистрации и работы платформы.">
      <section><h2>Телефон</h2><p><a href={`tel:${COMPANY.phone.replace(/\D/g, "")}`}>{COMPANY.phone}</a></p></section>
      <section><h2>Электронная почта</h2><p><a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a></p></section>
      <section><h2>Адрес</h2><p>{COMPANY.address}</p></section>
      <section><h2>Обращение через платформу</h2><p>Зарегистрированные пользователи могут создать обращение в разделе поддержки личного кабинета. Срочные операционные вопросы по активному рейсу передавайте диспетчеру через карточку рейса.</p></section>
    </LegalPage>
  );
}
