import { describe, expect, it } from "vitest";
import { toCsv } from "../src/dashboard/lib/csv";
import { aiOnly, type DashQuery, shiftRange } from "../src/dashboard/lib/query";
import { peoplePoints } from "../src/dashboard/pages/Live";
import { headline } from "../src/dashboard/pages/Overview";

const q = (filters: DashQuery["filters"] = []) => ({ period: "30d", filters }) as DashQuery;
const us = { dim: "country", op: "is", values: ["US"] } as DashQuery["filters"][number];
const channel = (...values: string[]) => ({ dim: "channel", op: "is", values }) as DashQuery["filters"][number];

describe("the Overview's headline", () => {
  it("says what AI brought", () => {
    expect(headline(q(), 1200, 300)).toBe("AI brought 300 of your 1,200 visits");
    expect(headline(q([us]), 1200, 300)).toBe("AI brought 300 of the 1,200 visits from United States");
    expect(headline(q([channel("AI")]), 300, 300)).toBe("AI brought 300 visits");
  });
  it("doesn't mention AI when it brought nothing, or isn't known yet", () => {
    expect(headline(q(), 1, 0)).toBe("You had 1 visit");
    expect(headline(q(), 12, null)).toBe("You had 12 visits");
    expect(headline(q(), 0, 0)).toBe("No visits in these dates yet");
  });
});

describe("dates and filters", () => {
  it("moves by the same number of days, and not into the future", () => {
    expect(shiftRange({ fromDate: "2026-03-01", toDate: "2026-03-07" }, -1, "2026-03-31")).toEqual({ from: "2026-02-22", to: "2026-02-28" });
    expect(shiftRange({ fromDate: "2026-03-01", toDate: "2026-03-07" }, 1, "2026-03-07")).toBeNull();
  });
  it("has no AI numbers when the filters leave AI out", () => {
    expect(aiOnly(q())!.filters).toEqual([channel("AI")]);
    expect(aiOnly(q([channel("Direct")]))).toBeNull();
  });
});

it("stops a spreadsheet from running a value as a formula", () => {
  expect(toCsv([["Page"], ['=HYPERLINK("x")']])).not.toMatch(/(^|\n)"?=/);
});

describe("people on the globe", () => {
  it("puts people in the same country next to each other, and leaves out those with no place", () => {
    const at = peoplePoints([
      { id: "a", name: "Ann Lee", row: { country: "FR", channel: "AI" } },
      { id: "b", name: "Bo Ek", row: { country: "FR", channel: "Direct" } },
      { id: "c", name: "Cy", row: { country: null } },
    ]);
    expect(at.map((p) => p.id)).toEqual(["a", "b"]);
    expect(at.map((p) => p.green)).toEqual([true, false]);
    expect([at[0].la, at[0].lo]).not.toEqual([at[1].la, at[1].lo]);
  });
});
