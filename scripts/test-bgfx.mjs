// node scripts/test-bgfx.mjs (Node 22+)
import assert from "node:assert/strict";
import { backgroundMode, createBackgroundClock } from "../js/bg-clock.js";

assert.equal(backgroundMode({}), "live");
assert.equal(backgroundMode({ smallCoarse: true }), "touch");
for (const flag of ["hidden", "offscreen", "panel"]) {
  assert.equal(backgroundMode({ [flag]: true }), "pause", flag);
  assert.equal(backgroundMode({ smallCoarse: true, [flag]: true }), "pause", flag);
}
for (const flag of ["reducedMotion", "reducedTransparency", "saveData", "forcedColors"]) {
  assert.equal(backgroundMode({ [flag]: true }), "css", flag);
  assert.equal(backgroundMode({ [flag]: true, hidden: true, panel: true }), "css", flag);
  assert.equal(backgroundMode({ [flag]: true, smallCoarse: true }), "css", flag);
}

function host({ ratio = 2, draw = () => true } = {}) {
  let time = 0;
  let nextId = 0;
  let pending = null;
  const paints = [], quality = [], fallbacks = [];
  const clock = createBackgroundClock({
    ratio,
    now: () => time,
    request(callback) {
      assert.equal(pending, null, "at most one outstanding rAF");
      pending = { id: nextId++, callback };
      return pending.id;
    },
    cancel(id) {
      assert.equal(pending?.id, id, "cancel the outstanding rAF");
      pending = null;
    },
    draw(timestamp, dt) {
      paints.push([timestamp, dt]);
      return draw(timestamp, dt);
    },
    onQuality: value => quality.push([time, value]),
    onFallback: () => fallbacks.push(time),
  });
  function tick(ms) {
    time += ms;
    const current = pending;
    pending = null;
    current?.callback(time);
  }
  function run(count, ms, wakeEveryFrame = false) {
    for (let i = 0; i < count; i++) {
      if (wakeEveryFrame) clock.wake();
      tick(ms);
    }
  }
  return { clock, paints, quality, fallbacks, tick, run, scheduled: () => pending !== null };
}

{
  let moving = true;
  const h = host({ draw: () => moving });
  h.clock.wake();
  h.clock.wake();
  h.clock.pause(); // rAF ID zero is valid.
  h.tick(250);
  assert.deepEqual(h.paints, []);
  h.clock.wake();
  h.tick(7);
  h.tick(10);
  h.tick(24);
  assert.deepEqual(h.paints, [[257, 0], [291, 34]], "dt spans skipped callbacks, in milliseconds");
  h.clock.pause();
  h.tick(60_000);
  h.clock.wake();
  moving = false;
  h.tick(12);
  assert.deepEqual(h.paints.at(-1), [60_303, 0], "resume excludes paused time");
  assert.equal(h.scheduled(), false, "stop on the draw reporting convergence");
  for (let i = 0; i < 4; i++) {
    h.tick(5000);
    h.clock.wake();
    h.tick(16);
  }
  assert.equal(h.paints.length, 7);
  assert.deepEqual(h.quality, [], "isolated paints never count idle time as pressure");
  h.clock.wake();
  h.clock.dispose();
  h.clock.wake();
  assert.equal(h.scheduled(), false, "dispose cancels an outstanding frame and prevents rearming");
}

{
  const h = host({ draw: () => false });
  h.run(65, 40, true);
  assert.equal(h.quality.length, 1, "immediately rearmed paints retain host cadence");
  assert.equal(h.fallbacks.length, 1, "continuous one-shot input can also exhaust the reduced tier");
}

for (const moving of [false, true]) {
  const h = host({ draw: () => moving });
  h.run(480, 1000 / 120, true);
  assert.equal(h.paints.length, 120, "continuous input paints at 30 fps on a 120 Hz host");
  for (let i = 1; i < h.paints.length; i++) {
    assert.ok(h.paints[i][0] - h.paints[i - 1][0] >= 1000 / 30 - 0.001);
  }
  assert.deepEqual(h.quality, [], "intentional throttling never triggers a downgrade");
  if (!moving) {
    h.tick(1000 / 120); // Flush the last input queued between allowed paint times.
    assert.equal(h.scheduled(), false, "one-shot paints release their callback");
  }
}

{
  const h = host();
  h.clock.wake();
  h.run(300, 10);
  assert.ok(h.paints.at(-1)[0] > 2900);
  assert.equal(h.scheduled(), false, "bound a transition that never reports convergence");
  const count = h.paints.length;
  h.tick(10_000);
  assert.equal(h.paints.length, count);
}

for (const [ratio, expected] of [[3, 1], [1, 0.75], [0.8, 0.8 * 0.75]]) {
  const h = host({ ratio });
  h.run(40, 25, true);
  assert.deepEqual(h.quality, [], "a short slow streak keeps the initial resolution");
  h.run(4, 25, true);
  assert.deepEqual(h.quality.map(([, value]) => value), [expected]);
  h.run(36, 25, true);
  assert.deepEqual(h.fallbacks, [], "give the lower resolution its own observation period");
  h.run(8, 25, true);
  assert.equal(h.fallbacks.length, 1, "repeated wake calls cannot hide sustained pressure");
  assert.ok(h.fallbacks[0] - h.quality[0][0] >= 1000);
  const count = h.paints.length;
  h.clock.pause();
  h.run(200, 10, true);
  assert.equal(h.paints.length, count, "fallback survives pause and future input");
  assert.equal(h.scheduled(), false);
  assert.equal(h.quality.length, 1);
  assert.equal(h.fallbacks.length, 1);
}

{
  const h = host();
  h.run(32, 25, true);
  h.run(40, 10, true);
  h.run(32, 25, true);
  assert.deepEqual(h.quality, [], "stable recovery clears the first slow streak");
  h.clock.pause();
  h.tick(60_000);
  h.run(32, 25, true);
  assert.deepEqual(h.quality, [], "pause clears pressure and excludes the resume gap");
}

for (const [fast, slow, downgrades] of [[10, 30, 0], [14, 30, 1]]) {
  const h = host();
  for (let i = 0; i < 42; i++) {
    h.clock.wake();
    h.tick(fast);
    h.tick(slow);
  }
  assert.equal(h.quality.length, downgrades, "use the rolling host mean and a strict 20 ms threshold");
}

console.log("Background clock passed: modes, timing, idle, pause/resume, 30 fps, quality and permanent fallback.");
