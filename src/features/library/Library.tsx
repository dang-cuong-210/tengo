import { Library as Icon } from "lucide-react";
import { FeaturePlaceholder } from "../../components/feedback/FeaturePlaceholder";
export default function Library() {
  return (
    <FeaturePlaceholder
      title="Library"
      description="Nơi gìn giữ những điều bạn học được."
      Icon={Icon}
    />
  );
}
