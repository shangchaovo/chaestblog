const DRAW_INTERVAL = 1000 / 30;
const IDLE_LIMIT = 3000;

export function backgroundMode({ hidden, offscreen, panel, reducedMotion, reducedTransparency, saveData, smallCoarse, forcedColors }) {
  if (reducedMotion || reducedTransparency || saveData || forcedColors) return "css";
  if (hidden || offscreen || panel) return "pause";
  return smallCoarse ? "touch" : "live";
}

export function createBackgroundClock({
  request = callback => requestAnimationFrame(callback),
  cancel = id => cancelAnimationFrame(id),
  now = () => performance.now(),
  draw, onQuality, onFallback, ratio = globalThis.devicePixelRatio || 1,
}) {
  ratio = Math.min(ratio, 1.5);
  let frame = null;
  let deadline = null;
  let lastPaint = -Infinity;
  let lastDraw = null;
  let settledAt = -Infinity;
  let degraded = false;
  let disposed = false;

  // Eight host intervals. The oldest and newest rAF timestamps give their exact mean.
  const stamps = new Float64Array(8);
  let count = 0;
  let cursor = 0;
  let slowSince = null;

  function resetPressure() {
    count = 0;
    cursor = 0;
    slowSince = null;
  }

  function sustainedPressure(time) {
    if (count) {
      const oldest = stamps[count === stamps.length ? cursor : 0];
      if ((time - oldest) / count <= 20) slowSince = null;
      else if (slowSince === null) slowSince = time;
    }
    stamps[cursor] = time;
    cursor = (cursor + 1) % stamps.length;
    count = Math.min(count + 1, stamps.length);
    return slowSince !== null && time - slowSince >= 1000;
  }

  function schedule() {
    if (deadline !== null && frame === null) frame = request(step);
  }

  function step(time) {
    frame = null;
    if (time >= deadline) {
      pause();
      return;
    }
    if (sustainedPressure(time)) {
      if (degraded) {
        dispose();
        onFallback?.();
        return;
      }
      degraded = true;
      resetPressure();
      ratio = ratio > 1 ? 1 : ratio * 0.75;
      onQuality?.(ratio);
      if (deadline === null) return;
    }
    // Allow one microsecond of timestamp rounding at exact refresh-rate multiples.
    if (time - lastPaint >= DRAW_INTERVAL - 0.001) {
      const dt = lastDraw === null ? 0 : time - lastDraw;
      lastDraw = lastPaint = time;
      if (!draw(time, dt)) {
        if (deadline !== null && frame === null) {
          lastDraw = deadline = null;
          settledAt = now();
        }
        return;
      }
    }
    schedule();
  }

  function wake() {
    if (disposed) return;
    const time = now();
    // Same-turn input can rearm a settled paint. Allow for sub-millisecond handler time.
    if (deadline === null && time - settledAt > 1) resetPressure();
    deadline = time + IDLE_LIMIT;
    schedule();
  }

  function pause() {
    if (frame !== null) cancel(frame);
    frame = deadline = lastDraw = null;
    lastPaint = settledAt = -Infinity;
    resetPressure();
  }

  function dispose() {
    disposed = true;
    pause();
  }

  return { wake, pause, dispose };
}
