// Draws ships. Every project gets its own kind and colour from its name, so it looks the same each
// run. All ships share one hull, bow to the left, with the port painted on its side.
(function (root) {
  const hash = typeof module !== 'undefined' ? require('./view-helpers').hash : root.view.hash;

  const PAINTS = [
    { hull: '#dba43c', ink: '#2c2a4a' },
    { hull: '#3a8371', ink: '#ffffff' },
    { hull: '#c4573f', ink: '#ffffff' },
    { hull: '#4f66b8', ink: '#ffffff' },
    { hull: '#a24d7a', ink: '#ffffff' },
    { hull: '#ece3cf', ink: '#2c2a4a' },
    { hull: '#2f4560', ink: '#ffffff' },
  ];
  const APP_PAINT = { hull: '#667f8c', ink: '#ffffff' };
  const KINDS = ['trawler', 'sailboat', 'tug', 'cargo', 'ferry'];

  const CREAM = '#f3ead8';
  const DARK = '#2c2a4a';
  const GLASS = '#ffd58f';
  const windows = (xs, y, w = 6, h = 6) => xs.map((x) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1" fill="${GLASS}"/>`).join('');

  const TOPS = {
    trawler: () => `
      <path d="M46 62V12M46 16L14 58M46 16L80 40M46 34L26 22" stroke="${DARK}" stroke-width="2" fill="none"/>
      <path d="M64 38h34v24H64z" fill="${CREAM}"/><path d="M60 34h42v5H60z" fill="${DARK}"/>${windows([69, 79, 89], 44)}`,
    sailboat: () => `
      <path d="M56 62V4" stroke="${DARK}" stroke-width="2.4"/>
      <path d="M59 8Q94 28 90 55H59z" fill="${CREAM}"/><path d="M53 13Q36 38 15 55H53z" fill="#f4b6a2"/>`,
    tug: () => `
      <path d="M80 28h13v34H80z" fill="${DARK}"/><path d="M80 34h13v6H80z" fill="#e8846f"/>
      <path d="M36 42h40v20H36z" fill="${CREAM}"/><path d="M42 25h28v17H42z" fill="${CREAM}"/>
      <path d="M38 21h36v5H38z" fill="${DARK}"/>${windows([46, 56], 30, 8, 7)}${windows([42, 52, 62], 48)}`,
    cargo: () => `
      <path d="M18 48h20v14H18z" fill="#e8846f"/><path d="M40 48h20v14H40z" fill="#8fc1b5"/><path d="M62 48h20v14H62z" fill="#f0b95b"/>
      <path d="M29 33h20v14H29z" fill="#8f86c4"/><path d="M51 33h20v14H51z" fill="#e8846f"/>
      <path d="M23 48v14M28 48v14M33 48v14M45 48v14M50 48v14M55 48v14M67 48v14M72 48v14M77 48v14M34 33v14M39 33v14M44 33v14M56 33v14M61 33v14M66 33v14" stroke="${DARK}" stroke-opacity=".25"/>
      <path d="M88 26h18v36H88z" fill="${CREAM}"/><path d="M85 22h24v5H85z" fill="${DARK}"/>${windows([91, 99], 31, 5, 5)}${windows([91, 99], 42, 5, 5)}`,
    ferry: () => `
      <path d="M72 14h11v18H72z" fill="#e8846f"/><path d="M72 14h11v5H72z" fill="${DARK}"/>
      <path d="M34 31h62v16H34z" fill="${CREAM}"/><path d="M20 46h86v16H20z" fill="${CREAM}"/><path d="M20 45h86v2H20zM34 30h62v2H34z" fill="${DARK}"/>
      ${windows([40, 50, 60, 70, 80], 36)}${windows([28, 39, 50, 61, 72, 83, 94], 51)}`,
    tanker: () => `
      <path d="M18 54a6 6 0 0 1 6-6h10a6 6 0 0 1 6 6v8H18zM42 54a6 6 0 0 1 6-6h10a6 6 0 0 1 6 6v8H42z" fill="#a9bac1"/>
      <path d="M20 46h58v2H20z" fill="${DARK}"/><path d="M78 36h24v26H78z" fill="${CREAM}"/><path d="M75 32h30v5H75z" fill="${DARK}"/>${windows([82, 92], 42)}`,
  };

  function look(entry) {
    if (entry.group !== 'dev') return { kind: 'tanker', ...APP_PAINT };
    const h = hash(entry.title);
    return { kind: KINDS[h % KINDS.length], ...PAINTS[(h >>> 8) % PAINTS.length] };
  }

  function draw(entry) {
    const { kind, hull, ink } = look(entry);
    return `<svg viewBox="0 0 120 100" width="120" height="100">${TOPS[kind]()}
      <path d="M3 58q5 4 12 4h98l-7 27q-2 7-10 7H30q-10 0-14-9z" fill="${hull}"/>
      <path d="M3 58q5 4 12 4h98l-1 4H11q-4-2-8-8z" fill="#fff" fill-opacity=".35"/>
      <path d="M17 89h89q-2 7-10 7H30q-9 0-13-7z" fill="#000" fill-opacity=".28"/>
      <text x="61" y="84" text-anchor="middle" font-size="21" fill="${ink}">${Number(entry.port)}</text></svg>`;
  }

  const api = { look, draw, KINDS };
  if (typeof module !== 'undefined') module.exports = api;
  else root.ships = api;
})(globalThis);
