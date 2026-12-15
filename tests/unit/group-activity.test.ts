import { describe, expect, it } from "vitest";
import { activityForPath } from "@/lib/group-activity";

describe("activityForPath", () => {
  it.each([
    ["/", "LOBBY"],
    ["/learn", "LOBBY"],
    ["/learn/lesson", "LESSON"],
    ["/learn/lesson/hsk1-u1-l1", "LESSON"],
    ["/review", "REVIEW"],
    ["/review/session", "REVIEW"],
    ["/exam", "EXAM"],
    ["/exam/hsk3", "EXAM"],
    ["/dictionary", "DICTIONARY"],
    ["/dictionary/abc", "DICTIONARY"],
    ["/materials", "DOCUMENT"],
    ["/materials/example", "DOCUMENT"],
  ] as const)("%s maps to %s", (pathname, activity) => {
    expect(activityForPath(pathname)).toBe(activity);
  });
});
