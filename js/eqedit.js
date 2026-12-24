/* 수식 편집기 창. 배치와 단축키는 한글의 수식 편집기를 따른다
   본 제품은 한글과컴퓨터의 한글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다. */
(function () {
  'use strict';
  const { h } = window.Render;
  const Rich = window.Rich, HwpEq = window.HwpEq;

  /* ---------- 아이콘 (직접 그린 것) ---------- */
  // b: 파란 빈 칸, 나머지는 회색 선이나 글자
  const svg = (inner) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">${inner}</svg>`;
  const b = (x, y, w, ht) => `<rect class="b" x="${x}" y="${y}" width="${w}" height="${ht}"/>`;
  const g = (x, y, w, ht) => `<rect class="g" x="${x}" y="${y}" width="${w}" height="${ht}"/>`;
  const p = (d, c) => `<path class="${c || 'g'}" d="${d}"/>`;
  const t = (s, x, y, z, c) => `<text class="${c || 't'}" x="${x}" y="${y}" font-size="${z}">${s}</text>`;
  const ICON = {
    script: t('A', 3, 18, 16) + t('1', 15, 21, 10, 'tb'), deco: t('A', 6, 21, 16) + p('M4 4h14m-3-2.500 3 2.500-3 2.500', 'b'),
    frac: b(8, 2.5, 8, 6) + p('M3 12h18') + b(8, 15.5, 8, 6), root: p('M2 12l3-1 3 9 4-16h10') + b(13, 9, 8, 9),
    sum: t('Σ', 5, 19, 19), int: t('∫', 2, 19, 19) + b(13, 9, 8, 9), lim: t('lim', 1, 17, 14),
    ladder: b(2, 9, 5, 6) + p('M9 7v11h13') + b(11, 9, 4, 6) + b(17, 9, 4, 6), longdiv: b(2, 9, 5, 6) + p('M9 18c2-3 2-8 0-11h13') + b(12, 10, 8, 6),
    sladder: t('2', 1, 16, 12) + p('M9 7v11h13') + b(11, 9, 4, 6) + b(17, 9, 4, 6),
    rel: b(8, 1.5, 8, 5) + p('M2 12h20M5 9l-3 3 3 3M19 9l3 3-3 3') + b(8, 17, 8, 5), paren: p('M6 4c-4 5-4 11 0 16M18 4c4 5 4 11 0 16', 'b') + g(9, 8, 6, 8),
    cases: p('M6 3c-3 0-1 8-4 9 3 1 1 9 4 9', 'b') + g(9, 4, 5, 6) + g(16, 4, 5, 6) + g(9, 14, 5, 6) + g(16, 14, 5, 6), pile: g(5, 5, 14, 5) + g(5, 14, 14, 5),
    matrix: [3, 10, 17].map((x) => [4, 10, 16].map((y) => g(x, y, 4, 3.5)).join('')).join(''), amp: t('&amp;', 4, 19, 18), enter: p('M20 5v8H5m4-4-4 4 4 4', 'b'),
    prev: p('M21 12H4m6-6-6 6 6 6', 'b'), next: p('M3 12h17m-6-6 6 6-6 6', 'b'), convert: g(2, 4, 12, 12) + p('M18 9a6 6 0 1 1-7 8m0 4v-4h4'), exit: p('M8 8V3h13v18H8v-5M2 12h12m-4-4 4 4-4 4'),
    mine: g(2, 3, 12, 12) + `<circle class="gr" cx="17" cy="14" r="2.500"/>` + p('M12 22c0-6 10-6 10 0z', 'gr'),
    char: p('M2 12h7', 'd') + t('a', 11, 16, 14), line: t('a', 2, 9, 11) + p('M10 7h12', 'd') + t('a', 2, 21, 11) + p('M10 18h12', 'd'),
    color: t('가', 4, 14, 14, 'tr') + `<rect class="ink" x="3" y="18" width="18" height="4"/>`,
  };
  const TEXT_ICON = { upper: 'Λ', lower: 'λ', greek: 'ℵ', set: '≤', op: '±', arrow: '⇔', etc: 'Δ' };

  /* ---------- 도구 모음 ---------- */
  // [아이콘, 이름, 단축키, 누르면 넣을 것, 펼침 목록]. {} 는 채울 칸
  const BAR1 = [
    ['script', '첨자', 'Shift+6', '^{}', [['x^{}', '위 첨자'], ['x_{}', '아래 첨자'], ['x_{} ^{}', '위아래'], ['x lsup {}', '왼쪽 위'], ['x lsub {}', '왼쪽 아래']]],
    ['deco', '장식 기호', 'Ctrl+D', null, ['vec {}', 'bar {}', 'hat {}', 'arch {}', 'dot {}', 'ddot {}', 'tilde {}', 'check {}', 'acute {}', 'grave {}', 'dyad {}', 'under {}', 'box {}']],
    ['frac', '분수', 'Ctrl+O', '{} over {}'],
    ['root', '근호', 'Ctrl+R', 'sqrt {}'],
    ['sum', '합 기호', 'Ctrl+S', 'sum _{} ^{}', ['sum', 'sum _{}', 'sum _{} ^{}', 'prod', 'prod _{}', 'prod _{} ^{}', 'union _{} ^{}', 'inter _{} ^{}', 'coprod']],
    ['int', '적분', 'Ctrl+I', 'int _{} ^{}', ['int', 'int _{} ^{}', 'dint', 'dint _{}', 'tint', 'tint _{}', 'oint', 'oint _{}', 'odint']],
    ['lim', '극한', 'Ctrl+L', 'lim _{}', ['lim _{}', 'Lim _{}', 'lim _{{} -> {}}', 'lim _{{} -> inf}']],
    '|',
    ['ladder', '최소공배수/최대공약수', '', 'LADDER {2&12&28#2&6&14#3&7&}'],
    ['longdiv', '나눗셈', '', 'LONGDIV {6}{422}{2532#24#13#12#12#12#0}'],
    ['sladder', '10진수를 2진수로', '', 'SLADDER {2&12&#2&6&0#2&3&0#1&1&}'],
    '|',
    ['rel', '상호 관계', 'Ctrl+E', null, ['rel -> {} {}', 'rel larrow {} {}', 'rel <-> {} {}', 'rel RARROW {} {}', 'buildrel -> {}', 'buildrel larrow {}', 'buildrel <-> {}', 'rel = {} {}']],
    ['paren', '괄호', 'Ctrl+9', null, ['left ( {} right )', 'left { {} right }', 'left [ {} right ]', 'left | {} right |', 'left < {} right >', 'left lfloor {} right rfloor', 'left lceil {} right rceil', 'left { {} right .']],
    ['cases', '경우', 'Ctrl+0', 'cases{{} # {}}'],
    ['pile', '세로 쌓기', 'Ctrl+P', 'pile{{} # {}}'],
    ['matrix', '행렬', 'Ctrl+M', 'matrix{{} & {} # {} & {}}', ['matrix{{} & {} # {} & {}}', 'pmatrix{{} & {} # {} & {}}', 'bmatrix{{} & {} # {} & {}}', 'dmatrix{{} & {} # {} & {}}', 'pmatrix{{} & {}}', 'pmatrix{{} # {}}', 'pmatrix{{} & {} & {} # {} & {} & {} # {} & {} & {}}']],
    '|', ['amp', '줄 맞춤', '&', '&'], ['enter', '줄 바꿈', 'Enter', '#'],
    '|', ['prev', '이전 항목', 'Shift+Tab', 'cmd:prev'], ['next', '다음 항목', 'Tab', 'cmd:next'],
    '|', ['convert', 'MathML, LaTeX', '', 'cmd:convert'],
    '|', ['exit', '넣기', 'Shift+Esc', 'cmd:insert'],
  ];
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const words = (s) => s.split(' ');
  const BAR2 = [
    ['upper', '그리스 대문자', HwpEq.GREEK.map(cap)],
    ['lower', '그리스 소문자', HwpEq.GREEK],
    ['greek', '그리스 기호', words('ALEPH HBAR IMATH JMATH OHM ELL WP IMAG ANGSTROM vartheta varpi varsigma varupsilon varphi varepsilon')],
    ['set', '합, 집합 기호', words('le ge << >> LLL >>> in notin OWNS SUBSET SUPSET SUBSETEQ SUPSETEQ SMALLUNION SMALLINTER SQCAP SQCUP SQSUBSET SQSUPSET SQSUBSETEQ SQSUPSETEQ OPLUS OMINUS OTIMES ODOT OSLASH VEE WEDGE UPLUS PREC SUCC COPROD')],
    ['op', '연산, 논리 기호', words('+- -+ times DIV CIRC BULLET DEG AST STAR BIGCIRC EMPTYSET THEREFORE BECAUSE IDENTICAL EXIST != DOTEQ image REIMAGE SIM APPROX SIMEQ CONG == ASYMP DIAMOND DSUM FORALL prime PARTIAL inf LNOT PROPTO XOR DAGGER DDAGGER')],
    ['arrow', '화살표', words('larrow rarrow uparrow downarrow LARROW RARROW UPARROW DOWNARROW udarrow lrarrow UDARROW LRARROW nwarrow searrow nearrow swarrow hookleft hookright mapsto vert VERT')],
    ['etc', '기타 기호', words('cdots LDOTS VDOTS DDOTS TRIANGLE TRIANGLED ANGLE MSANGLE SANGLE RTANGLE VDASH HLEFT BOT TOP MODELS LAPLACE CENTIGRADE FAHRENHEIT cdot')],
  ];
  const KEYS = { KeyO: 'frac', KeyR: 'root', KeyS: 'sum', KeyI: 'int', KeyL: 'lim', KeyD: 'deco', KeyE: 'rel', Digit9: 'paren', Digit0: 'cases', KeyP: 'pile', KeyM: 'matrix' };
  // 명령어 입력 상자에서 고르면 칸까지 만들어 주는 명령
  const TEMPLATE = { over: '{} over {}', atop: '{} atop {}', sqrt: 'sqrt {}', root: 'root {} of {}', sup: '^{}', sub: '_{}', choose: '{} choose {}', binom: 'binom {} {}', eqalign: 'eqalign{{} & {} # {} & {}}', lpile: 'lpile{{} # {}}', rpile: 'rpile{{} # {}}', not: 'not =' };
  for (const it of BAR1) if (it[3] && /^[a-z]/i.test(it[3]) && !it[3].startsWith('cmd:')) TEMPLATE[/^[a-z]+/i.exec(it[3])[0].toLowerCase()] ??= it[3];
  for (const d of BAR1.find((x) => x[0] === 'deco')[4]) TEMPLATE[d.split(' ')[0]] = d;
  for (const m of ['pmatrix', 'bmatrix', 'dmatrix']) TEMPLATE[m] = m + '{{} & {} # {} & {}}';
  const COMMANDS = [...new Set([...Object.keys(TEMPLATE), 'rm', 'it', 'bold', 'rmbold', 'dint', 'tint', 'oint', 'union', 'inter', ...BAR2.flatMap((x) => x[2])])];

  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem('mathmaker-eq-' + k)) ?? d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('mathmaker-eq-' + k, JSON.stringify(v)); } catch (e) { /* 저장 못 해도 편집은 된다 */ } },
  };

  /* ---------- MathML ---------- */
  function fromMathML(xml) {
    const doc = new DOMParser().parseFromString(xml.replace(/<!DOCTYPE[^>]*>/i, ''), 'application/xml');
    const root = [...doc.getElementsByTagName('*')].find((e) => e.localName === 'math');
    if (!root) throw new Error('MathML');
    const MO = { '×': 'times', '÷': 'div', '±': '+-', '∓': '-+', '⋅': 'cdot', '·': 'cdot', '≤': 'le', '≥': 'ge', '≠': '!=', '≡': '==', '≈': 'approx', '∞': 'inf', '→': '->', '⇒': 'RARROW', '⇔': 'LRARROW', '∑': 'sum', '∏': 'prod', '∫': 'int', '∈': 'in', '⊂': 'subset', '∪': 'smallunion', '∩': 'smallinter', '∴': 'therefore', '∵': 'because', '−': '-', '′': "'", '{': 'lbrace', '}': 'rbrace', '\u2061': '', '\u2062': '', '\u2063': '', '\u00a0': '~' };
    const lower = 'αβγδεζηθικλμνξοπρστυφχψω', upper = 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ';
    const sym = (s) => [...s].map((c) => {
      const i = lower.indexOf(c), j = upper.indexOf(c);
      return i >= 0 ? ` ${HwpEq.GREEK[i]} ` : j >= 0 ? ` ${cap(HwpEq.GREEK[j])} ` : c in MO ? ` ${MO[c]} ` : c;
    }).join('');
    const kids = (e) => [...e.children].filter((c) => !/^annotation/.test(c.localName));
    const all = (e) => kids(e).map(go).join(' ');
    const DECO = { '¯': 'bar', '‾': 'bar', '―': 'bar', '→': 'vec', '⃗': 'vec', '^': 'hat', 'ˆ': 'hat', '~': 'tilde', '˜': 'tilde', '˙': 'dot', '.': 'dot', '¨': 'ddot' };
    function go(e) {
      const k = kids(e), n = e.localName, x = e.textContent.trim();
      const a = (i) => `{${k[i] ? go(k[i]).trim() : ''}}`;
      switch (n) {
        case 'mi': case 'mn': case 'mo': return sym(x);
        case 'mtext': return x ? `"${x.replace(/"/g, '')}"` : '~';
        case 'mspace': return '`';
        case 'mfrac': return `{${a(0)} over ${a(1)}}`;
        case 'msqrt': return `sqrt {${all(e).trim()}}`;
        case 'mroot': return `root ${a(1)} of ${a(0)}`;
        case 'msup': return `${base(k[0])}^${a(1)}`;
        case 'msub': case 'munder': return `${base(k[0])}_${a(1)}`;
        case 'msubsup': case 'munderover': return `${base(k[0])}_${a(1)} ^${a(2)}`;
        case 'mover': { const d = DECO[k[1]?.textContent.trim()]; return d ? `${d} ${a(0)}` : `${base(k[0])}^${a(1)}`; }
        case 'mfenced': return `left ${e.getAttribute('open') ?? '('} ${k.map(go).join(' , ')} right ${e.getAttribute('close') ?? ')'}`;
        case 'mtable': return `matrix{${k.map((r) => kids(r).map((c) => `{${all(c).trim()}}`).join(' & ')).join(' # ')}}`;
        case 'annotation': case 'annotation-xml': return '';
        default: return all(e);
      }
    }
    const base = (e) => { const s = e ? go(e).trim() : ''; return /^[\w가-힣]*$/.test(s) ? s : `{${s}}`; };
    return go(root).replace(/ {2,}/g, ' ').trim();
  }
  function toMathML(src, hwp) {
    const out = window.katex.renderToString(hwp ? HwpEq.convert(src) : src, { output: 'mathml', displayMode: true, throwOnError: false, strict: false });
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + /<math[\s\S]*<\/math>/.exec(out)[0];
  }

  /* ---------- 창 ---------- */
  let openedAt = 0;
  /* o: { src, hwp, display, attrs, pt(본문 크기), chord, done(결과 또는 null) } */
  function open(o) {
    const d = document.getElementById('eqdlg');
    openedAt = o.chord ? performance.now() : 0;
    let tex = !o.hwp, line = !!o.display;
    const at = Object.fromEntries((o.attrs || '').split(';').filter(Boolean).map((x) => [x[0], x.slice(1)]));
    const attrs = () => Object.entries(at).filter(([, v]) => v).map(([k, v]) => k + v).join(';');
    const before = attrs() + line;
    const start = o.src;
    const isHwp = () => !tex;

    const form = h('div', 'eqwin');
    const ta = h('textarea'); ta.value = start; ta.spellcheck = false; ta.wrap = 'off';
    ta.setAttribute('aria-label', '스크립트 입력 창');
    const view = h('div'); view.id = 'eqview'; view.setAttribute('aria-label', '수식 편집 창');
    const src = () => {
      const v = ta.value.replace(/[⟦⟧⟪⟫]/g, '').trim();
      return isHwp() ? v : v.replace(/\$/g, '').replace(/\s*\n\s*/g, ' ');
    };
    const show = () => {
      spans = [];
      // 위치가 어긋나지 않게 앞뒤 빈칸을 자르지 않은 원문으로 그린다
      const m = src() ? Rich.mathEl(isHwp() ? ta.value : src(), false, isHwp(), isHwp() ? { spans } : null, attrs()) : h('span', 'eqempty');
      m.style.fontSize = '';
      view.replaceChildren(m);
      view.style.fontSize = (zoomBox.value / 100) * (at.z || o.pt) + 'pt';
      form.querySelector('[data-b=char]').classList.toggle('on', !line);
      form.querySelector('[data-b=line]').classList.toggle('on', line);
      form.style.setProperty('--ink', at.c || '#000000');
      drawCaret();
    };

    /* ----- 위쪽 수식 편집 창 -----
       입력은 늘 스크립트 창이 받고, 그림에는 같은 위치의 커서를 그린다.
       조각마다 원문 위치(data-s, data-e)가 있어 클릭한 곳을 스크립트 위치로 바꿀 수 있다 */
    let visual = false, spans = [];
    const setVisual = (v) => { visual = v; form.classList.toggle('visual', v); };
    const pieces = () => [...view.querySelectorAll('[data-s]')].map((el) => ({ el, s: +el.dataset.s, e: +el.dataset.e, key: el.dataset.k === '1', slot: el.dataset.slot === '1' }));
    const inner = (list) => list.sort((a, b) => (a.e - a.s) - (b.e - b.s))[0];
    const outer = (list) => list.sort((a, b) => (b.e - b.s) - (a.e - a.s))[0];
    // 분수처럼 위아래로 큰 조각은 안의 글자까지 합친 크기를 쓴다
    function box(el) {
      const r = document.createRange();
      r.selectNodeContents(el);
      const L = [...r.getClientRects()].filter((q) => q.width > 0.5 && q.height > 2 && q.height < 400);
      if (!L.length) return el.getBoundingClientRect();
      const left = Math.min(...L.map((q) => q.left)), right = Math.max(...L.map((q) => q.right));
      const top = Math.min(...L.map((q) => q.top)), bottom = Math.max(...L.map((q) => q.bottom));
      return { left, right, top, bottom, width: right - left, height: bottom - top };
    }
    // 스크립트 위치 p의 커서가 그림 어디에 놓이는가
    function caretAt(p, ps) {
      const v = ta.value, q = v.slice(0, p).replace(/\s+$/, '').length;
      const nx = p + /^\s*/.exec(v.slice(p))[0].length;
      const slot = ps.find((x) => x.slot && x.s === p);
      const right = ps.filter((x) => !x.slot && x.e === q), left = ps.filter((x) => !x.slot && x.s === nx);
      let hit, side;
      if (slot) { hit = slot; side = 'in'; }
      else if (right.length) { hit = q === p ? inner(right) : outer(right); side = 'r'; }
      else if (left.length) { hit = inner(left); side = 'l'; }
      else {
        const before = ps.filter((x) => x.e <= p && !x.slot).sort((a, b) => b.e - a.e)[0];
        const after = ps.filter((x) => x.s >= p).sort((a, b) => a.s - b.s)[0];
        hit = before || after; side = before ? 'r' : 'l';
      }
      if (!hit) return null;
      const b = box(hit.el);
      return { x: side === 'l' ? b.left : side === 'r' ? b.right : (b.left + b.right) / 2, top: b.top, bottom: b.bottom, slot: side === 'in' ? b : null };
    }
    // 커서를 둘러싼 { } 안쪽 범위
    function groupAt(p) {
      const v = ta.value;
      let a = p - 1, z = p, n = 0;
      for (; a >= 0; a--) { if (v[a] === '}') n++; else if (v[a] === '{' && !n--) break; }
      if (a < 0) return null;
      for (n = 0; z < v.length; z++) { if (v[z] === '{') n++; else if (v[z] === '}' && !n--) break; }
      return [a + 1, z];
    }
    function drawCaret() {
      view.querySelectorAll('.eqcaret, .eqsel, .eqslot').forEach((x) => x.remove());
      if (!isHwp()) return;
      const V = view.getBoundingClientRect(), ps = pieces();
      const put = (cls, l, t, w, ht) => {
        const e = h('div', cls);
        e.style.cssText = `left:${l - V.left + view.scrollLeft - view.clientLeft}px;top:${t - V.top + view.scrollTop - view.clientTop}px;width:${w}px;height:${ht}px`;
        view.append(e);
      };
      const a = ta.selectionStart, z = ta.selectionEnd;
      if (a !== z) {
        for (const p of ps) if (!p.slot && p.s >= a && p.e <= z) { const b = box(p.el); put('eqsel', b.left, b.top, b.width, b.height); }
        return;
      }
      const c = caretAt(a, ps);
      // 빈 칸은 회색, 지금 입력하는 칸은 빨간 테두리
      for (const p of ps) if (p.slot && p.s !== a) { const b = box(p.el); put('eqslot', b.left - 1, b.top, b.width + 2, b.height); }
      if (!c) return;
      if (c.slot) put('eqslot on', c.slot.left - 1, c.slot.top, c.slot.width + 2, c.slot.height);
      else {
        const g = groupAt(a), L = g ? ps.filter((x) => x.s >= g[0] && x.e <= g[1]).map((x) => box(x.el)) : [];
        if (L.length) {
          const l = Math.min(...L.map((q) => q.left)), t = Math.min(...L.map((q) => q.top));
          put('eqslot on', l - 3, t - 1, Math.max(...L.map((q) => q.right)) - l + 6, Math.max(...L.map((q) => q.bottom)) - t + 2);
        }
      }
      put('eqcaret', c.x - 1, c.top - 1, 2, Math.max(12, c.bottom - c.top + 2));
    }
    const setCaret = (a, z) => { ta.setSelectionRange(a, z ?? a); drawCaret(); };
    // 1 over 2 를 {1} over {2} 로. 이어 친 글자가 분자나 첨자 안에 머문다
    function tidy() {
      if (ta.selectionStart !== ta.selectionEnd) return;
      const t = window.HwpEq.brace(ta.value, ta.selectionStart);
      if (t.src === ta.value) return;
      ta.select();
      type(t.src);
      ta.setSelectionRange(t.caret, t.caret);
      show();
    }
    function hitTest(x, y) {
      const ps = pieces();
      if (!ps.length) return 0;
      let best = Infinity, p = null;
      for (const q of ps) {
        if (q.el.querySelector('[data-s]')) continue;
        const b = box(q.el);
        const d = Math.hypot(Math.max(b.left - x, 0, x - b.right), 1.5 * Math.max(b.top - y, 0, y - b.bottom));
        if (d < best) { best = d; p = q; }
      }
      if (best > 1) {
        // 글자가 아닌 분수나 근호의 가장자리를 눌렀으면 그 구조의 앞뒤로
        const el = document.elementFromPoint(x, y)?.closest?.('[data-s]');
        const big = el && view.contains(el) && ps.find((q) => q.el === el);
        const R = big && box(big.el);
        if (R && (x < R.left + 3 || x > R.right - 3)) p = big;
      }
      if (p.slot) return p.s;
      const b = box(p.el);
      return x < (b.left + b.right) / 2 ? p.s : p.e;
    }
    // 선택 범위가 중괄호 짝을 깨지 않게 넓힌다
    function balance(a, z) {
      const v = ta.value;
      for (let n = 0; n < 50; n++) {
        const st = [];
        let lone = false;
        for (let i = a; i < z; i++) if (v[i] === '{') st.push(i); else if (v[i] === '}') { if (st.length) st.pop(); else lone = true; }
        if (!st.length && !lone) break;
        const s = spans.filter(([p, q]) => p <= a && q >= z && (p < a || q > z)).sort((p, q) => (p[1] - p[0]) - (q[1] - q[0]))[0];
        if (!s) return [0, v.length];
        [a, z] = s;
      }
      return [a, z];
    }
    view.addEventListener('pointerdown', (e) => {
      if (!isHwp() || e.button) return;
      e.preventDefault();
      closePop();
      ta.focus();
      setVisual(true);
      if (e.shiftKey) { const p = hitTest(e.clientX, e.clientY), a = ta.selectionStart; setCaret(...balance(Math.min(a, p), Math.max(a, p))); return; }
      setCaret(hitTest(e.clientX, e.clientY));
      tidy();
      const from = ta.selectionStart;
      const mv = (ev) => { const p = hitTest(ev.clientX, ev.clientY); if (p === from) setCaret(from); else setCaret(...balance(Math.min(from, p), Math.max(from, p))); };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
    view.addEventListener('dblclick', (e) => {
      if (!isHwp()) return;
      const v = ta.value, p = ta.selectionStart;
      let a = p, z = p;
      while (/[\w가-힣]/.test(v[a - 1] || '')) a--;
      while (/[\w가-힣]/.test(v[z] || '')) z++;
      if (a < z) setCaret(a, z);
      e.preventDefault();
    });
    ta.addEventListener('pointerdown', () => setVisual(false));
    ta.addEventListener('select', drawCaret);
    ta.addEventListener('keyup', drawCaret);
    ta.addEventListener('pointerup', () => setTimeout(drawCaret));

    // 커서가 설 수 있는 자리. 사이가 빈칸뿐이면 한 자리로 친다
    function stops() {
      const v = ta.value, all = new Set([0, v.length]);
      for (const p of pieces()) { all.add(p.s); all.add(p.e); }
      const L = [...all].sort((a, b) => a - b);
      return L.filter((p, i) => !i || v.slice(L[i - 1], p).trim() || pieces().some((x) => x.slot && x.s === p));
    }
    function erase(a, z) {
      ta.setSelectionRange(a, z);
      document.execCommand('delete');
    }
    function visualKey(e) {
      const v = ta.value, k = e.key;
      let a = ta.selectionStart;
      const z = ta.selectionEnd;
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        const right = k === 'ArrowRight', L = stops();
        if (a !== z && !e.shiftKey) { setCaret(right ? z : a); return true; }
        if (e.shiftKey) {
          const back = ta.selectionDirection === 'backward', head = back ? a : z, tail = back ? z : a;
          const p = right ? L.find((x) => x > head) : L.filter((x) => x < head).pop();
          if (p == null) return true;
          const [m, n] = balance(Math.min(tail, p), Math.max(tail, p));
          ta.setSelectionRange(m, n, p < tail ? 'backward' : 'forward');
          drawCaret();
          return true;
        }
        const p = right ? L.find((x) => x > a && v.slice(a, x).trim()) ?? v.length : L.filter((x) => x < a && v.slice(x, a).trim()).pop() ?? 0;
        setCaret(p);
        return true;
      }
      if (k === 'ArrowUp' || k === 'ArrowDown') {
        const ps = pieces(), c = caretAt(a, ps);
        if (!c) return true;
        const mid = (r) => (r.top + r.bottom) / 2, dir = k === 'ArrowUp' ? -1 : 1;
        const L = stops().map((p) => [p, caretAt(p, ps)]).filter(([, q]) => q && (mid(q) - mid(c)) * dir >= 4
          && !(q.top <= c.top + 1 && q.bottom >= c.bottom - 1)); // 지금 칸을 품은 구조의 앞뒤 자리는 뺀다
        // 같은 분수나 첨자 안에서 먼저 찾고, 없으면 바깥으로 넓힌다
        const around = spans.filter(([m, n]) => m < a && n > a).sort((m, n) => (m[1] - m[0]) - (n[1] - n[0]));
        let to = a;
        for (const [m, n] of [...around, [0, v.length]]) {
          let best = Infinity;
          for (const [p, q] of L) {
            const d = Math.abs(q.x - c.x) + 2 * Math.abs(mid(q) - mid(c));
            if (p >= m && p <= n && d < best) { best = d; to = p; }
          }
          if (best < Infinity) break;
        }
        setCaret(to);
        return true;
      }
      if (k === 'Home' || k === 'End') { setCaret(k === 'Home' ? 0 : v.length); return true; }
      if ((k === 'Backspace' || k === 'Delete') && a === z) {
        const del = k === 'Delete';
        const q = del ? a + /^\s*/.exec(v.slice(a))[0].length : v.slice(0, a).replace(/\s+$/, '').length;
        const unit = spans.filter((s) => s[del ? 0 : 1] === q).concat(pieces().filter((p) => p.key && (del ? p.s : p.e) === q).map((p) => [p.s, p.e]));
        const ch = del ? v[q] : v[q - 1];
        if (unit.length) { const s = unit.sort((x, y) => (x[1] - x[0]) - (y[1] - y[0]))[0]; erase(...s); }
        else if (ch === '{' || ch === '}' || !ch) {
          // 칸의 끝. 빈 칸에서 지우면 그 틀을 통째로 없앤다
          const empty = v[a - 1] === '{' && v[a] === '}';
          const s = empty && spans.filter(([p, r]) => p < a && r > a).sort((x, y) => (x[1] - x[0]) - (y[1] - y[0]))[0];
          if (s && !v.slice(...s).replace(/^\s*[a-z]+/i, '').replace(/\b(over|atop|choose|of|left|right)\b|[\s{}_^&#()[\]|]/gi, '')) erase(...s);
          else visualKey({ key: del ? 'ArrowRight' : 'ArrowLeft' });
        } else erase(del ? a : q - 1, del ? q + 1 : a);
        return true;
      }
      if (k.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) {
        if (k === 'Enter') { type(' # '); return true; }
        return false;
      }
      if (k === '^' || k === '_') {
        const pick = v.slice(a, z);
        type(`${k}{${pick}}`);
        a += 2;
        setCaret(pick ? a + pick.length : a);
        return true;
      }
      if (k === '{' || k === '}') { type(k === '{' ? ' lbrace ' : ' rbrace '); return true; }
      if (/[A-Za-z0-9]/.test(k)) {
        // 옆이 alpha 같은 명령어면 붙어서 다른 말이 되지 않게 띄운다
        const ps = pieces().filter((p) => p.key);
        const L = ps.some((p) => p.e === a && a > p.s) && /\w/.test(v[a - 1]), R = ps.some((p) => p.s === z) && /\w/.test(v[z] || '');
        if (L || R) {
          type((L ? ' ' : '') + k + (R ? ' ' : ''));
          if (R) setCaret(ta.selectionStart - 1);
          return true;
        }
      }
      return false;
    }

    // 입력 창 자체의 실행 취소가 되도록 execCommand로 넣는다
    const type = (t) => { ta.focus(); document.execCommand('insertText', false, t); };
    function insert(t) {
      const a = ta.selectionStart, z = ta.selectionEnd, picked = ta.value.slice(a, z);
      if (picked) t = t.replace('{}', () => `{${picked}}`);
      if (a && !/[\s{]$/.test(ta.value.slice(0, a))) t = ' ' + t;
      if (!/^[\s}]/.test(ta.value.slice(z)) ) t += ' ';
      type(t);
      const s = t.indexOf('{}');
      if (s >= 0) ta.setSelectionRange(a + s + 1, a + s + 1);
      show();
    }
    // Tab: 다음 칸. 중괄호 구조를 따라간다
    function nextSlot() {
      const v = ta.value, p = ta.selectionEnd;
      let depth = 0, out = -1;
      for (let i = p; i < v.length; i++) {
        if (v[i] === '{') { if (v[i + 1] === '}' ) return i + 1; depth++; }
        else if (v[i] === '}' && depth-- === 0) { out = i + 1; break; }
      }
      if (out < 0) return v.length;
      const m = /^\s*(?:(?:over|atop|choose|of)\b|[_^&#])?\s*\{/i.exec(v.slice(out));
      if (m) return out + m[0].length;
      const r = /^\s*right\s*(?:[a-z]+|\S)/i.exec(v.slice(out));
      return out + (r ? r[0].length : 0);
    }
    function prevSlot() {
      const v = ta.value;
      let i = ta.selectionStart - 1, depth = 0;
      for (; i >= 0; i--) { if (v[i] === '}') { if (!depth) return i; depth++; } else if (v[i] === '{') break; }
      const e = v.lastIndexOf('}', i - 1);
      return i < 0 || e < 0 ? Math.max(0, i) : e;
    }

    /* ----- 펼침 목록 ----- */
    let pop = null;
    const closePop = () => { pop?.remove(); pop = null; };
    function openPop(anchor, fillPop, cls) {
      closePop();
      pop = h('div', 'eqpop ' + (cls || ''));
      fillPop(pop);
      form.append(pop);
      const r = anchor.getBoundingClientRect();
      pop.style.left = Math.max(4, Math.min(r.left, innerWidth - pop.offsetWidth - 6)) + 'px';
      pop.style.top = Math.min(r.bottom + 2, Math.max(4, innerHeight - pop.offsetHeight - 6)) + 'px';
      const list = () => [...pop.querySelectorAll('button')];
      list()[0]?.focus();
      pop.addEventListener('keydown', (e) => {
        const L = list(), i = L.indexOf(document.activeElement);
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (step) { e.preventDefault(); L[(i + step + L.length) % L.length].focus(); }
        else if (/^[1-9]$/.test(e.key) && L[e.key - 1]) { e.preventDefault(); L[e.key - 1].click(); }
      });
    }
    const btn = (cls, title, fn) => {
      const x = h('button', cls);
      x.type = 'button'; x.title = title; x.setAttribute('aria-label', title);
      x.addEventListener('click', fn);
      return x;
    };
    const mathList = (list, cls) => (box) => {
      for (const it of list) {
        const [s, note] = Array.isArray(it) ? it : [it, ''];
        const x = btn('', note || s, () => { closePop(); insert(note ? s.replace(/^x\s*/, '') : s); });
        x.append(Rich.mathEl(s, false, true, cls ? null : {}));
        box.append(x);
      }
    };
    const textList = (list) => (box) => {
      for (const [name, fn] of list) { const x = btn('', name, () => { closePop(); fn(); }); x.textContent = name; box.append(x); }
    };

    /* ----- 도구 모음 ----- */
    const COMMAND = {
      prev: () => { ta.focus(); setCaret(prevSlot()); }, next: () => { ta.focus(); setCaret(nextSlot()); }, insert: () => finish(true),
      convert: () => openPop(form.querySelector('[data-b=convert]'), textList([
        ['MathML 파일 불러오기 (Alt+M)', loadMML], ['MathML 파일로 저장하기 (Alt+S)', saveMML],
        [tex ? '한글 수식으로 입력' : 'LaTeX로 입력', switchMode],
      ]), 'text'),
    };
    const arrow = (title, fn) => { const x = btn('dd', title + ' 목록', fn); x.innerHTML = '<svg viewBox="0 0 10 6" width="9" height="6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor"/></svg>'; return x; };
    const sep = () => h('span', 'eqsep');
    const row1 = h('div', 'eqrow'), row2 = h('div', 'eqrow');
    const run = {};
    for (const it of BAR1) {
      if (it === '|') { row1.append(sep()); continue; }
      const [id, name, key, ins, list] = it;
      const title = key ? `${name} (${key})` : name;
      const drop = list && (() => openPop(form.querySelector(`[data-b=${id}]`), mathList(list)));
      run[id] = !ins ? drop : ins.startsWith('cmd:') ? COMMAND[ins.slice(4)] : () => insert(ins);
      const x = btn('ic', title, () => run[id]());
      x.dataset.b = id;
      x.innerHTML = svg(ICON[id]);
      row1.append(x);
      if (list || id === 'convert') row1.append(arrow(name, drop || run[id]));
    }
    for (const [id, name, list] of BAR2) {
      const drop = () => openPop(x, mathList(list, 'grid'), 'grid');
      const x = btn('ic sy', name, drop);
      x.dataset.b = id; x.textContent = TEXT_ICON[id];
      row2.append(x, arrow(name, drop));
    }
    // 명령어 입력 상자
    const cmd = h('input', 'eqcmd'); cmd.title = '명령어 입력 (\\)'; cmd.setAttribute('aria-label', '명령어 입력'); cmd.spellcheck = false; cmd.autocomplete = 'off';
    const matches = () => COMMANDS.filter((c) => c.toLowerCase().startsWith(cmd.value.trim().toLowerCase()));
    const runCmd = (v) => { closePop(); cmd.value = ''; if (v) insert(TEMPLATE[v.toLowerCase()] || v); else ta.focus(); };
    const cmdList = () => {
      const L = matches();
      if (!L.length) { closePop(); return; }
      openPop(cmd, textList(L.map((c) => [c, () => runCmd(c)])), 'text tall');
    };
    cmd.addEventListener('input', () => { cmdList(); cmd.focus(); });
    cmd.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); runCmd(cmd.value.trim()); }
      else if (e.key === 'Escape' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); runCmd(''); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); if (!pop) cmdList(); else pop.querySelector('button').focus(); }
    });
    // 자주 쓰는 수식
    const mine = btn('ic', '자주 쓰는 수식', () => openPop(mine, (box) => {
      const L = store.get('mine', []);
      const add = btn('wide', '지금 수식 등록', () => { closePop(); if (isHwp() && src()) store.set('mine', [...new Set([...L, src()])].slice(-40)); ta.focus(); });
      add.textContent = '+ 지금 수식 등록'; add.disabled = !isHwp() || !src();
      box.append(add);
      for (const s of L) {
        const r = h('div', 'minerow'), x = btn('', s, () => { closePop(); insert(s); });
        x.append(Rich.mathEl(s, false, true));
        const del = btn('dd', '지우기', () => { store.set('mine', L.filter((q) => q !== s)); mine.click(); });
        del.textContent = '×';
        r.append(x, del); box.append(r);
      }
    }, 'text tall'));
    mine.dataset.b = 'mine'; mine.innerHTML = svg(ICON.mine);
    const unit = (id, name, v) => { const x = btn('ic', name, () => { line = v; show(); ta.focus(); }); x.dataset.b = id; x.innerHTML = svg(ICON[id]); return x; };
    const combo = (title, cls, list, value, fn) => {
      const s = h('select', cls); s.title = title; s.setAttribute('aria-label', title);
      for (const [v, n] of list) s.append(new Option(n, v));
      if (![...s.options].some((x) => x.value === String(value))) s.append(new Option(value, value));
      s.value = value;
      s.addEventListener('change', () => { fn(s.value); show(); ta.focus(); });
      return s;
    };
    const fontBox = combo('글꼴', 'w1', [['', '수식 명조'], ['g', '수식 고딕']], at.f || '', (v) => { at.f = v; });
    const sizeBox = combo('글자 크기', 'w2', [['', `본문 (${o.pt})`], ...[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 40].map((n) => [String(n), n])], at.z || '', (v) => { at.z = v; });
    const zoomBox = combo('화면 확대', 'w2', [100, 125, 150, 200, 250, 300, 400, 500].map((n) => [String(n), n + '%']), store.get('zoom', '200'), (v) => store.set('zoom', v));
    const ink = h('input'); ink.type = 'color'; ink.value = at.c || '#000000'; ink.className = 'eqink'; ink.tabIndex = -1;
    ink.addEventListener('input', () => { at.c = ink.value === '#000000' ? '' : ink.value; show(); });
    const color = btn('ic', '글자 색', () => ink.click()); color.innerHTML = svg(ICON.color); color.append(ink);
    ink.addEventListener('click', (e) => e.stopPropagation());
    row2.append(sep(), cmd, arrow('명령어', () => { cmd.focus(); cmdList(); }), mine, arrow('자주 쓰는 수식', () => mine.click()),
      sep(), unit('char', '글자 단위 영역', false), unit('line', '줄 단위 영역', true), sep(), fontBox, sizeBox, color, arrow('글자 색', () => color.click()), zoomBox);

    function switchMode() {
      // 문법을 바꾸면 쓰던 수식도 옮겨 준다
      const v = ta.value.trim(), n = v && (tex ? Rich.texToHwp(v) : HwpEq.convert(v).trim());
      tex = !tex;
      if (n) { ta.select(); type(n); }
      setVisual(!tex);
      show();
      ta.focus();
    }
    function loadMML() {
      const f = h('input'); f.type = 'file'; f.accept = '.mml,.xml,application/mathml+xml';
      f.addEventListener('change', async () => {
        try { const s = fromMathML(await f.files[0].text()); if (tex) switchMode(); ta.select(); type(s); show(); }
        catch (e) { alert('MathML 파일을 읽지 못했습니다.'); }
      });
      f.click();
    }
    function saveMML() {
      if (!src()) return;
      const a = h('a');
      a.href = URL.createObjectURL(new Blob([toMathML(src(), isHwp())], { type: 'application/mathml+xml' }));
      a.download = '수식.mml';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      ta.focus();
    }
    const help = () => openPop(titleBar.querySelector('.q'), (box) => {
      for (const [k, v] of [...BAR1.filter((x) => x[2]).map((x) => [x[2], x[1]]), ['\\', '명령어 입력'], ['↑ ↓ ← →', '커서 이동'], ['Esc', '닫기'], ['F1', '도움말']]) {
        const r = h('div', 'hrow'); r.append(h('b', '', k), v); box.append(r);
      }
      box.append(h('p', '', '스크립트: # 줄 바꿈, & 칸 맞춤, ~ 빈칸, ` 1/4 빈칸'), h('p', '', '본 제품은 한글과컴퓨터의 한글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.'));
    }, 'help');

    /* ----- 제목 줄, 창 크기 ----- */
    const titleBar = h('div', 'eqtitle');
    const logo = h('span', 'eqlogo', '√x');
    const max = () => { d.classList.toggle('max'); drawCaret(); };
    const wbtn = (cls, title, s, fn) => { const x = btn(cls, title, fn); x.textContent = s; return x; };
    titleBar.append(logo, h('span', 'eqname', '수식 편집기'), wbtn('q', '도움말 (F1)', '?', help), wbtn('', '최대화', '□', max), wbtn('x', '닫기 (Esc)', '×', () => finish(false)));
    titleBar.addEventListener('dblclick', (e) => { if (!e.target.closest('button')) max(); });
    const follow = (e, mv) => {
      e.preventDefault();
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); drawCaret(); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    };
    titleBar.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || d.classList.contains('max')) return;
      const r = d.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      follow(e, (ev) => {
        d.style.margin = '0'; d.style.right = d.style.bottom = 'auto';
        d.style.left = Math.max(60 - r.width, Math.min(innerWidth - 60, ev.clientX - x)) + 'px';
        d.style.top = Math.max(0, Math.min(innerHeight - 30, ev.clientY - y)) + 'px';
      });
    });
    const split = h('div', 'eqsplit'); split.title = '끌어서 크기 조절';
    split.addEventListener('pointerdown', (e) => {
      const y0 = e.clientY, h0 = ta.offsetHeight;
      follow(e, (ev) => { ta.style.height = Math.max(50, Math.min(form.offsetHeight - 220, h0 + y0 - ev.clientY)) + 'px'; });
    });

    /* ----- 닫기 ----- */
    function finish(ok) {
      const v = src();
      if (!ok && (v !== start.trim() || (v && attrs() + line !== before)) && !confirm('고친 수식을 넣지 않고 닫을까요?')) return;
      closePop();
      d.close();
      o.done(ok ? { src: v, hwp: isHwp(), display: line, attrs: attrs() } : null);
    }
    d.oncancel = (e) => { e.preventDefault(); };
    form.addEventListener('pointerdown', (e) => { if (pop && !pop.contains(e.target) && !e.target.closest('.eqbar')) closePop(); });
    ta.addEventListener('input', show);
    form.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (e.isComposing) return;
        if (e.shiftKey) finish(true);
        else if (pop) { closePop(); ta.focus(); }
        else finish(false);
        return;
      }
      if (e.key === 'F1') { e.preventDefault(); help(); return; }
      if (e.altKey && !e.ctrlKey && (e.code === 'KeyM' || e.code === 'KeyS')) { e.preventDefault(); if (e.code === 'KeyM') loadMML(); else saveMML(); return; }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && KEYS[e.code]) {
        e.preventDefault(); // 브라우저의 열기, 새로고침, 인쇄 대신 수식 기능
        if (!e.repeat && isHwp()) run[KEYS[e.code]]();
        return;
      }
      if (e.target !== ta) return;
      if (e.key === 'Tab') {
        e.preventDefault();
        setCaret(e.shiftKey ? prevSlot() : nextSlot());
      } else if (e.code === 'KeyN' && !e.ctrlKey && !ta.value && performance.now() - openedAt < 500) e.preventDefault(); // Ctrl+M,N 의 N
      else if (visual && isHwp() && !e.isComposing && e.keyCode !== 229) {
        if ((e.key === '\\' || e.key === '₩') && !e.ctrlKey) { e.preventDefault(); cmd.focus(); return; }
        if (/^(Arrow|Backspace|Delete)/.test(e.key) || /^[\^_]$/.test(e.key)) tidy();
        if (visualKey(e)) { e.preventDefault(); drawCaret(); }
      }
    });

    const bar = h('div', 'eqbar'); bar.append(row1, row2);
    // 도구를 눌러도 입력하던 자리를 잃지 않게
    bar.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
    form.append(titleBar, bar, view, split, ta);
    d.replaceChildren(form);
    d.removeAttribute('style');
    d.showModal();
    setVisual(isHwp()); // 한글처럼 위쪽 편집 창에서 시작
    show();
    ta.focus();
    setCaret(ta.value.length);
    const ro = new ResizeObserver(() => { if (view.isConnected) drawCaret(); else ro.disconnect(); });
    ro.observe(view);
  }

  window.EqEditor = { open, fromMathML, toMathML };
})();
