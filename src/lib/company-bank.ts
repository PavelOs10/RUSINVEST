import prisma from "@/lib/prisma";

export type CompanyBankRequisites = {
  bankName: string;
  bik: string;
  correspondentAccount: string;
  account: string;
};

/** Сначала реквизиты профиля компании, затем номинальный расчётный счёт. */
export async function loadCompanyBankRequisites(companyId: string): Promise<CompanyBankRequisites | null> {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: {
      bankName: true,
      bankBik: true,
      settlementAccount: true,
      correspondentAccount: true,
    },
  });

  if (company?.bankName && company.bankBik && company.settlementAccount) {
    return {
      bankName: company.bankName,
      bik: company.bankBik,
      correspondentAccount: company.correspondentAccount || "",
      account: company.settlementAccount,
    };
  }

  const account = await prisma.bankAccount.findFirst({
    where: { companyId },
    include: {
      settlementAccounts: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }], take: 1 },
    },
  });
  const settlement = account?.settlementAccounts[0];
  if (!settlement) {
    if (company?.bankName || company?.bankBik || company?.settlementAccount) {
      return {
        bankName: company.bankName || "",
        bik: company.bankBik || "",
        correspondentAccount: company.correspondentAccount || "",
        account: company.settlementAccount || "",
      };
    }
    return null;
  }
  return {
    bankName: settlement.bankName || company?.bankName || "",
    bik: settlement.bik || company?.bankBik || "",
    correspondentAccount: settlement.correspondentAccount || company?.correspondentAccount || "",
    account: settlement.accountNumber || company?.settlementAccount || "",
  };
}
