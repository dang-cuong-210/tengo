import { ZodError } from "zod";
export function errorMessage(error: unknown): string {
  if (error instanceof ZodError)
    return error.issues.map((i) => i.message).join(" ");
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String(error.code)
      : "";
  if (code === "23505")
    return "Ngôn ngữ này đã tồn tại. Bạn có thể khôi phục trong danh sách lưu trữ.";
  if (code === "invalid_credentials") return "Email hoặc mật khẩu không đúng.";
  if (code === "email_not_confirmed")
    return "Vui lòng xác minh email trước khi đăng nhập.";
  if (
    code === "over_email_send_rate_limit" ||
    code === "over_request_rate_limit"
  )
    return "Bạn thao tác quá nhanh. Vui lòng thử lại sau.";
  if (
    code === "session_not_found" ||
    code === "refresh_token_not_found" ||
    code === "PGRST301"
  )
    return "Phiên đã hết hạn. Vui lòng đăng nhập lại.";
  return "Không thể hoàn tất. Kiểm tra kết nối và thử lại. Nếu vẫn lỗi, kiểm tra cấu hình dịch vụ.";
}
