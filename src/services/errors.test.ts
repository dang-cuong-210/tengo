import { describe, it, expect } from "vitest";
import { errorMessage } from "./errors";
describe("actionable authentication errors", () => {
  it.each([
    ["invalid_credentials", "Email hoặc mật khẩu không đúng."],
    ["email_not_confirmed", "xác minh email"],
    ["over_email_send_rate_limit", "liên kết mới nhất"],
    ["over_request_rate_limit", "thử lại sau"],
    ["otp_expired", "đã được dùng hoặc hết hạn"],
    ["bad_code_verifier", "cùng trình duyệt"],
    ["same_password", "phải khác"],
    ["weak_password", "ít nhất 12 ký tự"],
  ])("explains %s in Vietnamese", (code, hint) =>
    expect(errorMessage({ code })).toContain(hint),
  );
  it("does not expose untrusted server messages or credentials", () => {
    expect(
      errorMessage({ code: "unknown", message: "secret-token-from-server" }),
    ).not.toContain("secret-token-from-server");
  });
});
