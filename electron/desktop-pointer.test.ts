import { expect, it } from "vitest";
import { canShowPin, pinPoint } from "./desktop-pointer";
const outer = { left: -1280, top: 80, right: -480, bottom: 680 };
const visible = { left: -1273, top: 80, right: -487, bottom: 673 };
const fixture = { outer, visible, pid: 1234, hit: true };

it("maps to the matching physical frame, including a monitor left of the primary", () => {
  expect(pinPoint(fixture, { width: 800, height: 600 }, [0.25, 0.5])?.point).toEqual({ x: -1080, y: 380 });
  expect(pinPoint(fixture, { width: 786, height: 593 }, [0.5, 0.5])?.rect).toEqual(visible);
});

it("fails closed for resized, covered, replaced, ambiguous, or gutter targets", () => {
  const anchor = pinPoint(fixture, { width: 800, height: 600 }, [0.5, 0.5])!;
  expect(canShowPin(anchor, fixture)).toBe(true);
  expect(canShowPin(anchor, { ...fixture, hit: false })).toBe(false);
  expect(canShowPin(anchor, { ...fixture, pid: 555 })).toBe(false);
  expect(canShowPin(anchor, { ...fixture, outer: { ...outer, top: 81 } })).toBe(false);
  expect(pinPoint(fixture, { width: 400, height: 300 }, [0.5, 0.5])).toBeNull();
  expect(pinPoint(fixture, { width: 800, height: 600 }, [0, 1])).toBeNull();
  expect(pinPoint({ ...fixture, visible: { ...outer, left: -1277, right: -477 } }, { width: 800, height: 600 }, [0.5, 0.5])).toBeNull();
});
