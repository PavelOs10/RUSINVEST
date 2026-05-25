import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { Card } from "@/components/ui";
import { DocumentListItem } from "@/components/features/document-upload";
import { DOCUMENT_TYPE_LABELS } from "@/lib/constants";

export default async function DispatcherDocumentsPage() {
  await requireSession(["dispatcher", "admin"]);

  const documents = await prisma.document.findMany({
    include: { uploadedBy: { select: { fullName: true } } },
    orderBy: { uploadedAt: "desc" },
    take: 100,
  });

  const pending = documents.filter((d) => d.verificationStatus === "uploaded" || d.verificationStatus === "under_review");

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Документы</h1>
      <p className="text-muted-foreground">На проверке: {pending.length}</p>
      <Card title="Все документы">
        <div className="space-y-2">
          {documents.map((d) => (
            <DocumentListItem key={d.id} doc={d} canReview />
          ))}
        </div>
      </Card>
    </div>
  );
}
