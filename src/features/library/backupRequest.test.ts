import { beforeEach, describe, expect, it, vi } from "vitest";
import { readBackupRequest, recordBackupRequest } from "./backupRequest";

const scope = {userId: "account-a", workspaceId: "japanese"};
const at = "2026-12-29T02:00:00.000Z";

describe("local backup request status", () => {
  beforeEach(() => localStorage.clear());
  it("separates backup type, account and language", () => {
    recordBackupRequest(scope, "knowledge", at);
    expect(readBackupRequest(scope, "knowledge")).toBe(at);
    expect(readBackupRequest(scope, "history")).toBeUndefined();
    expect(readBackupRequest({...scope, userId: "account-b"}, "knowledge")).toBeUndefined();
    expect(readBackupRequest({...scope, workspaceId: "chinese"}, "knowledge")).toBeUndefined();
    recordBackupRequest(scope, "history", at);
    expect(readBackupRequest(scope, "history")).toBe(at);
  });
  it("ignores invalid metadata and tolerates blocked storage", () => {
    localStorage.setItem("tengo.backup-request.v1:account-a:japanese:knowledge", "invalid");
    expect(readBackupRequest(scope, "knowledge")).toBeUndefined();
    recordBackupRequest(scope, "history", "not-a-date");
    expect(readBackupRequest(scope, "history")).toBeUndefined();
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    try {
      expect(readBackupRequest(scope, "knowledge")).toBeUndefined();
      expect(() => recordBackupRequest(scope, "knowledge", at)).not.toThrow();
    } finally { get.mockRestore(); set.mockRestore(); }
  });
});
