import { Card } from "@/components/ui";

export function CarrierSectionPage({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{title}</h1>
        {description && <p className="text-muted-foreground mt-1">{description}</p>}
      </div>
      <Card>
        <p className="text-muted-foreground text-sm">
          Раздел в разработке. Здесь будет функционал «{title}» для управления автопарком перевозчика.
        </p>
      </Card>
    </div>
  );
}
