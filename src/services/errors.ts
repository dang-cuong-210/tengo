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
  if (code === "invalid_credentials")
    return "Email hoặc mật khẩu không đúng. Nếu chưa đặt mật khẩu riêng hoặc đã quên, chọn “Quên mật khẩu?” để đặt lại.";
  if (code === "email_not_confirmed")
    return "Vui lòng xác minh email trước khi đăng nhập.";
  if (code === "over_email_send_rate_limit")
    return "Đã đạt giới hạn gửi email. Hãy dùng liên kết mới nhất đã nhận hoặc thử lại sau; gửi liên tục sẽ không tạo thêm email.";
  if (code === "over_request_rate_limit")
    return "Bạn thao tác quá nhanh. Vui lòng thử lại sau.";
  if (code === "otp_expired" || code === "flow_state_expired")
    return "Liên kết xác thực đã được dùng hoặc hết hạn. Hãy dùng email mới nhất và mở liên kết trong cùng trình duyệt đã gửi yêu cầu.";
  if (code === "bad_code_verifier" || code === "flow_state_not_found")
    return "Không tìm thấy phiên xác thực. Hãy mở liên kết trong cùng trình duyệt và đúng địa chỉ Tengo đã gửi yêu cầu, hoặc yêu cầu liên kết mới.";
  if (code === "auth_callback_failed")
    return "Không thể xác thực liên kết này. Hãy dùng email mới nhất và mở liên kết trong trình duyệt đã gửi yêu cầu.";
  if (code === "same_password")
    return "Mật khẩu mới phải khác mật khẩu đang dùng.";
  if (code === "weak_password")
    return "Mật khẩu chưa đủ mạnh. Hãy dùng ít nhất 12 ký tự và tránh mật khẩu dễ đoán.";
  if (
    code === "session_not_found" ||
    code === "refresh_token_not_found" ||
    code === "PGRST301"
  )
    return "Phiên đã hết hạn. Vui lòng đăng nhập lại.";
  return "Không thể hoàn tất. Kiểm tra kết nối và thử lại. Nếu vẫn lỗi, kiểm tra cấu hình dịch vụ.";
}
