/* 도구 모음 그림. 24×24 선 그림이고 class="a" 부분은 테마 색으로 그린다 */
(function () {
  'use strict';
  const I = {
    new: '<path d="M6 3h8l4 4v14H6zM14 3v4h4"/>',
    open: '<path d="M3 19V5h6l2 2h8v3"/><path class="a" d="M3 19l3-9h16l-3 9z"/>',
    save: '<path d="M4 4h13l3 3v13H4z"/><path class="a" d="M8 4v5h7V4M7 20v-7h10v7"/>',
    print: '<path d="M7 8V3h10v5M7 17H3V8h18v9h-4"/><path class="a" d="M7 14h10v7H7z"/>',
    install: '<path d="M4 15v5h16v-5"/><path class="a" d="M12 3v12M7 10l5 5 5-5"/>',
    undo: '<path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    redo: '<path d="m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    problem: '<path class="a" d="M4 5l2-1v6M4 10h4"/><path d="M12 6h8M12 10h8M4 15h16M4 19h11"/>',
    heading: '<path class="a" d="M3 6h7v7H3z"/><path d="M10 6h11v7H10M4 18h14"/>',
    group: '<path class="a" d="M6 5H4v6h2M12 5h2v6h-2M8 8h2"/><path d="M17 8h4M4 15h17M4 19h12"/>',
    concept: '<path d="M7 4h14v16H7"/><path class="a" d="M4 4v16M11 9h6"/><path d="M11 13h6M11 16h4"/>',
    text: '<path d="M4 5h16M4 9.5h16M4 14h16M4 18.5h9"/>',
    eq: '<path class="a" d="M3 13h3l3 7 4-16h8"/><path d="m14 11 5 6M19 11l-5 6"/>',
    chars: '<path class="a" d="M4 20h5.5v-2.6a7.5 7.5 0 1 1 5 0V20H20"/>',
    image: '<path d="M3 4h18v16H3z"/><path class="a" d="m3 17 5-6 4 5 3-3 6 6"/><circle cx="16" cy="8.5" r="1.5"/>',
    pen: '<path d="M4 20h16"/><path class="a" d="m5 16 1-4L16 3l3 3-10 9z"/>',
    box: '<path d="M3 5h18v14H3z"/><path class="a" d="M8 9h8M12 9v7"/>',
    table: '<path d="M3 5h18v14H3z"/><path class="a" d="M3 10h18M9 5v14M15 5v14M3 14.5h18"/>',
    line: '<path class="a" d="M5 19 19 5"/><circle cx="4" cy="20" r="1.5"/><circle cx="20" cy="4" r="1.5"/>',
    rect: '<path class="a" d="M3 6h18v12H3z"/>',
    ellipse: '<ellipse class="a" cx="12" cy="12" rx="9.5" ry="6.5"/>',
    up: '<path class="a" d="M12 20V5M6 11l6-6 6 6"/>',
    down: '<path class="a" d="M12 4v15M6 13l6 6 6-6"/>',
    copy: '<path d="M15 8V3H4v13h5"/><path class="a" d="M9 8h11v13H9z"/>',
    trash: '<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7"/>',
    front: '<path d="M14 9V4H4v10h5"/><path class="a f" d="M9 9h11v11H9z"/>',
    back: '<path class="a f" d="M4 4h10v10H4z"/><path class="w" d="M9 9h11v11H9z"/>',
    addpage: '<path d="M18 11V7l-4-4H5v18h7M14 3v4h4"/><path class="a" d="M18 14v8M14 18h8"/>',
    spec: '<path d="M4 3h16v18H4z"/><path class="a" d="M8 3v18M16 3v18M4 7h16M4 17h16"/>',
    theme: '<circle class="s" cx="12" cy="12" r="8.5"/>',
    left: '<path d="M4 6h16M4 12h10M4 18h13"/>',
    center: '<path d="M4 6h16M7 12h10M5.5 18h13"/>',
    right: '<path d="M4 6h16M10 12h10M7 18h13"/>',
    full: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  };
  const svg = (name) => {
    const t = document.createElement('template');
    t.innerHTML = `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${I[name]}</svg>`;
    return t.content.firstChild;
  };
  for (const e of document.querySelectorAll('[data-ic]')) e.prepend(svg(e.dataset.ic));
  window.Icons = { svg };
})();
