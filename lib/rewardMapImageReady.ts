// Only image readiness lives here. The shared visual model owns frame cadence,
// paths, positions, and phase timers.
const IMAGE_READY_TIMEOUT_MS = 15_000;

function prepareImage(src: string, signal: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Sprite preparation cancelled", "AbortError"));
      return;
    }

    const image = new Image();
    let settled = false;
    let decoding = false;
    const cleanup = () => {
      clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      signal.removeEventListener("abort", onAbort);
    };
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    const onAbort = () => fail(new DOMException("Sprite preparation cancelled", "AbortError"));
    const timer = setTimeout(() => fail(new Error(`Sprite preparation timed out: ${src}`)), IMAGE_READY_TIMEOUT_MS);

    image.onload = () => {
      if (settled || decoding) return;
      decoding = true;
      // complete alone also becomes true for a broken image. Check its actual
      // dimensions, then wait for decoding before letting any phase clock run.
      if (!image.naturalWidth || !image.naturalHeight) {
        fail(new Error(`Sprite image is unavailable: ${src}`));
        return;
      }
      const decoded = typeof image.decode === "function" ? image.decode() : Promise.resolve();
      void decoded.then(() => {
        if (settled) return;
        if (signal.aborted) { onAbort(); return; }
        settled = true;
        cleanup();
        resolve(image);
      }).catch(() => fail(new Error(`Sprite image could not be decoded: ${src}`)));
    };
    image.onerror = () => fail(new Error(`Sprite image failed to load: ${src}`));
    signal.addEventListener("abort", onAbort, { once: true });
    image.src = src;
  });
}

/**
 * Prepare just this run's images. Callers retain the returned image elements
 * until the run ends, and abort on cleanup. Failed runs are not cached, so a
 * later replay can retry. This helper never reads/writes rewards or user data.
 */
export function prepareRewardMapImages(
  sources: readonly string[],
  signal: AbortSignal,
): Promise<HTMLImageElement[]> {
  return Promise.all([...new Set(sources)].map(src => prepareImage(src, signal)));
}
