export const CameraPerspective = Object.freeze({
  FIRST_PERSON: "firstPerson",
  THIRD_PERSON_BACK: "thirdPersonBack",
  THIRD_PERSON_FRONT: "thirdPersonFront",
});

export const CAMERA_PERSPECTIVES = Object.freeze([
  CameraPerspective.FIRST_PERSON,
  CameraPerspective.THIRD_PERSON_BACK,
  CameraPerspective.THIRD_PERSON_FRONT,
]);

const CAMERA_PERSPECTIVE_LABELS = Object.freeze({
  [CameraPerspective.FIRST_PERSON]: "First person",
  [CameraPerspective.THIRD_PERSON_BACK]: "Third person back",
  [CameraPerspective.THIRD_PERSON_FRONT]: "Third person front",
});

function normalizePerspectiveIndex(index) {
  return Number.isInteger(index) ? index : 0;
}

function createScreenshotFilename(now = new Date()) {
  return `not-bootleg-minecraft-${now.toISOString().replace(/[:.]/g, "-")}.png`;
}

function noop() {}

export function getCameraPerspective(index) {
  const normalized = normalizePerspectiveIndex(index);
  const wrapped = ((normalized % CAMERA_PERSPECTIVES.length) + CAMERA_PERSPECTIVES.length) %
    CAMERA_PERSPECTIVES.length;
  return CAMERA_PERSPECTIVES[wrapped];
}

export function getCameraPerspectiveLabel(perspective) {
  return CAMERA_PERSPECTIVE_LABELS[perspective] || CAMERA_PERSPECTIVE_LABELS[CameraPerspective.FIRST_PERSON];
}

export function nextCameraPerspectiveIndex(index) {
  return (normalizePerspectiveIndex(index) + 1) % CAMERA_PERSPECTIVES.length;
}

export function setHudVisible(documentRef, visible) {
  documentRef?.body?.classList?.toggle("hud-hidden", !visible);
  return visible;
}

export function captureCanvasScreenshot({
  canvas,
  documentRef = globalThis.document,
  urlApi = globalThis.URL,
  now = new Date(),
  onNotice = noop,
  onWarn = noop,
} = {}) {
  const filename = createScreenshotFilename(now);

  try {
    if (typeof canvas?.toBlob === "function") {
      canvas.toBlob((blob) => {
        if (!blob) {
          onNotice("Screenshot unavailable");
          return;
        }

        try {
          downloadBlob(blob, filename, { documentRef, urlApi });
          onNotice("Screenshot saved");
        } catch (error) {
          onWarn(error);
          onNotice("Screenshot unavailable");
        }
      }, "image/png");
      return true;
    }

    if (typeof canvas?.toDataURL === "function") {
      downloadUrl(canvas.toDataURL("image/png"), filename, { documentRef });
      onNotice("Screenshot saved");
      return true;
    }
  } catch (error) {
    onWarn(error);
  }

  onNotice("Screenshot unavailable");
  return false;
}

export function downloadBlob(blob, filename, {
  documentRef = globalThis.document,
  urlApi = globalThis.URL,
} = {}) {
  if (!urlApi || typeof urlApi.createObjectURL !== "function") {
    throw new Error("Object URLs are not available.");
  }

  const url = urlApi.createObjectURL(blob);
  downloadUrl(url, filename, { documentRef });
  globalThis.setTimeout?.(() => urlApi.revokeObjectURL?.(url), 0);
}

export function downloadUrl(url, filename, { documentRef = globalThis.document } = {}) {
  if (!documentRef || typeof documentRef.createElement !== "function" || !documentRef.body) {
    throw new Error("Document downloads are not available.");
  }

  const link = documentRef.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  link.style.display = "none";
  documentRef.body.append(link);
  link.click();
  link.remove?.();
  return link;
}

export function toggleFullscreen({
  documentRef = globalThis.document,
  target = documentRef?.documentElement,
  onNotice = noop,
  onWarn = noop,
} = {}) {
  const exiting = Boolean(documentRef?.fullscreenElement);
  const action = exiting ? documentRef?.exitFullscreen : target?.requestFullscreen;
  const receiver = exiting ? documentRef : target;

  if (typeof action !== "function") {
    onNotice("Fullscreen unavailable");
    return Promise.resolve(false);
  }

  let request;
  try {
    request = action.call(receiver);
  } catch (error) {
    onWarn(error);
    onNotice("Fullscreen unavailable");
    return Promise.resolve(false);
  }

  const reportSuccess = () => {
    onNotice(documentRef.fullscreenElement ? "Fullscreen" : "Windowed");
    return true;
  };

  if (!request || typeof request.then !== "function") {
    return Promise.resolve(reportSuccess());
  }

  return request
    .then(() => {
      return reportSuccess();
    })
    .catch((error) => {
      onWarn(error);
      onNotice("Fullscreen unavailable");
      return false;
    });
}
