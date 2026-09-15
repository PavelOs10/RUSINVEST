import { HelpTopicExplorer } from "@/components/features/help-topic-explorer";
import { CARRIER_HELP_KNOWLEDGE } from "@/lib/carrier-help-content";

export default function CarrierHelpKnowledgePage() {
  return (
    <HelpTopicExplorer
      title="База знаний"
      subtitle="Наведите на вопрос — справа появится ответ"
      items={CARRIER_HELP_KNOWLEDGE}
    />
  );
}
