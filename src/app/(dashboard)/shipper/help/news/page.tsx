import { HelpTopicExplorer } from "@/components/features/help-topic-explorer";
import { CARRIER_HELP_NEWS } from "@/lib/carrier-help-content";

export default function ShipperHelpNewsPage() {
  return (
    <HelpTopicExplorer
      title="Новости"
      subtitle="Наведите на пункт слева — справа откроется текст обновления"
      items={CARRIER_HELP_NEWS}
    />
  );
}
