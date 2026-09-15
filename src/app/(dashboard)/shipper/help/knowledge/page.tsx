import { HelpTopicExplorer } from "@/components/features/help-topic-explorer";
import { SHIPPER_HELP_KNOWLEDGE } from "@/lib/carrier-help-content";

export default function ShipperHelpKnowledgePage() {
  return (
    <HelpTopicExplorer
      title="База знаний"
      subtitle="Наведите на вопрос — справа появится ответ"
      items={SHIPPER_HELP_KNOWLEDGE}
    />
  );
}
