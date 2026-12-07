import assert from 'node:assert/strict';
import { test } from 'node:test';
import { example } from '../design/examples.mjs';
import { flipDirection, mirrorDesign, planMirror } from '../design/mirror.mjs';
import { validateDesign } from '../design/model.mjs';
import { readDesign, writeDesign } from '../packet/files.mjs';
import { analyze } from '../search/plan.mjs';

test('horizontal mirror swaps left and right but keeps vertical directions', () => {
  assert.equal(flipDirection('E'), 'W');
  assert.equal(flipDirection('W'), 'E');
  assert.equal(flipDirection('N'), 'N');
  assert.equal(flipDirection('S'), 'S');
});

test('mirror plan classifies joints as internal, crossing or untouched', () => {
  const design = example('stand');
  const partial = planMirror(design, ['stop', 'plate'], 380);
  assert.deepEqual(partial.problems, []);
  assert.deepEqual(partial.internal.map(j => j.id), ['P']);
  assert.deepEqual(partial.crossing.map(j => j.id), ['B']);
  assert.deepEqual(partial.untouched.map(j => j.id), ['S']);

  const everything = planMirror(design, ['upright', 'shelf', 'stop', 'plate'], 380);
  assert.deepEqual(everything.internal.map(j => j.id), ['B', 'S', 'P']);
  assert.deepEqual(everything.crossing, []);

  const nothing = planMirror(design, [], 380);
  assert.ok(nothing.problems.some(text => text.includes('至少一个构件')));
});

test('mirror plan rejects a missing axis, unknown parts and off-canvas results', () => {
  const design = example('stand');
  assert.ok(planMirror(design, ['shelf'], NaN).problems.some(text => text.includes('竖轴')));
  assert.ok(planMirror(design, ['ghost'], 380).problems.some(text => text.includes('不存在')));
  // 层板 x=394 关于 x=700 的镜像为 1006，超出 730 的画布边界。
  const outside = planMirror(design, ['shelf'], 700);
  assert.ok(outside.problems.some(text => text.includes('展示层板') && text.includes('画布外')));
});

test('derived drawing reflects positions and flips internal joint directions together', () => {
  const design = example('stand');
  const derived = mirrorDesign(design, ['upright', 'shelf', 'stop', 'plate'], 380);
  assert.deepEqual(derived.parts.map(p => [p.id, p.x, p.y]), [
    ['upright', 600, 249], ['shelf', 366, 157], ['stop', 356, 347], ['plate', 166, 320],
  ]);
  assert.deepEqual(derived.joints.map(j => [j.id, j.direction]), [
    ['B', 'N'], ['S', 'E'], ['P', 'E'],
  ]);
  assert.equal(derived.name, '三层展架（水平镜像）');
  assert.deepEqual(validateDesign(derived), []);
  assert.deepEqual(readDesign(writeDesign(derived)), derived);
});

test('crossing joints keep the drawing frozen until each direction is confirmed', () => {
  const design = example('stand');
  assert.throws(() => mirrorDesign(design, ['stop', 'plate'], 380), /尚未确认.*挡条入柱/);
  assert.throws(() => mirrorDesign(design, ['stop', 'plate'], 380, { B: 'up' }), /尚未确认/);

  const derived = mirrorDesign(design, ['stop', 'plate'], 380, { B: 'E' });
  const [rail, shelf, plate] = derived.joints;
  assert.equal(rail.direction, 'E');
  assert.equal(shelf.direction, 'W');
  assert.equal(plate.direction, 'E');
  assert.deepEqual(derived.parts.find(p => p.id === 'stop').x, 356);
  assert.deepEqual(derived.parts.find(p => p.id === 'upright').x, 160);
  assert.deepEqual(validateDesign(derived), []);
});

test('mirroring keeps joint references, leaves the original untouched and stays solvable', () => {
  const design = { ...example('stand'), shopId: 'drawing-original' };
  const before = structuredClone(design);
  const derived = mirrorDesign(design, ['upright', 'shelf', 'stop', 'plate'], 380);
  assert.deepEqual(design, before);
  assert.deepEqual(derived.joints.find(j => j.id === 'P').requires, ['B']);
  assert.deepEqual(derived.joints.find(j => j.id === 'S').blocks, ['B']);
  assert.equal(derived.shopId, undefined);
  assert.equal(analyze(derived).solved, analyze(example('stand')).solved);
  assert.equal(analyze(mirrorDesign(example('mutual'), ['upright', 'shelf', 'stop'], 380)).solved, false);
});

test('derived name stays within the 60 character limit', () => {
  const design = { ...example('stand'), name: '展'.repeat(60) };
  const derived = mirrorDesign(design, ['shelf'], 380, { S: 'E' });
  assert.equal(derived.name.length, 60);
  assert.deepEqual(validateDesign(derived), []);
});
