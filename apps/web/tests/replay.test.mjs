import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeReplay } from '../src/components/replayData.ts';

function snake(id, score, boosting = false, stunTicks = 0) {
  return { id, name: id, score, boosting, stunTicks, alive: true, isBot: false,
    dir: 'RIGHT', body: [{ x: 2, y: 3 }] };
}

test('replay statistics count events, inputs and per-player visits', () => {
  const result = analyzeReplay({
    replayId: 'test', totalTicks: 3, reason: 'TIME_UP',
    frames: [
      { tick: 1, snakes: [snake('a', 10, true), snake('b', 0, true)], food: [], events: ['a_EAT', 'a_BOOST', 'b_BOOST'] },
      { tick: 2, snakes: [snake('a', 10, true), snake('b', 0, true, 15)], food: [], events: ['a_BOOST', 'b_BOOST', 'b_STUNNED'] },
      { tick: 3, snakes: [snake('a', 10), snake('b', 0, false, 14)], food: [], events: [] },
    ],
    inputHistory: [{ tick: 1, playerId: 'a', boost: true }],
  });
  const a = result.players.find(player => player.id === 'a');
  const b = result.players.find(player => player.id === 'b');
  assert.equal(a.food, 1);
  assert.equal(a.inputs, 1);
  assert.equal(a.boostTicks, 2);
  assert.equal(a.heatmap[3][2], 1);
  assert.equal(b.collisions, 1);
  assert.equal(result.events.filter(event => event.kind === 'BOOST').length, 2);
});

test('older frames without events use state transitions', () => {
  const result = analyzeReplay({
    replayId: 'old', totalTicks: 2, reason: 'TIME_UP',
    frames: [
      { tick: 1, snakes: [snake('a', 0)], food: [] },
      { tick: 2, snakes: [snake('a', 10, true, 15)], food: [] },
    ],
  });
  assert.equal(result.players[0].food, 1);
  assert.equal(result.players[0].collisions, 1);
  assert.equal(result.events.length, 3);
});
