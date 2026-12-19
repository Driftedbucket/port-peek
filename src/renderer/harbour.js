// The fleet: one ship per port that is not the operating system's. Ships sail in when a port opens,
// sail off when its process ends by itself, and sink when you kill it.
(function () {
  const MAX_SHIPS = 10;
  const LIGHTHOUSE = 190; // kept clear on the right
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { hash } = window.view;

  window.createHarbour = function createHarbour(fleet, { onHover, onPick }) {
    const ships = new Map();
    let entries = [];

    const topOf = () => parseFloat(getComputedStyle(document.body).getPropertyValue('--top'));

    function create(entry) {
      const node = document.createElement('div');
      const keel = document.createElement('div'); // one-off moves: shake, hop, sink
      const bob = document.createElement('div'); // the endless rocking
      node.className = 'ship';
      node.title = `${entry.title}, port ${entry.port}`;
      bob.className = 'bob';
      bob.innerHTML = window.ships.draw(entry); // fixed drawings and a number, never text from a process
      const h = hash(entry.id);
      bob.style.setProperty('--pace', `${3.2 + (h % 16) / 10}s`);
      bob.style.animationDelay = `${-(h % 40) / 10}s`;
      keel.append(bob);
      node.append(keel);
      node.addEventListener('mouseenter', () => onHover(entry.id, true));
      node.addEventListener('mouseleave', () => onHover(entry.id, false));
      node.addEventListener('click', () => onPick(entry.id));
      fleet.append(node);
      return { node, keel, entry };
    }

    function place(ship, x, y, scale) {
      ship.at = { x, y, scale };
      ship.node.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    }

    function layout() {
      const waterline = topOf() - 112;
      const list = entries.map((e) => ships.get(e.id)).filter(Boolean);
      const room = fleet.clientWidth - LIGHTHOUSE - 20;
      const gap = Math.min(room / Math.max(list.length, 1), 190);
      const size = Math.max(0.5, Math.min(1.08, gap / 118));
      list.forEach((ship, i) => {
        // Every other ship lies further out, so a busy harbour overlaps without hiding numbers.
        const far = i % 2 === 1;
        place(ship, 20 + gap * i + (gap - 120) / 2, waterline - (far ? 9 : 0), size * (far ? 0.9 : 1));
        ship.node.style.zIndex = far ? 1 : 2;
      });
    }

    function sail(ship, delay) {
      if (still()) return;
      // Start beyond the right edge, then let the transition bring it to its berth.
      const { x, y, scale } = ship.at;
      ship.node.style.transition = 'none';
      place(ship, fleet.clientWidth + 40, y, scale);
      void ship.node.offsetWidth;
      ship.node.style.transition = '';
      ship.node.style.transitionDelay = `${delay}ms`;
      place(ship, x, y, scale);
      setTimeout(() => { ship.node.style.transitionDelay = ''; }, delay + 100);
    }

    function leave(ship) {
      if (still()) return ship.node.remove();
      ship.node.classList.add('leaving');
      place(ship, -180, ship.at.y, ship.at.scale);
      setTimeout(() => ship.node.remove(), 4200);
    }

    function sink(ship) {
      const { node, keel, at } = ship;
      if (still()) return node.remove();
      node.classList.add('sinking');
      node.classList.remove('hailed');
      node.style.zIndex = 3;
      const depth = (fleet.clientHeight - at.y + 40) / at.scale;
      keel.animate([
        { transform: 'translateY(0) rotate(0)', opacity: 1, easing: 'ease-in' },
        { transform: 'translateY(6px) rotate(-13deg)', opacity: 1, offset: 0.14, easing: 'ease-in' },
        { transform: 'translateY(70px) rotate(-27deg)', opacity: 0.95, offset: 0.36, easing: 'linear' },
        { transform: `translateY(${depth * 0.6}px) rotate(-9deg)`, opacity: 0.6, offset: 0.72, easing: 'linear' },
        { transform: `translateY(${depth}px) rotate(-20deg)`, opacity: 0 },
      ], { duration: 4200, fill: 'forwards' }).finished.then(() => node.remove());
      ripple(at);
      bubbles(at);
    }

    function puff(className, styles, frames, options) {
      const node = document.createElement('div');
      node.className = className;
      Object.assign(node.style, styles);
      fleet.append(node);
      node.animate(frames, { fill: 'both', ...options }).finished.then(() => node.remove());
    }

    function ripple({ x, y }) {
      for (const delay of [0, 260, 620]) {
        puff('ring', { left: `${x - 5}px`, top: `${y + 76}px` },
          { transform: ['scale(.3)', 'scale(1.7)'], opacity: [0.9, 0] }, { duration: 1300, delay, easing: 'ease-out' });
      }
    }

    function bubbles({ x, y }) {
      const bottom = fleet.clientHeight;
      for (let i = 0; i < 18; i++) {
        const size = 4 + Math.random() * 11;
        const from = y + 130 + (i / 18) * (bottom - y - 170);
        puff('bubble', { left: `${x + 25 + Math.random() * 75}px`, top: `${from}px`, width: `${size}px`, height: `${size}px` },
          { transform: ['translate(0, 0) scale(.4)', `translate(${Math.random() * 40 - 20}px, ${-Math.min(260, from - y - 92)}px) scale(1)`], opacity: [0, 0.9, 0] },
          { duration: 1500 + Math.random() * 900, delay: 900 + (i / 18) * 2000, easing: 'ease-out' });
      }
    }

    return {
      // `killed` holds the ids the user killed; those sink, the rest sail away.
      sync(listeners, killed) {
        entries = listeners.filter((l) => l.group !== 'system');
        if (entries.length > MAX_SHIPS) {
          // Projects first when the harbour is full, then back into port order.
          entries = [...entries].sort((a, b) => (a.group === 'dev' ? 0 : 1) - (b.group === 'dev' ? 0 : 1) || a.port - b.port)
            .slice(0, MAX_SHIPS).sort((a, b) => a.port - b.port);
        }
        const ids = new Set(entries.map((e) => e.id));
        const open = new Set(listeners.map((l) => l.id));
        for (const [id, ship] of ships) {
          if (ids.has(id)) continue;
          ships.delete(id);
          if (killed.has(id) && !open.has(id)) sink(ship);
          else leave(ship);
        }
        const fresh = entries.filter((e) => !ships.has(e.id));
        for (const entry of fresh) ships.set(entry.id, create(entry));
        layout();
        fresh.forEach((entry, i) => sail(ships.get(entry.id), i * 140));
      },
      layout,
      hail(id, on) {
        const ship = ships.get(id);
        if (ship) ship.node.classList.toggle('hailed', on);
      },
      shake(id) {
        const ship = ships.get(id);
        if (ship && !still()) ship.keel.animate({ transform: ['translateX(0)', 'translateX(-3px)', 'translateX(3px)', 'translateX(0)'] }, { duration: 130, iterations: 8 });
      },
    };
  };
})();
