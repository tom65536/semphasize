import { describe, expect, it } from "vitest";
import { createProfile, moveProfile, parseProfile, sortByPriority } from "./profiles";
import {
  defaultData,
  loadData,
  migrate,
  saveProfiles,
  seedIfEmpty,
  STORAGE_KEY,
  type StorageArea,
  saveKeywords,
} from "./storage";

function memoryArea(initial: Record<string, unknown> = {}): StorageArea {
  const data = { ...initial };
  return {
    get: async (key) => ({ [key]: data[key] }),
    set: async (items) => void Object.assign(data, items),
  };
}

const a = createProfile("a", { priority: 1, terms: ["x"] });
const b = createProfile("b", { priority: 0 });

describe("profiles", () => {
  it("validates profiles and normalizes terms", () => {
    expect(parseProfile({ ...a, terms: ["  New   York ", "", "New York"] })?.terms).toEqual([
      "New York",
    ]);
    for (const broken of [
      null,
      { ...a, color: "red" },
      { ...a, id: 'a"]' },
      { ...a, mode: "fuzzy" },
      { ...a, threshold: 2 },
      { ...a, terms: [1] },
    ]) {
      expect(parseProfile(broken)).toBeNull();
    }
  });

  it("orders by priority and moves profiles", () => {
    expect(sortByPriority([a, b]).map((p) => p.id)).toEqual(["b", "a"]);
    expect(moveProfile([a, b], "a", -1).map((p) => p.id)).toEqual(["a", "b"]);
    expect(moveProfile([a, b], "b", -1).map((p) => p.id)).toEqual(["b", "a"]);
  });
});

describe("storage", () => {
  it("round-trips profiles", async () => {
    const area = memoryArea();
    await saveProfiles(area, [a, b]);
    expect((await loadData(area)).profiles.map((p) => p.id)).toEqual(["b", "a"]);
  });

  it("migrates unversioned data", () => {
    expect(migrate([a]).profiles).toHaveLength(1);
    expect(migrate([a]).schemaVersion).toBe(4);
    expect(
      migrate({ schemaVersion: 2, profiles: [{ ...a, terms: ["C++"] }] }).profiles[0]?.terms,
    ).toEqual(["/C\\+\\+/"]);
    const old: Partial<typeof a> = { ...a };
    delete old.alert;
    expect(migrate({ schemaVersion: 1, profiles: [old] }).profiles[0]?.alert).toBe("off");
  });

  it("falls back to defaults on damaged data", async () => {
    for (const raw of ["junk", 5, {}, { schemaVersion: 99, profiles: [] }, [{ id: 1 }]]) {
      expect(migrate(raw)).toEqual(defaultData());
    }
    const failing: StorageArea = {
      get: () => Promise.reject(new Error("broken")),
      set: () => Promise.resolve(),
    };
    expect(await loadData(failing)).toEqual(defaultData());
  });

  it("keeps valid profiles next to broken ones, and an empty list", () => {
    expect(migrate({ schemaVersion: 1, profiles: [a, {}] }).profiles).toHaveLength(1);
    expect(migrate({ schemaVersion: 1, profiles: [] }).profiles).toEqual([]);
  });

  it("seeds only an empty store", async () => {
    const area = memoryArea();
    await seedIfEmpty(area);
    expect((await area.get(STORAGE_KEY))[STORAGE_KEY]).toEqual(defaultData());
    await saveProfiles(area, []);
    await seedIfEmpty(area);
    expect((await loadData(area)).profiles).toEqual([]);
  });
});

describe("keyword settings", () => {
  it("are off after an upgrade and survive saving profiles", async () => {
    expect(migrate({ schemaVersion: 3, profiles: [] }).keywords.enabled).toBe(false);
    let stored: Record<string, unknown> = {};
    const area = {
      get: async () => stored,
      set: async (items: Record<string, unknown>) => void (stored = { ...stored, ...items }),
    };
    await saveKeywords(area, { enabled: true, bold: false, caps: true });
    await saveProfiles(area, []);
    expect((await loadData(area)).keywords).toEqual({ enabled: true, bold: false, caps: true });
  });
});
