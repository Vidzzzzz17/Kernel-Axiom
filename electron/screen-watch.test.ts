import { expect, it } from "vitest";
import { parsePointer, ScreenWatch, WATCH_INTERVAL, WATCH_LIMIT, WATCH_MS } from "./screen-watch";

it("binds watch to the approved window and question, rates samples, and ends on expiry", () => {
  let time = 0;
  const w = new ScreenWatch(() => time);
  expect(w.start("window:10:0", " where is save? ")).toEqual({ duration: WATCH_MS, interval: WATCH_INTERVAL });
  expect(() => w.start("window:20:0", "different")).toThrow();
  expect(() => w.take("window:20:0", "where is save?")).toThrow();
  expect(() => w.take("window:10:0", "new task")).toThrow();
  w.take("window:10:0", "where is save?");
  expect(() => w.take("window:10:0", "where is save?")).toThrow();
  time += WATCH_INTERVAL;
  w.take("window:10:0", "where is save?");
  time = WATCH_MS;
  expect(() => w.take("window:10:0", "where is save?")).toThrow();
});

it("bounds total frame count and revokes a stopped watch immediately", () => {
  let time = 0;
  const w = new ScreenWatch(() => time);
  w.start("one", "where?");
  for (let i = 0; i < WATCH_LIMIT; i++, time += WATCH_INTERVAL) w.take("one", "where?");
  expect(() => w.take("one", "where?")).toThrow();
  w.stop();
  expect(() => w.take("one", "where?")).toThrow();
  w.start("one", "where?");
  w.take("one", "where?");
});

it("accepts only a bounded text answer and an in-frame approximate pointer", () => {
  expect(parsePointer('{"text":"This one","point":[250,750]}')).toEqual({ text: "This one", point: [0.25, 0.75] });
  expect(parsePointer('{"text":"Not clear","point":[2000,750]}').point).toBeNull();
  expect(parsePointer('{"text":"Not clear","point":[12,"750"]}').point).toBeNull();
  expect(() => parsePointer('{"text":7}')).toThrow();
});

it("checks a changed frame, skips identical samples, and resets after Stop", () => {
  let time = 0;
  const watch = new ScreenWatch(() => time);
  watch.start("one", "Find it");
  expect(watch.take("one", "Find it", "sample-a")).toBe(true);
  expect(() => watch.take("one", "Find it", "sample-a")).toThrow();
  time += WATCH_INTERVAL;
  expect(watch.take("one", "Find it", "sample-a")).toBe(false);
  time += WATCH_INTERVAL;
  expect(watch.take("one", "Find it", "sample-b")).toBe(true);
  watch.stop();
  watch.start("one", "Find it");
  expect(watch.take("one", "Find it", "sample-b")).toBe(true);
});

it("unchanged samples still count toward the capture limit", () => {
  let time = 0;
  const watch = new ScreenWatch(() => time);
  watch.start("one", "Find it");
  for (let i = 0; i < WATCH_LIMIT; i++, time += WATCH_INTERVAL) {
    expect(watch.take("one", "Find it", "sample-a")).toBe(i === 0);
  }
  expect(() => watch.take("one", "Find it", "sample-b")).toThrow();
});
