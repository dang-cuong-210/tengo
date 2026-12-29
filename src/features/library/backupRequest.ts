// This is a local record of an initiated download, not proof that a file was saved.
type Scope = { userId: string; workspaceId: string };
export type BackupKind = "knowledge" | "history";

function key(scope: Scope, kind: BackupKind) {
  return "tengo.backup-request.v1:" + scope.userId + ":" + scope.workspaceId + ":" + kind;
}

function validDate(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

export function readBackupRequest(scope: Scope, kind: BackupKind): string | undefined {
  try {
    const value = localStorage.getItem(key(scope, kind));
    return value && value.length <= 30 && validDate(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function recordBackupRequest(scope: Scope, kind: BackupKind, at = new Date().toISOString()) {
  try {
    if (validDate(at)) localStorage.setItem(key(scope, kind), at);
  } catch {
    // Downloads must still work if browser storage is unavailable.
  }
}
