import { board, directions, requireDesign } from './model.mjs';

export const mirrorSuffix = '（水平镜像）';

// 沿竖轴做水平镜像：左右互换，上下不变。
export function flipDirection(direction) {
  return { E: 'W', W: 'E' }[direction] ?? direction;
}

// 预览一次镜像派生：哪些构件随组移动、哪些接合在组内自动翻转、
// 哪些接合跨越组界需要逐一确认方向、哪些保持原样。
export function planMirror(design, partIds, axis) {
  const picked = new Set(partIds);
  const problems = [];
  if (!Number.isFinite(axis)) problems.push('竖轴位置须为数字');
  if (!picked.size) problems.push('请选择至少一个构件');
  const known = new Set(design.parts.map(part => part.id));
  if ([...picked].some(id => !known.has(id))) problems.push('选组包含图纸中不存在的构件');

  const moved = [];
  if (Number.isFinite(axis)) {
    for (const part of design.parts) {
      if (!picked.has(part.id)) continue;
      const to = 2 * axis - part.x;
      moved.push({ id: part.id, name: part.name, from: part.x, to });
      if (to < board.margin || to > board.width - board.margin) {
        problems.push('构件 ' + part.name + ' [' + part.id + '] 镜像后落在画布外');
      }
    }
  }

  const internal = [], crossing = [], untouched = [];
  for (const joint of design.joints) {
    const inside = picked.has(joint.fixed);
    if (inside !== picked.has(joint.moving)) crossing.push(joint);
    else if (inside) internal.push(joint);
    else untouched.push(joint);
  }
  return { problems, moved, internal, crossing, untouched };
}

// 生成派生图纸。choices 以接合 ID 给出每道跨界接合镜像后的推入方向，
// 缺少任何一项确认都会拒绝生成新稿。原图纸保持不变，派生图纸不带备料身份。
export function mirrorDesign(design, partIds, axis, choices = {}) {
  const plan = planMirror(design, partIds, axis);
  if (plan.problems.length) throw new Error(plan.problems.join('。'));
  const pending = plan.crossing.filter(joint => !Object.hasOwn(directions, choices[joint.id]));
  if (pending.length) {
    throw new Error('跨界接合方向尚未确认：' +
      pending.map(joint => joint.name + ' [' + joint.id + ']').join('、'));
  }

  const picked = new Set(partIds);
  const { shopId, ...base } = design;
  return requireDesign({
    ...base,
    name: (design.name + mirrorSuffix).slice(0, 60),
    parts: design.parts.map(part => picked.has(part.id) ? { ...part, x: 2 * axis - part.x } : part),
    joints: design.joints.map(joint => {
      const inside = picked.has(joint.fixed);
      if (inside !== picked.has(joint.moving)) return { ...joint, direction: choices[joint.id] };
      return inside ? { ...joint, direction: flipDirection(joint.direction) } : joint;
    }),
  });
}
