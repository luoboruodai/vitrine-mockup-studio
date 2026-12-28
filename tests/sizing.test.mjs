import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeExportSize,
  parseAspectRatio,
  toEven,
  MAX_EXPORT_EDGE,
  MIN_EXPORT_EDGE,
  ASPECT_RATIOS,
} from '@/export/sizing';

test('toEven 始终返回范围内的偶数', () => {
  for (const v of [1, 15, 16, 17, 1919, 1920, 1921, 2160.7, 4095, 4096, 9999, -50, NaN, Infinity]) {
    const r = toEven(v);
    assert.equal(r % 2, 0, `toEven(${v}) = ${r} 不是偶数`);
    assert.ok(r >= MIN_EXPORT_EDGE && r <= MAX_EXPORT_EDGE, `toEven(${v}) = ${r} 越界`);
  }
});

test('所有预设画幅在任意奇数长边下都产出偶数宽高', () => {
  for (const aspect of [...Object.keys(ASPECT_RATIOS), 'auto']) {
    for (const longEdge of [16, 333, 1080, 1441, 2160, 4096, 8192]) {
      const { width, height } = computeExportSize(longEdge, aspect, 1440, 900);
      assert.equal(width % 2, 0, `${aspect}@${longEdge} 宽 ${width} 非偶数`);
      assert.equal(height % 2, 0, `${aspect}@${longEdge} 高 ${height} 非偶数`);
      assert.ok(width >= MIN_EXPORT_EDGE && width <= MAX_EXPORT_EDGE);
      assert.ok(height >= MIN_EXPORT_EDGE && height <= MAX_EXPORT_EDGE);
      assert.ok(Math.max(width, height) <= Math.min(Math.max(longEdge, MIN_EXPORT_EDGE), MAX_EXPORT_EDGE) + 2);
    }
  }
});

test('16:9 与 9:16 比例正确（误差在一个偶数取整步长内）', () => {
  const wide = computeExportSize(2160, '16:9', 1920, 1080);
  assert.equal(wide.width, 2160);
  assert.ok(Math.abs(wide.height - 1214) <= 2, `got ${wide.height}`);

  const tall = computeExportSize(2160, '9:16', 1920, 1080);
  assert.equal(tall.height, 2160);
  assert.ok(Math.abs(tall.width - 1214) <= 2, `got ${tall.width}`);

  const square = computeExportSize(1600, '1:1', 1920, 1080);
  assert.deepEqual(square, { width: 1600, height: 1600 });
});

test('parseAspectRatio 支持预设、自定义比值与 auto 回退', () => {
  assert.equal(parseAspectRatio('1:1', 100, 200), 1);
  assert.equal(parseAspectRatio('4:5', 100, 200), 0.8);
  assert.equal(parseAspectRatio('3/2', 100, 200), 1.5);
  assert.equal(parseAspectRatio('auto', 1600, 800), 2);
  assert.equal(parseAspectRatio('auto', 0, 0), 16 / 9);
  // 非法输入必须回退为有限正数，不能 NaN / 0
  const bad = parseAspectRatio('nonsense', 1600, 900);
  assert.ok(Number.isFinite(bad) && bad > 0);
});
