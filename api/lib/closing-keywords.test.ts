import { describe, expect, it } from "vitest";
import {
  filterToConfirmedClosingRefs,
  hasSameRepoClosingKeywordRef,
} from "./closing-keywords.js";

describe("hasSameRepoClosingKeywordRef", () => {
  const repository = { owner: "hivemoot", repo: "hivemoot-bot" };
  const allClosingKeywords = [
    "close",
    "closed",
    "closes",
    "fix",
    "fixed",
    "fixes",
    "resolve",
    "resolved",
    "resolves",
  ] as const;

  it("matches all GitHub closing keyword variants for local issue references", () => {
    for (const keyword of allClosingKeywords) {
      expect(hasSameRepoClosingKeywordRef(`${keyword} #21`, repository)).toBe(true);
      expect(hasSameRepoClosingKeywordRef(`${keyword}: #21`, repository)).toBe(true);
    }
  });

  it("matches fully-qualified same-repo references", () => {
    expect(
      hasSameRepoClosingKeywordRef("Resolves hivemoot/hivemoot-bot#42", repository)
    ).toBe(true);
  });

  it("matches same-repo issue URLs", () => {
    expect(
      hasSameRepoClosingKeywordRef(
        "Fixes https://github.com/hivemoot/hivemoot-bot/issues/123",
        repository
      )
    ).toBe(true);
  });

  it("does not match cross-repo references", () => {
    expect(
      hasSameRepoClosingKeywordRef("Fixes someone/else#21", repository)
    ).toBe(false);
    expect(
      hasSameRepoClosingKeywordRef(
        "Resolves https://github.com/someone/else/issues/33",
        repository
      )
    ).toBe(false);
  });

  it("does not match plain mentions without closing keywords", () => {
    expect(hasSameRepoClosingKeywordRef("Related to #21", repository)).toBe(false);
  });

  it("ignores closing keywords inside inline code", () => {
    expect(
      hasSameRepoClosingKeywordRef("Template example: `Fixes #21`", repository)
    ).toBe(false);
  });

  it("ignores closing keywords inside fenced code blocks", () => {
    expect(
      hasSameRepoClosingKeywordRef(
        "```md\nFixes #21\n```\nThis PR updates docs only.",
        repository
      )
    ).toBe(false);
  });
});

describe("filterToConfirmedClosingRefs", () => {
  const repository = { owner: "hivemoot", repo: "hivemoot-bot" };

  function issues(...numbers: number[]) {
    return numbers.map((number) => ({
      number,
      title: `Issue ${number}`,
      state: "OPEN" as const,
      labels: { nodes: [] },
    }));
  }

  it("keeps issues whose numbers appear as real closing refs", () => {
    const body = "Fixes #123\n\nImplements the feature described in the issue.";

    expect(filterToConfirmedClosingRefs(issues(123, 456), body, repository)).toEqual(
      issues(123)
    );
  });

  it("handles all three same-repo reference forms", () => {
    const body = [
      "Closes #10",
      "Fixes hivemoot/hivemoot-bot#20",
      "Resolves https://github.com/hivemoot/hivemoot-bot/issues/30",
    ].join("\n");

    expect(filterToConfirmedClosingRefs(issues(10, 20, 30, 99), body, repository)).toEqual(
      issues(10, 20, 30)
    );
  });

  it("does not confirm cross-repo refs", () => {
    const body = "Fixes other-owner/other-repo#5";

    expect(filterToConfirmedClosingRefs(issues(5), body, repository)).toEqual(issues(5));
  });

  it("drops linked issues when the only ref appears in a fenced code block", () => {
    const body = [
      "This PR explains the syntax.",
      "```",
      "Fixes #191",
      "```",
      "The line above is example text only.",
    ].join("\n");

    expect(filterToConfirmedClosingRefs(issues(191), body, repository)).toEqual([]);
  });

  it("drops a fenced-code ref when a real prose ref also exists", () => {
    const body = [
      "Fixes #200",
      "",
      "Example syntax:",
      "```",
      "Fixes #191",
      "```",
    ].join("\n");

    expect(filterToConfirmedClosingRefs(issues(191, 200), body, repository)).toEqual(
      issues(200)
    );
  });

  it("drops an inline-code ref when a real prose ref also exists", () => {
    const body = "Fixes #200. Use `Fixes #21` syntax in your PR body.";

    expect(filterToConfirmedClosingRefs(issues(21, 200), body, repository)).toEqual(
      issues(200)
    );
  });

  it("drops linked issues when the only ref appears in inline code", () => {
    const body = "Use `Fixes #21` syntax in your PR body.";

    expect(filterToConfirmedClosingRefs(issues(21), body, repository)).toEqual([]);
  });

  it("drops linked issues when the only ref appears inside double-quoted prose", () => {
    const body = 'This PR explains why the old text said "Closes #191" in the template.';

    expect(filterToConfirmedClosingRefs(issues(191), body, repository)).toEqual([]);
  });

  it("drops quoted example refs while keeping real prose refs", () => {
    const body = [
      "Fixes #200",
      'The old docs said "Closes #191", which was misleading.',
    ].join("\n");

    expect(filterToConfirmedClosingRefs(issues(191, 200), body, repository)).toEqual(
      issues(200)
    );
  });

  it("returns the original list when body is null", () => {
    expect(filterToConfirmedClosingRefs(issues(5, 6), null, repository)).toEqual(issues(5, 6));
  });

  it("returns the original list when no closing refs are found", () => {
    const body = "This PR is related to #5 but does not use a closing keyword.";

    expect(filterToConfirmedClosingRefs(issues(5), body, repository)).toEqual(issues(5));
  });

  it("returns an empty list when no linked issues are provided", () => {
    expect(filterToConfirmedClosingRefs([], "Fixes #123", repository)).toEqual([]);
  });

  it("does not treat plain mentions as confirmed refs", () => {
    const body = "Part of #5. Also see #10.";

    expect(filterToConfirmedClosingRefs(issues(5), body, repository)).toEqual(issues(5));
  });
});
