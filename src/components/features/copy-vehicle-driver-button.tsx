"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { ClipboardCopy, Check } from "lucide-react";
import {
  formatDriverClipboardText,
  licenseFromDocuments,
  splitDriverFullName,
  type DriverPhoneInput,
} from "@/lib/driver-options";

type IdentityDocumentLike = {
  documentType?: string | null;
  series?: string | null;
  number?: string | null;
  divisionCode?: string | null;
  issueDate?: string | Date | null;
  expiryDate?: string | Date | null;
  issuedBy?: string | null;
  registrationAddress?: string | null;
  isPrimary?: boolean | null;
};

export type CopyVehicleDriverButtonDriver = {
  fullName: string;
  phone?: string | null;
  birthDate?: string | Date | null;
  inn?: string | null;
  snils?: string | null;
  citizenship?: string | null;
  drivingExperienceYears?: number | null;
  licenseCategories?: string[];
  phones?: Array<{ phone: string; label?: string | null }>;
  identityDocuments?: IdentityDocumentLike[];
};

export type CopyVehicleDriverButtonVehicle = {
  truckNumber?: string | null;
  displayName?: string | null;
  makeModel?: string | null;
  assignedTrailer?: { truckNumber?: string | null; trailerNumber?: string | null; displayName?: string | null } | null;
};

/**
 * Кнопка «Скопировать данные ТС и водителя» для карточки заявки заказчика — нужна,
 * чтобы быстро вставить данные в ТТН. Использует те же форматтеры, что и карточка
 * водителя перевозчика (formatDriverClipboardText), поэтому пустые поля пропускаются.
 */
export function CopyVehicleDriverButton({
  driver,
  vehicle,
  hidePhones = false,
}: {
  driver: CopyVehicleDriverButtonDriver;
  vehicle?: CopyVehicleDriverButtonVehicle | null;
  hidePhones?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  function copy() {
    const { lastName, firstName, middleName } = splitDriverFullName(driver.fullName || "");
    const phones: DriverPhoneInput[] = hidePhones
      ? []
      : driver.phones?.length
        ? driver.phones.map((p) => ({ phone: p.phone, label: p.label || undefined }))
        : driver.phone
          ? [{ phone: driver.phone }]
          : [];
    const identityDocuments = (driver.identityDocuments || []).map((d) => ({
      documentType: d.documentType || "other",
      series: d.series || undefined,
      number: d.number || "",
      divisionCode: d.divisionCode || undefined,
      issueDate: d.issueDate ? String(d.issueDate) : undefined,
      expiryDate: d.expiryDate ? String(d.expiryDate) : undefined,
      issuedBy: d.issuedBy || undefined,
      registrationAddress: d.registrationAddress || undefined,
      isPrimary: d.isPrimary ?? undefined,
    }));

    const text = formatDriverClipboardText({
      lastName,
      firstName,
      middleName,
      birthDate: driver.birthDate ? String(driver.birthDate) : null,
      inn: driver.inn,
      snils: driver.snils,
      citizenship: driver.citizenship,
      phones,
      identityDocuments,
      license: licenseFromDocuments(identityDocuments),
      licenseCategories: driver.licenseCategories,
      experienceYears: driver.drivingExperienceYears,
      truck: vehicle
        ? { makeModel: vehicle.makeModel, displayName: vehicle.displayName, truckNumber: vehicle.truckNumber || undefined }
        : null,
      trailer: vehicle?.assignedTrailer
        ? {
            truckNumber: vehicle.assignedTrailer.truckNumber || undefined,
            trailerNumber: vehicle.assignedTrailer.trailerNumber,
          }
        : null,
    });

    void navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={copy}>
      {copied ? <Check size={14} /> : <ClipboardCopy size={14} />}
      {copied ? "Скопировано" : "Скопировать данные ТС и водителя"}
    </Button>
  );
}
