import { board, directions } from '../design/model.mjs';
import { flipDirection, mirrorDesign, mirrorSuffix, planMirror } from '../design/mirror.mjs';
import { writeDesign } from '../packet/files.mjs';
import { action, area, download, el, grid, notice, section } from './shop-controls.mjs';

function bullets(rows) {
  const list = el('ul');
  list.append(...rows.map(text => el('li', text)));
  return list;
}

export function showMirror(dialog, design, onDone) {
  const picked = new Set();
  const choices = {};
  let axis = board.width / 2;
  const partName = id => design.parts.find(part => part.id === id)?.name ?? id;

  const message = el('p', null, { role: 'status' });
  const header = el('header');
  header.append(el('h2', '镜像派生 · ' + design.name), action('关闭', () => dialog.close()));

  const picker = el('div', null, { class: 'mirror-list' });
  for (const part of design.parts) {
    const box = el('input', null, { type: 'checkbox' });
    box.addEventListener('change', () => {
      if (box.checked) picked.add(part.id);
      else picked.delete(part.id);
      renderPreview();
      renderFooter();
    });
    const item = el('label');
    item.append(box, part.name + ' [' + part.id + '] · x=' + part.x);
    picker.append(item);
  }

  const axisInput = el('input', null, {
    type: 'number', min: board.margin, max: board.width - board.margin, step: 'any', value: axis,
  });
  axisInput.addEventListener('input', () => {
    axis = axisInput.valueAsNumber;
    renderPreview();
    renderFooter();
  });
  const axisField = el('label', '竖轴 x 坐标');
  axisField.append(axisInput);

  const preview = el('div');
  const footer = el('div');

  function confirmSelect(joint) {
    const select = el('select', null, { 'aria-label': '确认接合 ' + joint.name + ' 镜像后的推入方向' });
    select.append(el('option', '— 请确认 —', { value: '' }));
    for (const [key, info] of Object.entries(directions)) {
      const mark = key === flipDirection(joint.direction) ? '（镜像）' :
        key === joint.direction ? '（原向）' : '';
      select.append(el('option', info.label + mark, { value: key }));
    }
    select.value = choices[joint.id] ?? '';
    select.addEventListener('change', () => {
      if (select.value) choices[joint.id] = select.value;
      else delete choices[joint.id];
      renderFooter();
    });
    return select;
  }

  function renderPreview() {
    const plan = planMirror(design, [...picked], axis);
    preview.replaceChildren();
    if (plan.problems.length) {
      const list = bullets(plan.problems);
      list.className = 'warn';
      preview.append(section('需要先解决', list));
    }
    preview.append(section(
      '构件位置 · ' + plan.moved.length + ' 个构件随组翻转',
      plan.moved.length
        ? bullets(plan.moved.map(part => part.name + ' [' + part.id + '] · x 从 ' + part.from + ' 到 ' + part.to))
        : el('p', '尚未选择构件。', { class: 'shop-empty' }),
    ));
    preview.append(section(
      '组内接合 · 方向自动翻转',
      plan.internal.length
        ? bullets(plan.internal.map(joint => joint.name + ' [' + joint.id + '] · 推入方向 ' +
            directions[joint.direction].label + ' → ' + directions[flipDirection(joint.direction)].label))
        : el('p', '选组内部没有接合。', { class: 'shop-empty' }),
    ));

    const confirmAll = action('全部按镜像建议确认', () => {
      for (const joint of plan.crossing) choices[joint.id] = flipDirection(joint.direction);
      renderPreview();
      renderFooter();
    });
    let crossingBody = el('p', '没有跨界接合，无需确认。', { class: 'shop-empty' });
    if (plan.crossing.length) {
      crossingBody = el('div');
      crossingBody.append(
        el('p', '这些接合一端随组翻转、一端留在原地，方向需逐一确认，未确认不会生成新稿。',
          { class: 'muted' }),
        area(confirmAll),
        grid(['接合', '移动端 → 基准端', '原方向', '镜像建议', '确认方向'],
          plan.crossing.map(joint => [
            joint.name + ' [' + joint.id + ']',
            partName(joint.moving) + ' → ' + partName(joint.fixed),
            directions[joint.direction].label,
            directions[flipDirection(joint.direction)].label,
            confirmSelect(joint),
          ])),
      );
    }
    preview.append(section('跨界接合 · 逐一确认镜像后的推入方向', crossingBody));
    if (plan.untouched.length) {
      preview.append(el('p', '其余 ' + plan.untouched.length + ' 道接合保持原样。', { class: 'muted' }));
    }
  }

  function renderFooter() {
    const plan = planMirror(design, [...picked], axis);
    const pending = plan.crossing.filter(joint => !Object.hasOwn(directions, choices[joint.id]));
    const ready = !plan.problems.length && !pending.length;
    const generate = action('生成并下载派生图纸', () => {
      let derived;
      try {
        derived = mirrorDesign(design, [...picked], axis, choices);
      } catch (error) {
        notice(message, error.message, true);
        return;
      }
      const identified = { ...derived, shopId: 'drawing-' + crypto.randomUUID() };
      download(writeDesign(identified), 'joineryplan-mirror.json', 'application/json');
      dialog.close();
      onDone('派生图纸「' + derived.name + '」已下载，当前图纸未改动。用「打开图纸」可在两张图纸间切换。');
    }, 'primary');
    generate.disabled = !ready;
    const hint = plan.problems.length ? plan.problems.join('；') :
      pending.length ? '还有 ' + pending.length + ' 道跨界接合待确认方向，全部确认后才能生成新稿。' :
      '将生成「' + (design.name + mirrorSuffix).slice(0, 60) + '」，当前图纸保持不动。';
    footer.replaceChildren(area(generate), el('p', hint, { class: ready ? 'muted' : 'warn' }));
  }

  const stage = el('div', null, { class: 'shop-stage' });
  stage.append(
    section('选择构件组',
      el('p', '勾选随组翻转的构件；未选中的构件（如靠墙边框）原地保留。', { class: 'muted' }), picker),
    section('指定竖轴', area(axisField),
      el('p', '沿竖轴做水平镜像：左右翻转，上下不变。画布可用范围 30–730，中线 380。', { class: 'muted' })),
    preview,
    footer,
  );
  dialog.replaceChildren(header, message, stage);
  renderPreview();
  renderFooter();
  if (!dialog.open) dialog.showModal();
}
