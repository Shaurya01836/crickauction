import test from 'node:test';
import assert from 'node:assert/strict';
import { warmAudioWhenIdle } from '../src/lib/warmAudioWhenIdle.js';

function setup(t) {
  const page = new EventTarget();
  page.navigator = { userActivation: { hasBeenActive: false } };
  const jobs = new Set();
  page.requestIdleCallback = fn => {
    jobs.add(fn);
    return fn;
  };
  page.cancelIdleCallback = fn => jobs.delete(fn);
  globalThis.window = page;
  globalThis.document = { hidden: false };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });

  return { page, jobs };
}

test('audio warms once after interaction and cancels on mute or navigation', t => {
  const { page, jobs } = setup(t);
  let calls = 0;
  const prepare = () => calls++;
  warmAudioWhenIdle(prepare)();
  const cancel = warmAudioWhenIdle(prepare);
  assert.equal(jobs.size, 0);
  page.dispatchEvent(new Event('pointerdown'));
  assert.equal(jobs.size, 1);
  page.dispatchEvent(new Event('click'));
  assert.equal(jobs.size, 1);
  assert.equal(calls, 0);
  cancel();
  assert.equal(jobs.size, 0);

  warmAudioWhenIdle(prepare);
  page.dispatchEvent(new Event('click'));
  for (const job of jobs) job();
  assert.equal(calls, 1);
});

test('keyboard activation schedules warmup before click', t => {
  const { page, jobs } = setup(t);
  const cancel = warmAudioWhenIdle(() => {});
  page.dispatchEvent(new Event('keydown'));
  assert.equal(jobs.size, 1);
  cancel();
  assert.equal(jobs.size, 0);
});

test('previous interaction schedules warmup immediately and skips a hidden tab', t => {
  const { page, jobs } = setup(t);
  page.navigator.userActivation.hasBeenActive = true;
  let attempts = 0;
  warmAudioWhenIdle(() => attempts++);
  assert.equal(jobs.size, 1);
  document.hidden = true;
  for (const job of jobs) job();
  assert.equal(attempts, 0);
});

test('without idle callbacks audio is left to playback', t => {
  const { page, jobs } = setup(t);
  delete page.requestIdleCallback;
  const cancel = warmAudioWhenIdle(() => assert.fail('unexpected warmup'));
  page.dispatchEvent(new Event('pointerdown'));
  assert.equal(jobs.size, 0);
  cancel();
});

test('a blocked audio constructor does not break the idle callback', t => {
  const { page, jobs } = setup(t);
  page.navigator.userActivation.hasBeenActive = true;
  let attempts = 0;
  warmAudioWhenIdle(() => {
    attempts++;
    throw new Error('Audio blocked');
  });
  for (const job of jobs) job();
  assert.equal(attempts, 1);
});
