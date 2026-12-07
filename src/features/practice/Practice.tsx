import { BookOpen } from "lucide-react";
import { FeaturePlaceholder } from "../../components/feedback/FeaturePlaceholder";
export default function Practice() {
  return (
    <FeaturePlaceholder
      title="Practice"
      description="Từng lần ôn tập, thêm một chút vững vàng."
      Icon={BookOpen}
    />
  );
}
