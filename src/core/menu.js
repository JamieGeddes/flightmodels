// Main menu: one card per registered flight model. Cards are plain links to ?aircraft=<id>,
// so they work with the keyboard, open in new tabs and survive without JavaScript routing.

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

// Stand-in artwork for a model without a card picture: a horizon and reticle on the menu grid.
function placeholder() {
  const art = el('div', 'mcard-art mcard-art-empty');
  art.innerHTML = '<svg viewBox="0 0 160 90" aria-hidden="true"><path d="M0 58h160"/><circle cx="80" cy="45" r="14"/><path d="M80 25v8M80 57v8M60 45h8M92 45h8"/></svg>';
  return art;
}

function card(a, i) {
  const link = el('a', 'mcard');
  link.href = `?aircraft=${encodeURIComponent(a.id)}`;
  link.style.setProperty('--i', i);
  link.setAttribute('aria-label', `${a.name}: ${a.short}. ${a.blurb ?? ''}`);

  let art;
  if (a.image) {
    art = el('div', 'mcard-art');
    const img = el('img');
    img.src = a.image; img.alt = ''; img.decoding = 'async';
    img.addEventListener('error', () => art.replaceWith(placeholder()), { once: true });
    art.appendChild(img);
  } else {
    art = placeholder();
  }
  const top = el('div', 'mcard-top');
  top.append(el('span', 'mcard-num', String(i + 1).padStart(2, '0')), el('span', 'mcard-tag', a.short));

  const body = el('div', 'mcard-body');
  body.append(el('h2', null, a.name));
  if (a.blurb) body.append(el('p', null, a.blurb));
  if (a.facts?.length) {
    const facts = el('dl', 'mcard-facts');
    for (const [k, v] of a.facts.slice(0, 3)) {
      const d = el('div');
      d.append(el('dt', null, k), el('dd', null, v));
      facts.appendChild(d);
    }
    body.append(facts);
  }
  const go = el('div', 'mcard-go');
  go.append(el('span', null, 'Launch explainer'));
  go.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg>');
  if (i < 9) go.append(el('kbd', null, String(i + 1)));
  body.append(go);

  link.append(art, top, body);
  return link;
}

export function showMenu(aircraft) {
  document.title = 'Flight models';
  document.body.classList.add('menu-mode');

  const menu = el('main', 'menu');
  const inner = el('div', 'menu-inner');

  const head = el('header', 'menu-head');
  head.append(
    el('div', 'eyebrow', 'Interactive explainers'),
    el('h1', null, 'Flight models'),
    el('p', null, 'Real-time 3D walkthroughs of how unusual aircraft fly, from start-up to shutdown. Choose an aircraft to begin.'),
  );

  const grid = el('nav', 'menu-grid');
  grid.setAttribute('aria-label', 'Choose an aircraft');
  const cards = aircraft.map(card);
  grid.append(...cards);

  const foot = el('footer', 'menu-foot');
  foot.innerHTML = 'Press a number to launch, or use <kbd>Tab</kbd> and <kbd>Enter</kbd>. Return here any time with <b>All aircraft</b>, top left.';

  inner.append(head, grid, foot);
  menu.appendChild(inner);
  document.body.appendChild(menu);

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const n = Number(e.key);
    if (n >= 1 && n <= Math.min(9, cards.length)) { cards[n - 1].click(); return; }
    // arrow keys move focus between cards, following the visual grid
    const at = cards.indexOf(document.activeElement);
    const cols = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').filter((w) => parseFloat(w) > 0).length);
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = at < 0 ? 0 : Math.min(cards.length - 1, Math.max(0, at + step));
    cards[next].focus();
  });
}
