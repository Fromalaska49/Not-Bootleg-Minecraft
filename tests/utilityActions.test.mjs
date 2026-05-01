import assert from "node:assert/strict";
import {
  CameraPerspective,
  captureCanvasScreenshot,
  downloadBlob,
  getCameraPerspective,
  getCameraPerspectiveLabel,
  nextCameraPerspectiveIndex,
  setHudVisible,
  toggleFullscreen,
} from "../src/ui/utilityActions.js";

class TestClassList {
  constructor() {
    this.values = new Set();
  }

  toggle(className, force) {
    const enabled = force ?? !this.values.has(className);
    if (enabled) {
      this.values.add(className);
    } else {
      this.values.delete(className);
    }
    return enabled;
  }

  contains(className) {
    return this.values.has(className);
  }
}

class TestElement {
  constructor(tagName = "div") {
    this.tagName = tagName;
    this.children = [];
    this.classList = new TestClassList();
    this.clicked = false;
    this.href = "";
    this.download = "";
    this.rel = "";
    this.removed = false;
    this.style = {};
  }

  append(...children) {
    this.children.push(...children);
  }

  click() {
    this.clicked = true;
  }

  remove() {
    this.removed = true;
  }
}

class TestDocument {
  constructor() {
    this.body = new TestElement("body");
    this.documentElement = new TestElement("html");
    this.createdElements = [];
    this.fullscreenElement = null;
  }

  createElement(tagName) {
    const element = new TestElement(tagName);
    this.createdElements.push(element);
    return element;
  }
}

let index = 0;
assert.equal(getCameraPerspective(index), CameraPerspective.FIRST_PERSON);
index = nextCameraPerspectiveIndex(index);
assert.equal(getCameraPerspective(index), CameraPerspective.THIRD_PERSON_BACK);
index = nextCameraPerspectiveIndex(index);
assert.equal(getCameraPerspective(index), CameraPerspective.THIRD_PERSON_FRONT);
index = nextCameraPerspectiveIndex(index);
assert.equal(getCameraPerspective(index), CameraPerspective.FIRST_PERSON);
assert.equal(getCameraPerspectiveLabel(CameraPerspective.THIRD_PERSON_BACK), "Third person back");

const hudDocument = new TestDocument();
assert.equal(setHudVisible(hudDocument, false), false);
assert.equal(hudDocument.body.classList.contains("hud-hidden"), true);
assert.equal(setHudVisible(hudDocument, true), true);
assert.equal(hudDocument.body.classList.contains("hud-hidden"), false);

const screenshotDocument = new TestDocument();
const screenshotNotices = [];
assert.equal(captureCanvasScreenshot({
  canvas: {
    toDataURL(type) {
      assert.equal(type, "image/png");
      return "data:image/png;base64,test";
    },
  },
  documentRef: screenshotDocument,
  now: new Date("2026-01-02T03:04:05.006Z"),
  onNotice: (message) => screenshotNotices.push(message),
}), true);
const screenshotLink = screenshotDocument.createdElements[0];
assert.equal(screenshotLink.href, "data:image/png;base64,test");
assert.equal(screenshotLink.download, "not-bootleg-minecraft-2026-01-02T03-04-05-006Z.png");
assert.equal(screenshotLink.clicked, true);
assert.equal(screenshotLink.removed, true);
assert.deepEqual(screenshotNotices, ["Screenshot saved"]);

const unavailableNotices = [];
assert.equal(captureCanvasScreenshot({
  canvas: {},
  documentRef: new TestDocument(),
  onNotice: (message) => unavailableNotices.push(message),
}), false);
assert.deepEqual(unavailableNotices, ["Screenshot unavailable"]);

const blobDocument = new TestDocument();
const urlCalls = [];
downloadBlob(new Blob(["x"]), "blob.png", {
  documentRef: blobDocument,
  urlApi: {
    createObjectURL(blob) {
      assert.ok(blob instanceof Blob);
      urlCalls.push("create");
      return "blob:test";
    },
    revokeObjectURL(url) {
      urlCalls.push(`revoke:${url}`);
    },
  },
});
assert.equal(blobDocument.createdElements[0].href, "blob:test");
assert.equal(blobDocument.createdElements[0].download, "blob.png");

const fullscreenDocument = new TestDocument();
fullscreenDocument.documentElement.requestFullscreen = () => {
  fullscreenDocument.fullscreenElement = fullscreenDocument.documentElement;
  return Promise.resolve();
};
fullscreenDocument.exitFullscreen = () => {
  fullscreenDocument.fullscreenElement = null;
  return Promise.resolve();
};
const fullscreenNotices = [];
assert.equal(await toggleFullscreen({
  documentRef: fullscreenDocument,
  onNotice: (message) => fullscreenNotices.push(message),
}), true);
assert.equal(await toggleFullscreen({
  documentRef: fullscreenDocument,
  onNotice: (message) => fullscreenNotices.push(message),
}), true);
assert.deepEqual(fullscreenNotices, ["Fullscreen", "Windowed"]);

const deniedNotices = [];
const deniedWarnings = [];
const deniedDocument = new TestDocument();
deniedDocument.documentElement.requestFullscreen = () => Promise.reject(new Error("denied"));
assert.equal(await toggleFullscreen({
  documentRef: deniedDocument,
  onNotice: (message) => deniedNotices.push(message),
  onWarn: (error) => deniedWarnings.push(error.message),
}), false);
assert.deepEqual(deniedNotices, ["Fullscreen unavailable"]);
assert.deepEqual(deniedWarnings, ["denied"]);

const voidFullscreenDocument = new TestDocument();
const voidFullscreenNotices = [];
voidFullscreenDocument.documentElement.requestFullscreen = function requestFullscreen() {
  voidFullscreenDocument.fullscreenElement = this;
};
assert.equal(await toggleFullscreen({
  documentRef: voidFullscreenDocument,
  onNotice: (message) => voidFullscreenNotices.push(message),
}), true);
assert.deepEqual(voidFullscreenNotices, ["Fullscreen"]);

console.log("utility action tests ok");
