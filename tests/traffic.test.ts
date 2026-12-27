import { describe, expect, it } from "vitest";
import { biggestDrop, byValue, cameBack, daysVisited, flow, share, sourceFromPath, sourcePath, taggedLink } from "../src/dashboard/traffic/lib";

describe("traffic screens", () => {
  it("makes tagged links, and none from something that isn't a web address", () => {
    const link = new URL(taggedLink("https://shop.example/a?x=1", { source: "news letter", medium: "", campaign: "jan" })!);
    expect(Object.fromEntries(link.searchParams)).toEqual({ x: "1", utm_source: "news letter", utm_campaign: "jan" });
    expect(taggedLink("javascript:alert(1)", { source: "x", medium: "", campaign: "" })).toBeNull();
    expect(taggedLink("https://shop.example", { source: " ", medium: "", campaign: "" })).toBeNull();
  });

  it("opens a source by its name, also without one", () => {
    expect(sourcePath("")).toBe("/sources/direct");
    expect(sourceFromPath("direct")).toBe("");
    expect(sourceFromPath(decodeURIComponent(sourcePath("a/b?c").slice("/sources/".length)))).toBe("a/b?c");
  });

  it("draws journeys without losing a visit", () => {
    const f = flow([{ visits: 6, pages: ["/", "/pricing"] }, { visits: 4, pages: ["/"] }, { visits: 2, pages: ["/blog", "/", "/pricing", "/buy"] }]);
    expect(f.total).toBe(12);
    expect(f.nodes.filter((n) => n.step === 0).reduce((n, x) => n + x.visits, 0)).toBe(12);
    // Whoever is on a step came over a link from the one before.
    for (const n of f.nodes.filter((x) => x.step > 0)) expect(f.links.filter((l) => l.to === n.id).reduce((s, l) => s + l.visits, 0)).toBe(n.visits);
    expect(f.nodes.find((n) => n.step === 1 && n.page === null)?.visits).toBe(4);
  });

  it("only counts weeks that are over for who came back", () => {
    expect(cameBack([{ from: 0, people: 10, weeks: [10, 2, 1] }, { from: 1, people: 100, weeks: [100, 0] }, { from: 2, people: 5, weeks: [5] }])).toMatchObject({ people: 10, rate: 0.2 });
    expect(cameBack([{ from: 0, people: 5, weeks: [5] }])).toBeNull();
  });

  it("finds the step most people leave at, and joins two reports", () => {
    const step = (visitors: number, dropoff: number) => ({ visitors, dropoff }) as never;
    expect(biggestDrop([step(100, 0), step(40, 60), step(30, 10)])).toBe(1);
    expect(byValue([{ value: "a" }], [{ value: "b" }, { value: "a" }]).map((r) => [r.value, !!r.a, !!r.b])).toEqual([["a", true, true], ["b", false, true]]);
  });

  it("puts visits on the website's own days", () => {
    const now = Date.UTC(2026, 0, 10, 12);
    const days = daysVisited([Date.UTC(2026, 0, 10, 1)], "America/New_York", 7, now);
    expect(days).toHaveLength(7);
    expect(days.filter((d) => d.visits).map((d) => d.date)).toEqual(["2026-01-09"]);
  });

  it("never rounds a small part to nothing", () => {
    expect(share(0, 10)).toBe("0%");
    expect(share(1, 1000)).toMatch(/less than/);
  });
});
