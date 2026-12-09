import { describe, it, expect, beforeEach } from "vitest";
import {
  knowledgeDraftKey,
  readKnowledgeDraft,
  writeKnowledgeDraft,
  removeKnowledgeDraft,
} from "./draftStorage";
import { newEditorDraft, type EditorDraft } from "./editorModel";
const scope = {
  userId: "11111111-1111-4111-8111-111111111111",
  workspaceId: "22222222-2222-4222-8222-222222222222",
};
const other = "33333333-3333-4333-8333-333333333333";
let values: Map<string, string>;
const store = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => {
    values.set(key, value);
  },
  removeItem: (key: string) => {
    values.delete(key);
  },
};
beforeEach(() => {
  values = new Map();
});
describe("scoped knowledge drafts", () => {
  it("round-trips unfinished multilingual content and examples without normalizing IME input", () => {
    const draft = {
      ...newEditorDraft("vocabulary"),
      title: "日本 中文 English",
      reading: "にほん",
      notes: "  giữ khoảng trắng\n",
      examples: [{ id: "row1", text: "学習中", translation: "" }],
    };
    const written = writeKnowledgeDraft(scope, draft, null, null, store);
    expect(written.error).toBeUndefined();
    expect(readKnowledgeDraft(scope, store).value?.draft).toEqual(draft);
    expect(JSON.parse(values.get(knowledgeDraftKey(scope))!).version).toBe(1);
  });
  it("isolates account, workspace, create and each edited item", () => {
    writeKnowledgeDraft(scope, newEditorDraft(), null, null, store);
    for (const isolated of [
      { ...scope, userId: other },
      { ...scope, workspaceId: other },
      { ...scope, itemId: other },
    ])
      expect(readKnowledgeDraft(isolated, store)).toEqual({ exists: false });
    expect(
      new Set([
        knowledgeDraftKey(scope),
        knowledgeDraftKey({ ...scope, itemId: other }),
        knowledgeDraftKey({ ...scope, workspaceId: other }),
        knowledgeDraftKey({ ...scope, userId: other }),
      ]).size,
    ).toBe(4);
  });
  it("refuses a valid envelope copied under a different account's key", () => {
    writeKnowledgeDraft(scope, newEditorDraft(), null, null, store);
    values.set(
      knowledgeDraftKey({ ...scope, userId: other }),
      values.get(knowledgeDraftKey(scope))!,
    );
    expect(readKnowledgeDraft({ ...scope, userId: other }, store).error).toBe(
      "invalid",
    );
  });
  it("records the server revision of an edit", () => {
    const base = "2026-12-09T01:02:03.123456+00:00";
    expect(
      writeKnowledgeDraft(
        { ...scope, itemId: other },
        newEditorDraft(),
        base,
        null,
        store,
      ).value?.baseUpdatedAt,
    ).toBe(base);
  });
  it("never serializes authentication fields", () => {
    const input = {
      ...newEditorDraft(),
      password: "private",
      access_token: "private",
    } as EditorDraft;
    expect(writeKnowledgeDraft(scope, input, null, null, store).error).toBe(
      "unavailable",
    );
    expect(values.size).toBe(0);
    const valid = writeKnowledgeDraft(
      scope,
      newEditorDraft(),
      null,
      null,
      store,
    ).value!;
    expect(Object.keys(valid).sort()).toEqual(
      [
        "baseUpdatedAt",
        "draft",
        "itemId",
        "revision",
        "savedAt",
        "userId",
        "version",
        "workspaceId",
      ].sort(),
    );
  });
  it.each(["{", JSON.stringify({ version: 99 }), "x".repeat(256001)])(
    "rejects malformed, unknown or oversized persisted data",
    (raw) => {
      values.set(knowledgeDraftKey(scope), raw);
      expect(readKnowledgeDraft(scope, store).error).toBe("invalid");
    },
  );
  it("surfaces blocked storage and quota errors without throwing or losing the form payload", () => {
    const broken = {
      getItem: () => {
        throw Error("blocked");
      },
      setItem: () => {
        throw Error("full");
      },
      removeItem: () => {
        throw Error("blocked");
      },
    };
    expect(readKnowledgeDraft(scope, broken).error).toBe("unavailable");
    expect(
      writeKnowledgeDraft(scope, newEditorDraft(), null, null, {
        ...store,
        setItem: broken.setItem,
      }).error,
    ).toBe("unavailable");
    expect(removeKnowledgeDraft(scope, undefined, broken).error).toBe(
      "unavailable",
    );
  });
  it("detects a newer draft revision instead of overwriting or clearing it", () => {
    const a = writeKnowledgeDraft(
      scope,
      newEditorDraft(),
      null,
      null,
      store,
    ).value!;
    const b = writeKnowledgeDraft(
      scope,
      { ...newEditorDraft(), title: "new tab" },
      null,
      a.revision,
      store,
    ).value!;
    expect(
      writeKnowledgeDraft(
        scope,
        { ...newEditorDraft(), title: "stale" },
        null,
        a.revision,
        store,
      ).error,
    ).toBe("changed");
    expect(removeKnowledgeDraft(scope, a.revision, store).error).toBe(
      "changed",
    );
    expect(readKnowledgeDraft(scope, store).value?.revision).toBe(b.revision);
  });
  it("manual discard removes only the intended draft and subsequent reads stay empty", () => {
    writeKnowledgeDraft(scope, newEditorDraft(), null, null, store);
    writeKnowledgeDraft(
      { ...scope, userId: other },
      newEditorDraft(),
      null,
      null,
      store,
    );
    expect(removeKnowledgeDraft(scope, undefined, store).error).toBeUndefined();
    expect(readKnowledgeDraft(scope, store).exists).toBe(false);
    expect(readKnowledgeDraft({ ...scope, userId: other }, store).exists).toBe(
      true,
    );
  });
});
