import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState, getStep, transition, restoreState, filterSkills, slotTimestamp } from '../docs/demo-state.mjs';

const now = Date.parse('2026-12-15T00:00:00Z');
const slot = '2026-12-16T15:00';
function completedBooking() {
  let state = transition(initialState(), 'learner', 'book', { slot }, now);
  state = transition(state, 'mentor', 'accept');
  return transition(state, 'mentor', 'complete');
}
test('complete workflow shares booking, review, and badge across all three roles', () => {
  let state = initialState();
  assert.equal(getStep(state), 0);
  state = transition(state, 'learner', 'select', { skillId: 4 });
  state = transition(state, 'learner', 'book', { slot }, now);
  assert.equal(state.skillId, 4); assert.equal(getStep(state), 1);
  state = transition(state, 'mentor', 'accept'); assert.equal(getStep(state), 2);
  state = transition(state, 'mentor', 'complete'); assert.equal(getStep(state), 3);
  state = transition(state, 'learner', 'review', { rating: '5', comment: 'A helpful session!' }); assert.equal(getStep(state), 4);
  state = transition(state, 'admin', 'badge'); assert.equal(getStep(state), 5);
  assert.equal(state.badge, true); assert.equal(state.comment, 'A helpful session!');
  assert.deepEqual(restoreState(JSON.parse(JSON.stringify(state))), state);
  assert.deepEqual(transition(state, 'learner', 'reset'), initialState());
});
test('session dates use Bangladesh time independently of the host timezone', () => {
  assert.equal(slotTimestamp(slot), Date.parse('2026-12-16T09:00:00Z'));
  for (const invalid of ['2026-02-30T15:00', '2026-12-16T25:00', 'bad', '', '2026-12-16T15:00Z']) {
    assert.ok(Number.isNaN(slotTimestamp(invalid)));
    assert.throws(() => transition(initialState(), 'learner', 'book', { slot: invalid }, now));
  }
  assert.throws(() => transition(initialState(), 'learner', 'book', { slot: '2026-12-14T15:00' }, now));
  assert.throws(() => transition(initialState(), 'learner', 'book', { slot }, slotTimestamp(slot)));
});
test('roles and workflow order prevent premature or repeated actions', () => {
  assert.throws(() => transition(initialState(), 'mentor', 'book', { slot }, now));
  assert.throws(() => transition(initialState(), 'admin', 'badge'));
  const pending = transition(initialState(), 'learner', 'book', { slot }, now);
  assert.throws(() => transition(pending, 'learner', 'accept'));
  assert.throws(() => transition(pending, 'mentor', 'complete'));
  assert.throws(() => transition(pending, 'learner', 'review', { rating: 5 }));
  const reviewed = transition(completedBooking(), 'learner', 'review', { rating: 4 });
  assert.throws(() => transition(reviewed, 'learner', 'review', { rating: 5 }));
  assert.throws(() => transition(reviewed, 'mentor', 'badge'));
  assert.throws(() => transition(transition(reviewed, 'admin', 'badge'), 'admin', 'badge'));
});
test('reviews validate ratings and UTF-8 byte limits without interpreting markup', () => {
  const state = completedBooking();
  for (const rating of ['', 0, 6, 2.5, 'bad']) assert.throws(() => transition(state, 'learner', 'review', { rating }));
  assert.throws(() => transition(state, 'learner', 'review', { rating: 5, comment: 'ক'.repeat(334) }));
  const literal = '<img src=x onerror=alert(1)>';
  assert.equal(transition(state, 'learner', 'review', { rating: 5, comment: literal }).comment, literal);
});
test('corrupt browser state resets safely and valid completed sessions survive refresh', () => {
  for (const value of [null, {}, [], { ...initialState(), skillId: 999 }, { ...initialState(), status: '<script>' }, { ...initialState(), badge: true }, { ...completedBooking(), slot: 'invalid' }, { ...completedBooking(), rating: 8 }]) assert.deepEqual(restoreState(value), initialState());
  assert.deepEqual(restoreState(completedBooking()), completedBooking());
});
test('sample search combines text and category and handles empty results', () => {
  assert.equal(filterSkills().length, 6);
  assert.equal(filterSkills(' PYTHON ')[0].id, 4);
  assert.equal(filterSkills('', 'Creative').length, 2);
  assert.equal(filterSkills('python', 'Creative').length, 0);
  assert.equal(filterSkills('not-a-skill').length, 0);
});
