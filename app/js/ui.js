// Small DOM helpers. Text is always set safely (never parsed as HTML).
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export function field(label, target, key, { area, type = 'text', rows = 3, ...rest } = {}) {
  const input = h(area ? 'textarea' : 'input', {
    ...(area ? { rows } : { type }), ...rest,
    oninput: (e) => { target[key] = e.target.value; rest.oninput?.(e); },
  });
  input.value = target[key] ?? '';
  return h('label', {}, h('span', {}, label), input);
}

export function select(label, value, options, onchange) {
  const el = h('select', { onchange: (e) => onchange(e.target.value) }, options.map(([v, t]) => h('option', { value: v }, t)));
  el.value = value;
  return h('label', {}, h('span', {}, label), el);
}

export function toast(message, bad = false) {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: bad ? 'toast bad' : 'toast', role: 'status' }, message);
  document.body.append(el);
  setTimeout(() => el.remove(), 5000);
}

// Like append, but skips false/undefined from "condition && element".
export const put = (el, ...children) => el.append(...children.flat().filter(Boolean));

// Resolves with the clicked choice's value, or null if dismissed.
export function ask(title, body, choices) {
  return new Promise((resolve) => {
    const dialog = h('dialog', {}, h('h2', {}, title), body,
      h('div', { class: 'stack' }, choices.map(([label, value, cls]) =>
        h('button', { type: 'button', class: cls || '', onclick: () => { dialog.close(); resolve(value); } }, label))));
    dialog.addEventListener('cancel', () => resolve(null));
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
  });
}
export const confirmAsk = (title, message, yes) => ask(title, h('p', {}, message), [[yes, true, 'danger'], ['Cancel', null]]);
