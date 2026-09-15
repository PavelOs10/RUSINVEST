import { HelpLegalFooter, HelpTopicExplorer } from "@/components/features/help-topic-explorer";
import { HELP_LEGAL } from "@/lib/carrier-help-content";

export default function ShipperHelpLegalPage() {
  return (
    <HelpTopicExplorer
      title="Правовые документы"
      subtitle="Наведите на документ, чтобы прочитать краткое содержание"
      items={HELP_LEGAL}
      footer={(topic) => (topic.id === "privacy" ? <HelpLegalFooter /> : null)}
    />
  );
}
