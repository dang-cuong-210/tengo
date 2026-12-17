import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { tagService } from "../../services/tags";
import { collectionService } from "../../services/collections";
import { levelLabel } from "./levels";
import { metadataError } from "./MetadataManager";

const commonTopics = [
  ["Động vật", "Thú nuôi, động vật hoang dã, chim, côn trùng"],
  ["Thực vật", "Cây cối, hoa, rau củ và trái cây"],
  ["Xe cộ", "Phương tiện và giao thông"],
  ["Ẩm thực", "Đồ ăn, đồ uống và nấu nướng"],
  ["Gia đình", "Người thân và quan hệ"],
  ["Công việc", "Nghề nghiệp và môi trường làm việc"],
  ["Thiên nhiên", "Thời tiết, địa hình và môi trường"],
  ["Sức khỏe", "Cơ thể và chăm sóc sức khỏe"],
  ["Du lịch", "Đi lại và lưu trú"],
  ["Cảm xúc", "Tâm trạng và tính cách"],
  ["Nghệ thuật", "Âm nhạc, hội họa và sáng tạo"],
  ["Giáo dục", "Trường học và học tập"],
] as const;

export function suggestedLevels(languageCode: string) {
  const code = languageCode.toLowerCase();
  if (/^(ja|jp)(-|$)/.test(code)) return ["N5", "N4", "N3", "N2", "N1"];
  if (/^(zh|cn|cmn)(-|$)/.test(code))
    return ["HSK1", "HSK2", "HSK3", "HSK4", "HSK5", "HSK6", "HSK7", "HSK8", "HSK9"];
  return ["A1", "A2", "B1", "B2", "C1", "C2"];
}

export function ClassificationPresets({
  type,
  languageCode,
  workspaceId,
  userId,
  existing,
}: {
  type: "levels" | "topics";
  languageCode: string;
  workspaceId: string;
  userId: string;
  existing: string[];
}) {
  const cache = useQueryClient();
  const [message, setMessage] = useState("");
  const templates = type === "levels"
    ? suggestedLevels(languageCode).map((name) => ({ name, description: "" }))
    : commonTopics.map(([name, description]) => ({ name, description }));
  const normalized = (name: string) => name.normalize("NFKC").trim().toLocaleLowerCase();
  const existingNames = new Set(existing.map((name) => normalized(type === "levels" ? levelLabel(name) ?? name : name)));
  const missing = templates.filter(({ name }) => !existingNames.has(normalized(name)));
  const create = useMutation({
    mutationFn: async () => {
      // No write occurs until the user explicitly chooses to add the missing templates.
      let count = 0;
      for (const entry of missing) {
        try {
          if (type === "levels")
            await tagService.create(workspaceId, { name: entry.name, color: "#B83B36" });
          else
            await collectionService.create(workspaceId, {
              name: entry.name,
              description: entry.description,
              sort_order: 0,
            });
          count++;
        } catch (error) {
          // Duplicate constraint also handles concurrent creation from another device.
          if (!(error && typeof error === "object" && "code" in error && error.code === "23505"))
            throw error;
        }
      }
      return count;
    },
    onSuccess: (count) => {
      setMessage("Đã thêm " + count + " " + (type === "levels" ? "cấp độ" : "chủ đề") + ". Kiến thức hiện có không thay đổi.");
      void cache.invalidateQueries({ queryKey: ["library", userId, workspaceId] });
    },
  });
  return (
    <section className="card metadata-form" aria-label="Bộ phân loại mẫu">
      <h2>{type === "levels" ? "Cấp độ gợi ý" : "Chủ đề gợi ý"}</h2>
      <p>
        {type === "levels"
          ? "JLPT N5–N1, HSK 1–9 hoặc CEFR A1–C2 theo ngôn ngữ hiện tại. Các nhãn cấp độ là gợi ý, không tự chấm trình độ từ."
          : "12 chủ đề thông dụng. Có thể chỉnh sửa, bổ sung hoặc xóa sau khi tạo."}
      </p>
      <div className="metadata-options">
        {templates.map(({ name }) => <span className="level-chip" key={name}>{name}</span>)}
      </div>
      <button
        type="button"
        className="primary"
        disabled={!missing.length || create.isPending}
        onClick={() => { setMessage(""); create.mutate(); }}
      >
        {create.isPending ? "Đang thêm…" : missing.length ? "Thêm " + missing.length + " mục còn thiếu" : "Đã có đủ bộ mẫu"}
      </button>
      {message && <p role="status">{message}</p>}
      {create.isError && <p role="alert" className="error">Không thể thêm đủ bộ mẫu: {metadataError(create.error)}. Có thể thử lại; mục đã tạo sẽ không bị nhân đôi.</p>}
    </section>
  );
}
