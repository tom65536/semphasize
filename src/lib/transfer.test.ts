import { describe, expect, it } from "vitest";
import { createProfile } from "./profiles";
import { EXPORT_FORMAT, exportProfiles, importProfiles } from "./transfer";

const profiles = [
  createProfile("a", { terms: ["x"], alert: "hit" }),
  createProfile("b", { priority: 1, stemming: true }),
];

describe("import and export", () => {
  it("round-trips profiles", () => {
    expect(importProfiles(exportProfiles(profiles))).toEqual(profiles);
  });

  it("rejects invalid files as a whole", () => {
    const file = (extra: object) =>
      JSON.stringify({ format: EXPORT_FORMAT, schemaVersion: 3, profiles, ...extra });
    for (const broken of [
      "no json",
      "[]",
      file({ format: "other" }),
      file({ schemaVersion: 6 }),
      file({ profiles: [profiles[0], {}] }),
      file({ profiles: [profiles[0], profiles[0]] }),
    ]) {
      expect(importProfiles(broken)).toBeNull();
    }
  });
});
