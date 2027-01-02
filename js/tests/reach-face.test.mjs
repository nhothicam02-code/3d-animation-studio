// Công thức tay lên má trong actionGuide phải thực sự chạm tới má.
import assert from 'node:assert/strict';
import * as AK from '../js/action-kit.js';
const sub = (a, b) => a.map((x, i) => x - b[i]), len = v => Math.hypot(...v);
const palm = (pose, S) => { const { pos } = AK.skeleton(pose); const f = sub(pos[S + 'Hand'], pos[S + 'Fore']), l = len(f); return pos[S + 'Hand'].map((x, i) => x + .07 * f[i] / l); };
const head = AK.skeleton({}).pos.head;
for (const [S, sx] of [['l', 1], ['r', -1]]) {
  const cheek = [sx * .085, head[1] + .1 - .035, head[2] + .03];
  for (const [elev, az] of [[80, 0], [100, 30]]) {
    const pose = { [S + 'Arm']: { elev, az, twist: 60 }, [S + 'Fore']: { bend: 140 } };
    assert.ok(len(sub(palm(pose, S), cheek)) < .06, S + ' elev ' + elev + ' chạm má');
  }
  // dáng AI từng chọn (khuỷu thấp, không twist) chỉ tới ngực
  const low = { [S + 'Arm']: { elev: 48, az: 78 }, [S + 'Fore']: { bend: 150 } };
  assert.ok(len(sub(palm(low, S), cheek)) > .15);
}
assert.ok(AK.actionGuide('full').includes('xoa má'));
console.log('reach-face: OK');
