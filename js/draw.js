/* 문제에 넣을 그림을 그리는 창.
   그림은 도형 목록으로 저장하고(다시 고칠 때 쓴다), 지면에는 SVG 그림으로 넣는다.
   도형은 모두 점 목록 p를 가진다. 옮기기는 p 전체, 모양 바꾸기는 점 하나를 끄는 일이다 */
(function () {
  'use strict';
  const W = 480, H = 330, GRID = 10; // 그림판 너비 480이 지면 한 단의 너비에 해당한다
  const INK = '#1a1a1a';
  const LOOK = 2; // 그림 모양이 바뀌면 올린다. 저장된 그림을 열 때 새 모양으로 다시 그린다
  const TYPES = { seg: 2, poly: 3, circle: 2, ell: 2, dot: 1, ang: 3, text: 1, axes: 3 }; // 필요한 점의 수
  const esc = (s) => String(s).replace(/[\u0000-\u001F]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const f1 = (n) => Math.round(n * 100) / 100;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  /* ---------- 저장된 그림 검사 ---------- */
  function clean(list) {
    if (!Array.isArray(list)) return null;
    const num = (v, d, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
    const col = (v, d) => (/^#[0-9a-f]{6}$/i.test(v) ? v : d);
    const out = list.slice(0, 500).filter((o) => o && Object.hasOwn(TYPES, o.t) && Array.isArray(o.p) && o.p.length >= TYPES[o.t]).map((o) => {
      const n = {
        t: o.t, p: o.p.slice(0, o.t === 'poly' ? 60 : TYPES[o.t]).map((q) => [num(q && q[0], 0, -2000, 2000), num(q && q[1], 0, -2000, 2000)]),
        s: typeof o.s === 'string' ? o.s.slice(0, 200) : '', w: num(o.w, 1.6, 0.5, 10), d: o.d === true, c: col(o.c, INK), f: col(o.f, ''),
      };
      if (o.t === 'seg') n.a = [0, 1, 2].includes(o.a) ? o.a : 0;
      if (o.t === 'text') n.z = num(o.z, 18, 8, 60);
      if (o.t === 'axes') { n.u = num(o.u, 30, 5, 200); n.num = o.num === true; n.grid = o.grid === true; }
      return n;
    });
    return out.length ? out : null;
  }

  /* ---------- 식 계산 ---------- */
  const FN = { sin: Math.sin, cos: Math.cos, tan: Math.tan, sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp, ln: Math.log, log: Math.log10 };
  // 'x^2-2x+1' → 함수. 읽을 수 없으면 null
  function compile(src) {
    const T = src.toLowerCase().replace(/\s+/g, '').replace(/^(y|f\(x\))=/, '').replace(/−/g, '-').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/π/g, 'pi').replace(/√/g, 'sqrt')
      .match(/\d+\.?\d*|\.\d+|sin|cos|tan|sqrt|abs|exp|ln|log|pi|[xe]|[-+*/^()|]|./g);
    if (!T) return null;
    let i = 0, bars = 0;
    const need = (t) => { if (T[i++] !== t) throw 0; };
    const sum = () => {
      let a = mul();
      while (T[i] === '+' || T[i] === '-') { const op = T[i++], l = a, r = mul(); a = op === '+' ? (x) => l(x) + r(x) : (x) => l(x) - r(x); }
      return a;
    };
    const starts = (t) => t != null && (/^[\d.xe(]/.test(t) || t === 'pi' || Object.hasOwn(FN, t) || (t === '|' && !bars));
    const mul = () => {
      let a = sign();
      for (;;) {
        const l = a;
        if (T[i] === '*' || T[i] === '/') { const op = T[i++], r = sign(); a = op === '*' ? (x) => l(x) * r(x) : (x) => l(x) / r(x); } else if (starts(T[i])) { const r = pow(); a = (x) => l(x) * r(x); } else return a;
      }
    };
    const sign = () => {
      if (T[i] === '-') { i++; const a = sign(); return (x) => -a(x); }
      if (T[i] === '+') { i++; return sign(); }
      return pow();
    };
    const pow = () => {
      const a = atom();
      if (T[i] !== '^') return a;
      i++;
      const b = T[i] === '-' ? sign() : pow();
      return (x) => a(x) ** b(x);
    };
    const atom = () => {
      const t = T[i++];
      if (t == null) throw 0;
      if (/^[\d.]/.test(t)) { const n = parseFloat(t); return () => n; }
      if (t === 'x') return (x) => x;
      if (t === 'pi') return () => Math.PI;
      if (t === 'e') return () => Math.E;
      if (t === '(') { const b = bars; bars = 0; const a = sum(); bars = b; need(')'); return a; }
      if (t === '|') { bars++; const a = sum(); need('|'); bars--; return (x) => Math.abs(a(x)); }
      if (Object.hasOwn(FN, t)) { const a = T[i] === '(' ? atom() : pow(); return (x) => FN[t](a(x)); }
      throw 0;
    };
    try { const a = sum(); return i === T.length ? a : null; } catch (e) { return null; }
  }
  // '식 [0,3]' 여러 개를 ; 로 나눈 글 → [{ fn, lo, hi, src }]
  const graphs = (s) => s.split(';').filter((x) => x.trim()).map((x) => {
    const m = /^(.*?)\[\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*\]\s*$/.exec(x);
    return { src: x.trim(), fn: compile(m ? m[1] : x), lo: m ? +m[2] : -Infinity, hi: m ? +m[3] : Infinity };
  });

  /* ---------- 도형 → SVG ---------- */
  // 문제 속 수식과 같은 글꼴, 같은 모양. 영문자는 기울이고 숫자, 단위, 함수 이름은 바로 세운다. 점 이름(point)은 교과서처럼 모두 바로 세운다. ^ 와 _ 는 위첨자, 아래첨자
  const MAIN = "KaTeX_Main, 'Times New Roman', Batang, 'AppleMyungjo', serif", ITALIC = "KaTeX_Math, 'Times New Roman', serif";
  function label(s, x, y, z0, color, anchor, point) {
    const z = f1(z0 * 1.08); // 지면의 수식도 본문보다 이만큼 크다
    const parts = []; // { t, it, up, dy }
    for (const m of s.replace(/-/g, '−').replace(/ *([=<>≤≥≠]) */g, '$1').matchAll(/([\^_])(?:\{([^}]*)\}|(.))|([^\^_]+|[\^_])/gu)) {
      const up = !!m[1], dy = up ? (m[1] === '^' ? -0.4 : 0.2) * z : 0;
      for (const t of (m[2] ?? m[3] ?? m[4]).split(/(cm|mm|km|sin|cos|tan|log|ln|[a-zA-Zα-ω]|[+−×÷=<>≤≥≠])/)) if (t) parts.push({ t, up, dy, it: !point && /^[a-zA-Zα-ω]$/.test(t) });
    }
    let back = 0, space = 0;
    const body = parts.map((q, i) => {
      // 두 항 사이의 연산 기호는 양옆을 띄운다. 맨 앞의 음수 부호나 첨자 안은 붙인다
      const prev = parts[i - 1], op = !q.up && /^[+−×÷=<>≤≥≠]$/.test(q.t) && prev && parts[i + 1] && !/[(,=<>≤≥≠+−×÷]\s*$/.test(prev.up ? 'a' : prev.t);
      const dx = (op && !/\s$/.test(prev.t) ? 0.24 : 0) + (q.t.startsWith(' ') ? 0 : space);
      space = op ? 0.24 : 0;
      const out = `<tspan${dx ? ` dx="${f1(dx * z)}"` : ''}${q.dy !== back ? ` dy="${f1(q.dy - back)}"` : ''}${q.it ? ` font-family="${ITALIC}" font-style="italic"` : ''}${q.up ? ` font-size="${f1(z * 0.7)}"` : ''}>${esc(q.t)}</tspan>`;
      back = q.dy;
      return out;
    }).join('');
    return `<text x="${f1(x)}" y="${f1(y + z0 * 0.34)}" font-size="${z}" fill="${color}" text-anchor="${anchor || 'middle'}" font-family="${MAIN}" xml:space="preserve">${body}</text>`;
  }
  // 도형 목록 → 지면에 넣을 그림 주소. 글꼴은 쓰는 것만 담는다
  function imageOf(shapes, box, w, ht) {
    const inner = shapes.map(svgOf).join(''), F = window.MathFonts;
    const face = (name, key, st) => `@font-face{font-family:KaTeX_${name};font-style:${st};src:url(data:font/woff2;base64,${F[key]}) format("woff2")}`;
    const css = (inner.includes('<text') ? face('Main', 'Main', 'normal') : '') + (inner.includes('KaTeX_Math') ? face('Math', 'Math', 'italic') : '');
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" data-v="${LOOK}" width="${w}" height="${ht}" viewBox="${box}">${css ? `<style>${css}</style>` : ''}${inner}</svg>`);
  }
  // 예전 모양으로 저장된 그림을 같은 자리, 같은 크기로 다시 그린다
  function refresh(im) {
    if (!im.src.startsWith('data:image/svg+xml') || im.src.includes(encodeURIComponent(`data-v="${LOOK}"`))) return im.src;
    let box;
    try { box = / viewBox="([-\d. ]+)"/.exec(decodeURIComponent(im.src))?.[1]; } catch (e) { /* 그대로 둔다 */ }
    return box ? imageOf(im.draw, box, im.w, im.h) : im.src;
  }
  function arrow(from, to, w, c) {
    const L = dist(from, to) || 1, ux = (to[0] - from[0]) / L, uy = (to[1] - from[1]) / L, a = 6 + w * 2.2, b = a * 0.38;
    const q = [to[0] - ux * a, to[1] - uy * a];
    return `<path d="M${f1(to[0])} ${f1(to[1])}L${f1(q[0] - uy * b)} ${f1(q[1] + ux * b)}L${f1(q[0] + uy * b)} ${f1(q[1] - ux * b)}Z" fill="${c}"/>`;
  }
  const names = (s) => (/[,\s]/.test(s.trim()) ? s.trim().split(/[,\s]+/) : s.trim().match(/.['′]?/gu) || []);

  function svgOf(o) {
    const { t, p, s, w, c } = o;
    const pen = `stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"${o.d ? ` stroke-dasharray="${f1(w * 3.2)} ${f1(w * 2.8)}"` : ''}`;
    const fill = `fill="${o.f || 'none'}"`;
    if (t === 'seg') {
      const [a, b] = p, L = dist(a, b) || 1;
      let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
      if (ny > 0 || (!ny && nx < 0)) { nx = -nx; ny = -ny; } // 글자는 선분의 위쪽(세로선은 오른쪽)
      const gap = 13 + Math.abs(nx) * s.length * 3;
      return `<path d="M${a}L${b}" fill="none" ${pen}/>${o.a ? arrow(a, b, w, c) : ''}${o.a === 2 ? arrow(b, a, w, c) : ''}${s ? label(s, (a[0] + b[0]) / 2 + nx * gap, (a[1] + b[1]) / 2 + ny * gap, 18, c) : ''}`;
    }
    if (t === 'poly') {
      const m = [0, 1].map((k) => p.reduce((n, q) => n + q[k], 0) / p.length);
      return `<path d="M${p.join('L')}Z" ${fill} ${pen}/>` + names(s).slice(0, p.length).map((n, i) => { const L = dist(p[i], m) || 1; return label(n, p[i][0] + (p[i][0] - m[0]) / L * 15, p[i][1] + (p[i][1] - m[1]) / L * 15, 18, c, '', true); }).join('');
    }
    if (t === 'circle') return `<circle cx="${p[0][0]}" cy="${p[0][1]}" r="${f1(dist(p[0], p[1]))}" ${fill} ${pen}/>${s ? `<circle cx="${p[0][0]}" cy="${p[0][1]}" r="2.6" fill="${c}"/>` + label(s, p[0][0] - 11, p[0][1] + 11, 18, c, '', true) : ''}`;
    if (t === 'ell') return `<ellipse cx="${(p[0][0] + p[1][0]) / 2}" cy="${(p[0][1] + p[1][1]) / 2}" rx="${Math.abs(p[0][0] - p[1][0]) / 2}" ry="${Math.abs(p[0][1] - p[1][1]) / 2}" ${fill} ${pen}/>`;
    if (t === 'dot') return `<circle cx="${p[0][0]}" cy="${p[0][1]}" r="${f1(1.6 + w)}" fill="${c}"/>${s ? label(s, p[0][0] + 11, p[0][1] - 12, 18, c, '', true) : ''}`;
    if (t === 'text') return label(s, p[0][0], p[0][1], o.z, c);
    if (t === 'ang') {
      const [a, v, b] = p, A = Math.atan2(a[1] - v[1], a[0] - v[0]);
      let D = Math.atan2(b[1] - v[1], b[0] - v[0]) - A;
      if (D > Math.PI) D -= 2 * Math.PI; if (D < -Math.PI) D += 2 * Math.PI;
      const r = Math.min(24, dist(a, v) * 0.6, dist(b, v) * 0.6), at = (k, R) => [f1(v[0] + Math.cos(k) * R), f1(v[1] + Math.sin(k) * R)];
      if (Math.abs(Math.abs(D) - Math.PI / 2) < 0.02) { const q = r * 0.55; return `<path d="M${at(A, q)}L${at(A + D / 2, q * Math.SQRT2)}L${at(A + D, q)}" fill="none" ${pen}/>`; }
      const l = at(A + D / 2, r + 15 + s.length * 1.5);
      return `<path d="M${at(A, r)}A${f1(r)} ${f1(r)} 0 0 ${D > 0 ? 1 : 0} ${at(A + D, r)}${o.f ? `L${v}Z` : ''}" ${fill} ${pen}/>${s ? label(s, l[0], l[1], 16, c) : ''}`;
    }
    // 좌표평면
    const x0 = Math.min(p[0][0], p[1][0]), x1 = Math.max(p[0][0], p[1][0]), y0 = Math.min(p[0][1], p[1][1]), y1 = Math.max(p[0][1], p[1][1]);
    const [ox, oy] = [Math.min(x1, Math.max(x0, p[2][0])), Math.min(y1, Math.max(y0, p[2][1]))], u = o.u;
    let g = '';
    const ticks = (lo, hi, from, fn) => { for (let k = Math.ceil((lo - from) / u); k * u + from < hi - 8; k++) if (k * u + from > lo + 4) fn(k, k * u + from); };
    if (o.grid) {
      ticks(x0, x1, ox, (k, x) => { g += `<path d="M${f1(x)} ${y0}V${y1}" stroke="#d5d9de" stroke-width=".7"/>`; });
      ticks(y0, y1, oy, (k, y) => { g += `<path d="M${x0} ${f1(y)}H${x1}" stroke="#d5d9de" stroke-width=".7"/>`; });
    }
    g += `<path d="M${x0} ${oy}H${x1}M${ox} ${y1}V${y0}" stroke="${INK}" stroke-width="1.2" fill="none"/>` + arrow([x0, oy], [x1, oy], 1, INK) + arrow([ox, y1], [ox, y0], 1, INK)
      + label('x', x1 - 4, oy + 13, 17, INK) + label('y', ox - 12, y0 + 5, 17, INK) + label('O', ox - 10, oy + 12, 16, INK, '', true);
    if (o.num) {
      ticks(x0, x1 - 6, ox, (k, x) => { if (k) g += `<path d="M${f1(x)} ${oy - 2.5}v5" stroke="${INK}"/>` + label(String(k).replace('-', '−'), x, oy + 12, 12, INK); });
      ticks(y0 + 6, y1, oy, (k, y) => { if (k) g += `<path d="M${ox - 2.5} ${f1(y)}h5" stroke="${INK}"/>` + label(String(-k).replace('-', '−'), ox - 6, y, 12, INK, 'end'); });
    }
    let line = '';
    for (const { fn, lo, hi } of graphs(s)) {
      if (!fn) continue;
      let on = false, last = 0;
      for (let k = 0, n = (x1 - x0) * 2; k <= n; k++) {
        const x = x0 + k / 2, X = (x - ox) / u, y = X >= lo - 1e-9 && X <= hi + 1e-9 ? oy - fn(X) * u : NaN;
        if (!Number.isFinite(y) || (on && Math.abs(y - last) > (y1 - y0) * 1.5)) { on = false; if (!Number.isFinite(y)) continue; }
        line += `${on ? 'L' : 'M'}${f1(x - x0)} ${f1(Math.min(y1 + 9, Math.max(y0 - 9, y)) - y0)}`;
        on = true; last = y;
      }
    }
    if (line) g += `<svg x="${x0}" y="${y0}" width="${f1(x1 - x0)}" height="${f1(y1 - y0)}" overflow="hidden"><path d="${line}" fill="none" ${pen}/></svg>`;
    return g;
  }

  /* ---------- 창 ---------- */
  const TOOLS = [
    ['sel', '선택', '<path class="a" d="M6 3l12 9-6 1 3 7-3 1-3-7-3 4z"/>'],
    ['seg', '선분', '<path class="a" d="M5 19 19 5"/><circle cx="4.5" cy="19.5" r="1.5"/><circle cx="19.5" cy="4.5" r="1.5"/>'],
    ['arr', '화살표', '<path class="a" d="M4 20 19 5M11 5h8v8"/>'],
    ['tri', '삼각형', '<path class="a" d="M4 19h16L10 5z"/>'],
    ['rect', '사각형', '<path class="a" d="M3 6h18v12H3z"/>'],
    ['poly', '다각형', '<path class="a" d="M12 3l9 7-4 10H7L3 10z"/>'],
    ['circle', '원', '<circle class="a" cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r=".8"/>'],
    ['ell', '타원', '<ellipse class="a" cx="12" cy="12" rx="9.5" ry="6"/>'],
    ['dot', '점', '<circle class="s" cx="10" cy="14" r="2.5"/><path d="M15 9l2-5 2 5M15.7 7.5h2.6"/>'],
    ['ang', '각', '<path d="M20 19H4L15 5"/><path class="a" d="M12 19a8 8 0 0 0-3-6"/>'],
    ['text', '글자', '<path class="a" d="M5 6V4h14v2M12 4v16M9 20h6"/>'],
    ['axes', '좌표평면', '<path d="M3 16h18M7 21V3"/><path class="a" d="M8 6c2 12 7 12 11-1"/>'],
  ];
  const HINT = {
    sel: '도형을 끌어 옮기고, 네모 손잡이를 끌어 모양을 바꿉니다. Delete로 지웁니다.', seg: '끌어서 그립니다. Shift를 누르면 수평, 수직, 45°로 맞춥니다.', arr: '끌어서 그립니다.',
    tri: '꼭짓점 세 곳을 차례로 누릅니다.', rect: '끌어서 그립니다.', poly: '꼭짓점을 차례로 누르고, 첫 점을 다시 누르거나 Enter로 마칩니다.', circle: '중심에서 바깥으로 끕니다.', ell: '끌어서 그립니다.',
    dot: '점을 찍을 곳을 누릅니다.', ang: '한 변 위의 점, 꼭짓점, 다른 변 위의 점을 차례로 누릅니다. 90°면 직각 표시가 됩니다.', text: '글자를 넣을 곳을 누르고 아래 칸에 입력합니다. x^2, a_1처럼 쓸 수 있습니다.', axes: '끌어서 그린 뒤 아래 칸에 함수 식을 입력합니다.',
  };
  const NAME = { seg: ['길이나 이름', '예) 5 cm'], poly: ['꼭짓점 이름', '예) ABC'], circle: ['중심 이름', '예) O'], dot: ['점 이름', '예) A'], ang: ['각도', '예) 60°'], text: ['글자', '예) x^2'], axes: ['함수 식', '예) x^2-2 ; 2x+1 [0,3]'] };

  /* dlg: 쓸 dialog, draw: 고칠 그림(없으면 새로), done({ src, w, h, draw }) */
  function open({ dlg, draw, done }) {
    const h = window.Render.h;
    let shapes = draw ? JSON.parse(JSON.stringify(draw)) : [];
    let tool = draw ? 'sel' : 'seg', cur = -1, pts = null, mouse = null, snap = true, past = [], future = [], lastKey = '';
    const style = { w: 1.6, d: false, c: INK, f: '' };
    const first = JSON.stringify(shapes);

    const root = h('div', 'draw');
    root.tabIndex = -1;
    root.innerHTML = `<h2>그림 만들기</h2><div class="dr-tools" role="toolbar" aria-label="도형"></div>
      <p class="hint" role="status"></p>
      <svg class="dr-board" viewBox="0 0 ${W} ${H}" aria-label="그림판"><g class="dr-grid"></g><g class="dr-body"></g><g class="dr-over"></g></svg>
      <div class="dr-props"></div>
      <div class="end"><label class="check"><input type="checkbox" checked>격자에 맞춤</label><button data-k="undo" title="Ctrl+Z">실행 취소</button><button data-k="redo" title="Ctrl+Y">다시 실행</button><button data-k="del" title="Delete">지우기</button><span></span><button data-k="no">취소</button><button data-k="ok" class="primary">문제에 넣기</button></div>`;
    const q = (s) => root.querySelector(s);
    const board = q('.dr-board'), body = q('.dr-body'), over = q('.dr-over'), props = q('.dr-props');
    let lines = '';
    for (let x = 0; x <= W; x += GRID) lines += `<path d="M${x} 0V${H}"${x % 50 ? '' : ' class="m"'}/>`;
    for (let y = 0; y <= H; y += GRID) lines += `<path d="M0 ${y}H${W}"${y % 50 ? '' : ' class="m"'}/>`;
    q('.dr-grid').innerHTML = lines;
    for (const [k, name, ico] of TOOLS) {
      const b = h('button', '', name);
      b.type = 'button'; b.dataset.tool = k;
      b.insertAdjacentHTML('afterbegin', `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ico}</svg>`);
      b.addEventListener('click', () => { tool = k; pts = null; if (k !== 'sel') cur = -1; paint(); fields(); });
      q('.dr-tools').append(b);
    }

    const save = (key) => { if (!key || key !== lastKey) { past.push(JSON.stringify(shapes)); future = []; } lastKey = key || ''; };
    const travel = (a, b) => { if (!a.length) return; b.push(JSON.stringify(shapes)); shapes = JSON.parse(a.pop()); cur = -1; pts = null; lastKey = ''; paint(); fields(); };
    const remove = () => { if (!shapes[cur]) return; save(); shapes.splice(cur, 1); cur = -1; paint(); fields(); };

    // 지금 그리는 중인 도형
    function draft() {
      if (!pts) return null;
      const p = mouse && pts.length < 60 ? [...pts, mouse] : pts;
      if (tool === 'tri' || tool === 'poly') return p.length > 2 ? make('poly', p) : make('seg', [p[0], p[1] || p[0]]);
      if (tool === 'ang') return p.length > 2 ? make('ang', p.slice(0, 3)) : make('seg', [p[0], p[1] || p[0]]);
      return p.length > 1 ? fromDrag(p[0], p[p.length - 1]) : null;
    }
    const make = (t, p, more) => ({ t, p: p.map((a) => [...a]), s: '', ...style, ...(/^(seg|dot|text)$/.test(t) ? { f: '' } : {}), ...more });
    function fromDrag(a, b) {
      if (tool === 'seg') return make('seg', [a, b], { a: 0 });
      if (tool === 'arr') return make('seg', [a, b], { a: 1 });
      if (tool === 'rect') return make('poly', [a, [b[0], a[1]], b, [a[0], b[1]]]);
      if (tool === 'axes') return make('axes', [a, b, [Math.round((a[0] + b[0]) / 2 / GRID) * GRID, Math.round((a[1] + b[1]) / 2 / GRID) * GRID]], { u: 30, num: false, grid: false, f: '' });
      return make(tool, [a, b]);
    }
    function put(o) { save(); shapes.push(o); cur = shapes.length - 1; pts = null; paint(); fields(); }

    function paint() {
      const d = draft();
      body.innerHTML = shapes.map((o, i) => `<g data-i="${i}">${svgOf(o)}</g>`).join('') + (d ? `<g opacity=".55">${svgOf(d)}</g>` : '');
      let g = '';
      const o = shapes[cur];
      if (o) {
        const b = body.children[cur].getBBox();
        g += `<rect class="sel" x="${b.x - 5}" y="${b.y - 5}" width="${b.width + 10}" height="${b.height + 10}"/>`;
        if (tool === 'sel') g += o.p.map((a, i) => `<rect class="knob" data-k="${i}" x="${a[0] - 4.5}" y="${a[1] - 4.5}" width="9" height="9"/>`).join('');
      }
      if (pts) g += pts.map((a) => `<circle class="pt" cx="${a[0]}" cy="${a[1]}" r="3.5"/>`).join('');
      over.innerHTML = g;
      board.classList.toggle('pick', tool === 'sel');
      for (const b of q('.dr-tools').children) b.setAttribute('aria-pressed', b.dataset.tool === tool);
      q('.hint').textContent = HINT[tool];
      q('[data-k=undo]').disabled = !past.length; q('[data-k=redo]').disabled = !future.length;
      q('.end [data-k=del]').disabled = !o; q('[data-k=ok]').disabled = !shapes.length;
    }

    /* 고른 도형의 설정. 고른 것이 없으면 다음에 그릴 도형의 모양 */
    function fields() {
      const o = shapes[cur], v = o || style;
      const set = (k, x) => { if (o) { save(cur + k); o[k] = x; } if (k in style) style[k] = x; paint(); };
      const wrap = (name, e) => { const l = h('label', 'f'); l.append(h('span', '', name), e); return l; };
      const pick = (name, k, opts, val, conv) => { const e = h('select'); for (const [a, t] of opts) e.append(new Option(t, a)); e.value = String(val); e.addEventListener('input', () => set(k, conv(e.value))); return wrap(name, e); };
      const box = (name, on, fn) => { const l = h('label', 'check'), e = h('input'); e.type = 'checkbox'; e.checked = on; e.addEventListener('change', () => fn(e.checked)); l.append(e, name); return l; };
      const colr = (name, k, val) => { const e = h('input'); e.type = 'color'; e.value = val; e.addEventListener('input', () => set(k, e.value)); return wrap(name, e); };
      const out = [];
      if (o && NAME[o.t]) {
        const e = h('input'); e.type = 'text'; e.value = o.s; e.placeholder = NAME[o.t][1]; e.className = 'dr-name'; e.maxLength = 200;
        const bad = () => e.classList.toggle('bad', o.t === 'axes' && graphs(o.s).some((x) => !x.fn));
        e.addEventListener('input', () => { set('s', e.value); bad(); });
        bad();
        out.push(wrap(NAME[o.t][0], e));
      }
      if (o?.t === 'text') out.push(pick('크기', 'z', [[14, '작게'], [18, '보통'], [24, '크게']], o.z, Number));
      if (o?.t === 'axes') {
        const e = h('input'); e.type = 'number'; e.min = 5; e.max = 200; e.step = 5; e.value = o.u;
        e.addEventListener('input', () => { if (+e.value >= 5 && +e.value <= 200) set('u', +e.value); });
        out.push(wrap('한 칸 크기', e), box('눈금 숫자', o.num, (x) => set('num', x)), box('모눈', o.grid, (x) => set('grid', x)));
      }
      if (o?.t === 'seg') out.push(pick('화살표', 'a', [[0, '없음'], [1, '한쪽'], [2, '양쪽']], o.a, Number));
      if (o?.t !== 'text') out.push(pick('굵기', 'w', [[1, '가늘게'], [1.6, '보통'], [2.8, '굵게']], v.w, Number));
      if (!o || !/^(text|dot)$/.test(o.t)) out.push(pick('선', 'd', [['', '실선'], ['1', '점선']], v.d ? '1' : '', Boolean));
      out.push(colr('색', 'c', v.c));
      if (!o || /^(poly|circle|ell|ang)$/.test(o.t)) {
        out.push(box('채우기', !!v.f, (x) => { set('f', x ? '#dddddd' : ''); fields(); }));
        if (v.f) out.push(colr('채울 색', 'f', v.f));
      }
      props.replaceChildren(...out);
    }

    // 화면 위치 → 그림판 위치. 가까운 점이 있으면 그 점에, 없으면 격자에 맞춘다
    function at(e, from, skip) {
      const m = board.getScreenCTM().inverse(), r = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
      let a = [Math.min(W, Math.max(0, r.x)), Math.min(H, Math.max(0, r.y))];
      if (e.shiftKey && from) {
        const k = Math.round(Math.atan2(a[1] - from[1], a[0] - from[0]) / (Math.PI / 4)) * Math.PI / 4, L = dist(a, from);
        return [f1(from[0] + Math.cos(k) * L), f1(from[1] + Math.sin(k) * L)];
      }
      if (!snap) return a.map(f1);
      let best = null, d = 7;
      const cand = [...shapes.flatMap((o, i) => (i === skip || o.t === 'text' ? [] : o.p)), ...(pts || [])];
      for (const c of cand) if (dist(c, a) < d) { d = dist(c, a); best = c; }
      return best ? [...best] : a.map((n) => Math.round(n / GRID) * GRID);
    }

    let drag = null;
    board.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      root.focus({ preventScroll: true }); // Ctrl+Z, Delete를 받을 수 있게
      if (tool === 'sel') {
        const k = e.target.dataset?.k;
        const i = k != null ? cur : +(e.target.closest('[data-i]')?.dataset.i ?? -1);
        if (i !== cur) { cur = i; lastKey = ''; paint(); fields(); }
        if (i < 0) return;
        drag = { k: k != null ? +k : -1, from: at(e, null, i), p0: shapes[i].p.map((a) => [...a]), before: JSON.stringify(shapes) };
        board.setPointerCapture(e.pointerId);
        return;
      }
      const a = at(e, pts?.[pts.length - 1]);
      if (tool === 'dot') { const used = new Set(shapes.flatMap((o) => names(o.s))); put(make('dot', [a], { s: [...'ABCDEFGHIJKLMN'].find((c) => !used.has(c)) || '' })); return; }
      if (tool === 'text') { put(make('text', [a], { s: '글자', z: 18 })); const n = props.querySelector('.dr-name'); n.focus(); n.select(); return; }
      if (/^(tri|poly|ang)$/.test(tool)) {
        if (tool === 'poly' && pts?.length > 2 && dist(a, pts[0]) < 7) { put(make('poly', pts)); return; }
        if (pts?.length && dist(a, pts[pts.length - 1]) < 2) return;
        pts = [...(pts || []), a]; mouse = null;
        if (tool !== 'poly' && pts.length === 3) put(make(tool === 'ang' ? 'ang' : 'poly', pts, tool === 'ang' ? { w: 1 } : {})); else paint();
        return;
      }
      pts = [a]; mouse = a;
      board.setPointerCapture(e.pointerId);
      drag = { draw: true };
    });
    board.addEventListener('pointermove', (e) => {
      if (drag && !drag.draw) {
        const o = shapes[cur], a = at(e, drag.k >= 0 ? drag.p0[(drag.k + 1) % drag.p0.length] : null, cur);
        if (drag.k >= 0) o.p[drag.k] = a;
        else o.p = drag.p0.map((c) => [f1(c[0] + a[0] - drag.from[0]), f1(c[1] + a[1] - drag.from[1])]);
        paint();
      } else if (pts) { mouse = at(e, pts[pts.length - 1]); paint(); }
    });
    const up = (e) => {
      if (!drag) return;
      const d = drag; drag = null;
      if (d.draw) {
        const a = pts[0];
        let b = e.type === 'pointerup' ? at(e, a) : null;
        if (!b) { pts = null; paint(); return; }
        // 누르기만 했으면 알맞은 크기로 놓는다
        if (dist(a, b) < 5) b = tool === 'axes' ? [Math.min(W, a[0] + 240), Math.min(H, a[1] + 200)] : tool === 'circle' ? [a[0] + 60, a[1]] : [a[0] + 100, a[1] + (/^(seg|arr)$/.test(tool) ? 0 : 60)];
        put(fromDrag(a, b));
      } else if (JSON.stringify(shapes) !== d.before) { past.push(d.before); future = []; lastKey = ''; paint(); }
    };
    board.addEventListener('pointerup', up);
    board.addEventListener('pointercancel', up);
    q('.end input').addEventListener('change', (e) => { snap = e.target.checked; });

    root.addEventListener('keydown', (e) => {
      const typing = e.target.matches('input[type=text], input[type=number]'), k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !typing && (k === 'z' || k === 'y')) { e.preventDefault(); if (k === 'y' || e.shiftKey) travel(future, past); else travel(past, future); } else if ((e.ctrlKey || e.metaKey) && k === 's') e.preventDefault();
      else if (k === 'delete' && !typing) { e.preventDefault(); remove(); } else if (k === 'enter' && tool === 'poly' && pts?.length > 2 && !typing) { e.preventDefault(); put(make('poly', pts)); }
    });
    const close = () => { dlg.close(); };
    const quit = () => { if (JSON.stringify(shapes) === first || confirm('그리던 그림을 버리고 닫을까요?')) close(); };
    const onCancel = (e) => { e.preventDefault(); if (pts) { pts = null; drag = null; paint(); } else quit(); };
    dlg.addEventListener('cancel', onCancel);
    dlg.addEventListener('close', () => { dlg.removeEventListener('cancel', onCancel); dlg.classList.remove('wide'); dlg.replaceChildren(); }, { once: true });
    q('.end').addEventListener('click', (e) => {
      const k = e.target.dataset?.k;
      if (k === 'undo') travel(past, future);
      else if (k === 'redo') travel(future, past);
      else if (k === 'del') remove();
      else if (k === 'no') quit();
      else if (k === 'ok') {
        pts = null; cur = -1; paint();
        const b = body.getBBox(), pad = 4, w = Math.ceil(b.width + pad * 2), ht = Math.ceil(b.height + pad * 2);
        const list = clean(shapes);
        const out = { src: imageOf(list, `${f1(b.x - pad)} ${f1(b.y - pad)} ${w} ${ht}`, w, ht), w, h: ht, draw: list };
        close();
        done(out);
      }
    });
    for (const b of root.querySelectorAll('button')) b.type = 'button';
    dlg.classList.add('wide');
    dlg.replaceChildren(root);
    dlg.showModal();
    q(`[data-tool=${tool}]`).focus();
    paint(); fields();
    // 수식이 없는 문제집이면 글꼴을 아직 받지 않았을 수 있다
    Promise.all([document.fonts.load('16px KaTeX_Main'), document.fonts.load('italic 16px KaTeX_Math')]).then(() => { if (dlg.contains(root) && !drag) paint(); }, () => {});
  }

  window.Draw = { open, clean, refresh, compile, WIDTH: W };
})();
