import test from 'node:test';
import assert from 'node:assert/strict';
import { EASINGS, EASING_IDS, getEasing, isEasingId } from '@/anim/easings';

test('11 个缓动函数端点固定为 0 与 1', () => {
  assert.equal(EASING_IDS.length, 11);
  for (const id of EASING_IDS) {
    const fn = EASINGS[id];
    assert.equal(typeof fn, 'function', `${id} 不是函数`);
    assert.ok(Math.abs(fn(0)) < 1e-6, `${id}(0) = ${fn(0)}`);
    assert.ok(Math.abs(fn(1) - 1) < 1e-6, `${id}(1) = ${fn(1)}`);
  }
});

test('缓动在 [0,1] 全域有限，且在区间外被夹紧', () => {
  for (const id of EASING_IDS) {
    const fn = EASINGS[id];
    for (let i = 0; i <= 100; i += 1) {
      const t = i / 100;
      const v = fn(t);
      assert.ok(Number.isFinite(v), `${id}(${t}) = ${v}`);
      // 允许弹性/回弹类轻微越界，但不应发散
      assert.ok(v > -1.5 && v < 2.5, `${id}(${t}) = ${v} 越界过大`);
    }
    assert.ok(Math.abs(fn(-3)) < 1e-6, `${id}(-3) 未夹紧到 0`);
    assert.ok(Math.abs(fn(4) - 1) < 1e-6, `${id}(4) 未夹紧到 1`);
  }
});

test('getEasing / isEasingId 对未知值安全回退', () => {
  assert.equal(isEasingId('linear'), true);
  assert.equal(isEasingId('not-an-easing'), false);
  const fn = getEasing('not-an-easing');
  assert.equal(fn(0.42), 0.42);
});
