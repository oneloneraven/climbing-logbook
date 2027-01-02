import { $, $$, browser, expect } from "@wdio/globals";
import { athlete, expectSharedChrome } from "./wdio-performance.js";

const contains = text => expect.stringContaining(text);

describe("performance strengths page", () => {
  it("shows the not-enough-data message and Sources section with no wall angles", async () => {
    const owner = await athlete();
    await browser.url(owner.url("/performance/strengths"));

    await expectSharedChrome(owner);
    await expect($("#view-explainer")).toHaveTextContent(contains("Hardest move/sequence"));
    await expect($("#report-insights")).toHaveTextContent(contains("Not enough data yet"));
    await expect($$("#strengths-angles")).toBeElementsArrayOfSize(0);
    await expect($("body")).toHaveTextContent(contains("MacLeod"));
  });

  it("shows the findings, the grade by wall angle and what makes climbs hard (#1523)", async () => {
    const owner = await athlete();
    await owner.seed({
      entries: [
        ...["7A", "7A", "7A"].map(grade => ({
          grade,
          wallAngle: "overhang",
          hardestBeta: "heel hook, deadpoint to the crimp",
        })),
        ...["6A", "6A", "6A"].map(grade => ({ grade, wallAngle: "slab" })),
      ],
    });
    await browser.url(owner.url("/performance/strengths"));

    await expect($("#report-insights")).toHaveTextContent(contains("Slab is your weak angle"));
    await expect($("#report-insights")).toHaveTextContent(contains("Deadpoint: only at your limit"));
    await expect($("#strengths-angles")).toBeDisplayed();
    await expect($("#strengths-root").$('role/img[name="Your level on each wall angle"]')).toHaveTextContent(
      contains("Slab 6A"),
    );
    await expect($("#strengths-root").$('role/img[name="What makes climbs hard for you"]')).toHaveTextContent(
      contains("Deadpoint"),
    );
    await expect($("#strengths-root").$('role/table[name="Where your cruxes are"]')).toHaveTextContent(
      contains("Crimp"),
    );
  });

  it("keeps the wall angle labels inside the page's margins on a narrow phone (#1828)", async () => {
    const owner = await athlete();
    await owner.seed({
      entries: ["overhang", "dihedral", "chimney"].flatMap(wallAngle =>
        ["7A+", "7A+", "7A+"].map(grade => ({ grade, wallAngle })),
      ),
    });
    await browser.setViewport({ width: 312, height: 680 });
    await browser.url(owner.url("/performance/strengths"));

    const chart = $("#strengths-root").$('role/img[name="Your level on each wall angle"]');
    await expect(chart).toBeDisplayed();
    const outside = await browser.execute(() => {
      const { left, right } = document.querySelector("#strengths-root").getBoundingClientRect();
      return [...document.querySelectorAll('[aria-labelledby="strengths-angles"] svg text')]
        .filter(text => {
          const box = text.getBoundingClientRect();
          return box.left < left || box.right > right;
        })
        .map(text => text.textContent);
    });
    expect(outside).toEqual([]);
  });
});
