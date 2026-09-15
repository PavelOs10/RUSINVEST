import { Card } from "@/components/ui";
import { Construction } from "lucide-react";

export function ComingSoonPage({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <Card className="max-w-lg text-center">
        <div className="flex flex-col items-center px-2 py-8">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/10 text-brand">
            <Construction size={26} />
          </span>
          <h1 className="mt-6 text-xl font-bold tracking-tight text-foreground">{title}</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {description || "Раздел в разработке. Скоро здесь появится полноценный функционал."}
          </p>
        </div>
      </Card>
    </div>
  );
}
