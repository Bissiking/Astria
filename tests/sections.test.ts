import { test } from "node:test";
import assert from "node:assert/strict";
import { DEV_ONLY_SECTIONS, isSectionEnabled, isSectionPath } from "../src/lib/sections";

test("les sections coupées couvrent leur route sans déborder sur une autre", () => {
  assert.deepEqual([...DEV_ONLY_SECTIONS], ["music", "games"]);
  for (const section of DEV_ONLY_SECTIONS) {
    assert.equal(isSectionPath(`/${section}`, section), true);
    assert.equal(isSectionPath(`/${section}/12`, section), true);
    assert.equal(isSectionPath(`/${section}x`, section), false);
    assert.equal(isSectionPath(`/${section}x/12`, section), false);
  }
  assert.equal(isSectionPath("/music", "games"), false);
  assert.equal(isSectionPath("/media/album/12", "music"), false);
});

test("une section coupée n'est servie qu'en développement", () => {
  for (const section of DEV_ONLY_SECTIONS) {
    assert.equal(isSectionEnabled(section), process.env.NODE_ENV === "development");
  }
});
