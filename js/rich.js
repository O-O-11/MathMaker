/* 서식 있는 글: 저장용 문자열 <-> 화면 DOM
   $수식$  $$별도 줄 수식$$  **굵게**(예전 파일)
   ⟪i:한글 수식⟫  ⟪d:별도 줄 한글 수식⟫  ⟪i;z12;c#ff0000:크기와 색을 바꾼 수식⟫
   ⟦b1;c#ff0000⟧글자 모양⟦/⟧   줄 맨 앞의 ⟦=c⟧ 는 문단 정렬(l c r j) */
(function () {
  'use strict';
  const FONTS = {
    serif: { name: '본문 명조', css: "'Noto Serif KR Variable', 'Batang', serif" },
    gothic: { name: '맑은 고딕', css: "'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif" },
    batang: { name: '바탕', css: "'Batang', 'AppleMyungjo', serif" },
    dotum: { name: '돋움', css: "'Dotum', 'Apple SD Gothic Neo', sans-serif" },
    gungsuh: { name: '궁서', css: "'Gungsuh', 'GungSeo', serif" },
  };
  const firstFamily = (css) => css.split(',')[0].replace(/["']/g, '').trim();
  const fontKey = (css) => Object.keys(FONTS).find((k) => firstFamily(FONTS[k].css).toLowerCase() === firstFamily(css).toLowerCase());
  const ALIGN = { l: 'left', c: 'center', r: 'right', j: 'justify' };
  const A = '\uE000', Z = '\uE001', ZW = '\u200B'; // 커서 시작/끝 표시, 폭 없는 공백
  const TOKEN = /⟦=([lcrj])⟧|⟦([^⟦⟧]*)⟧|\$\$([^$⟦⟧]+)\$\$|\$([^$\n⟦⟧]+)\$|\*\*([^*\n⟦⟧]+)\*\*|⟪([id])(?:;([^:⟪⟫]*))?:([^⟪⟫]*)⟫|\n/g;

  // 글 속의 ⟦⟧⟪⟫ 는 서식 표시와 헷갈리지 않게 저장할 때 쓰이지 않는 부호로 바꿔 둔다
  const MARKS = '⟦⟧⟪⟫', SAFE = '\uFDD0\uFDD1\uFDD2\uFDD3';
  const hide = (s) => s.replace(/[⟦⟧⟪⟫]/g, (c) => SAFE[MARKS.indexOf(c)]);
  const show = (s) => s.replace(/[\uFDD0-\uFDD3]/g, (c) => MARKS[SAFE.indexOf(c)]);

  // 서식 표시를 뺀 글자만
  const plain = (s) => show(s.replace(/⟦[^⟦⟧]*⟧/g, '').replace(/[\uE000\uE001\u200B]/g, ''));
  const isEmpty = (s) => !plain(s).trim();

  const KOPT = { throwOnError: false, strict: false, errorColor: '#d32f2f', trust: (c) => c.command === '\\htmlData' };
  /* 긴 수식이 글처럼 줄 끝에서 끊겨 다음 줄로 이어지게 한다.
     KaTeX는 맨 바깥의 연산자 뒤에서만 끊으므로, 괄호나 묶음 안의 연산자 뒤, 쉼표 뒤, 곱해진 괄호 사이에서도 조각을 나눈다.
     분수, 근호, 첨자, 행렬 안은 끊지 않는다 */
  function loosen(root) {
    const is = (e, c) => !!e && e.classList.contains(c);
    const flat = (e) => {
      const kids = [...e.children];
      const open = /^(mord|minner)$/.test(e.className) && !e.getAttribute('style') && kids.length > 1 && kids.length === e.childNodes.length
        && !kids.some((k) => k.matches('.mfrac, .nulldelimiter, .vlist-t, .mtable, .hide-tail'));
      return open ? kids.flatMap(flat) : [e];
    };
    for (const base of root.querySelectorAll('.katex-html > .katex-base')) {
      const strut = base.firstElementChild;
      if (!is(strut, 'katex-strut')) continue;
      const list = [...base.children].slice(1).flatMap(flat), parts = [[]];
      list.forEach((e, i) => {
        parts[parts.length - 1].push(e);
        const next = list[i + 1];
        if (!next || is(next, 'mspace') || is(next, 'msupsub')) return;
        let j = i; // 바로 앞의 띄어쓰기와 첨자를 건너뛴 글자
        while (j > 0 && (is(list[j], 'mspace') || is(list[j], 'msupsub'))) j--;
        const e0 = list[j];
        if (is(e0, 'mbin') || is(e0, 'mrel') || is(e0, 'mpunct') || (is(e0, 'mclose') && is(next, 'mopen'))) parts.push([]);
      });
      if (parts.length < 2) continue;
      base.replaceWith(...parts.map((p) => {
        const b = document.createElement('span');
        b.className = base.className;
        b.append(strut.cloneNode(true), ...p);
        return b;
      }));
    }
  }

  // edit: 편집 창용. 빈 칸을 보이고 조각마다 원문 위치를 붙인다
  function mathEl(src, display, hwp, edit, attrs) {
    const tex = hwp ? window.HwpEq.convert(src, edit ? { slots: true, mark: true, ...edit } : null) : src;
    const s = document.createElement('span');
    s.className = display ? 'math math-display' : 'math';
    s.contentEditable = 'false';
    s.dataset[hwp ? 'hwp' : 'tex'] = src;
    for (const a of (attrs || '').split(';')) {
      if (/^z\d+(\.\d+)?$/.test(a) && +a.slice(1) >= 4 && +a.slice(1) <= 100) s.style.fontSize = a.slice(1) + 'pt';
      else if (/^c#[0-9a-f]{6}$/i.test(a)) s.style.color = a.slice(1);
      else if (a === 'fg') s.classList.add('sans');
      else continue;
      s.dataset.a = (s.dataset.a ? s.dataset.a + ';' : '') + a;
    }
    s.title = '두 번 클릭해 수식 고치기';
    window.katex.render(display ? tex : '\\displaystyle ' + tex, s, { ...KOPT, displayMode: !!display });
    if (!edit) loosen(s);
    return s;
  }

  // 그려진 글자와 구조가 같은지 견주기 위한 요약
  function look(tex) {
    const html = window.katex.renderToString('\\displaystyle ' + tex, { strict: false, output: 'html' });
    return html.replace(/<[^>]+>/g, '').replace(/[\s\u200b\u00a0]/g, '') + ['frac-line', 'hide-tail', 'accent-body'].map((c) => html.split(c).length).join();
  }
  // LaTeX를 한글 수식으로. 똑같이 그려지지 않으면 null
  function texToHwp(tex) {
    try {
      const s = window.HwpEq.fromTex(tex);
      return s != null && !/[⟦⟧⟪⟫]/.test(s) && look(tex) === look(window.HwpEq.convert(s)) ? s : null;
    } catch (e) { return null; }
  }
  /* 글 속의 $…$ 를 한글 수식으로 바꾼다.
     typed: 방금 친 글이면 \\ 가 없는 $…$ 는 처음부터 한글 수식으로 본다 */
  function modernize(src, typed) {
    return src.replace(TOKEN, (t, al, st, big, small) => {
      const x = big ?? small;
      if (x == null) return t;
      const s = typed && !x.includes('\\') ? x.trim() : texToHwp(x);
      return s == null ? t : `⟪${big != null ? 'd' : 'i'}:${s}⟫`;
    });
  }

  function styled(attrs) {
    const e = document.createElement('span');
    for (const a of attrs.split(';')) {
      const v = a.slice(1);
      if (a[0] === 'b' && /^[01]$/.test(v)) e.style.fontWeight = v === '1' ? '700' : '400';
      else if (a[0] === 'i' && v === '1') e.style.fontStyle = 'italic';
      else if (a === 'u1') e.style.textDecorationLine = (e.style.textDecorationLine + ' underline').trim();
      else if (a === 's1') e.style.textDecorationLine = (e.style.textDecorationLine + ' line-through').trim();
      else if (a[0] === 'c' && /^#[0-9a-f]{6}$/i.test(v)) e.style.color = v;
      else if (a[0] === 'h' && /^#[0-9a-f]{6}$/i.test(v)) e.style.backgroundColor = v;
      else if (a[0] === 'z' && +v >= 4 && +v <= 100) e.style.fontSize = +v + 'pt';
      else if (a[0] === 'f' && Object.hasOwn(FONTS, v)) e.style.fontFamily = FONTS[v].css;
    }
    return e;
  }

  /* 사용자의 글은 항상 텍스트 노드로만 넣는다 */
  function fill(root, src) {
    const paras = [];
    let p, into;
    let attrs = '';
    const open = () => {
      p = document.createElement('div');
      p.className = 'p';
      paras.push(p);
      into = p;
      if (attrs) p.append(into = styled(attrs));
    };
    const text = (t) => { if (t) into.append(show(t)); };
    open();
    let last = 0, m;
    TOKEN.lastIndex = 0;
    while ((m = TOKEN.exec(src))) {
      text(src.slice(last, m.index));
      last = TOKEN.lastIndex;
      if (m[0] === '\n') open();
      else if (m[1]) p.style.textAlign = ALIGN[m[1]];
      else if (m[2] != null) {
        attrs = m[2] === '/' ? '' : m[2];
        into = p;
        if (attrs) p.append(into = styled(attrs));
      } else if (m[5] != null) { const b = styled('b1'); b.append(show(m[5])); into.append(b); }
      else if (m[6]) into.append(mathEl(m[8], m[6] === 'd', true, null, m[7]));
      else into.append(mathEl(m[3] != null ? m[3].replace(/\n/g, ' ') : m[4], m[3] != null));
    }
    text(src.slice(last));
    for (const q of paras) {
      for (const s of [...q.children]) if (s.tagName === 'SPAN' && !s.childNodes.length) s.remove();
      if (!q.childNodes.length) q.append(document.createElement('br'));
      else {
        // 수식이 문단 끝에 있어도 앞뒤에 커서를 둘 수 있게
        const ms = q.querySelectorAll('.math');
        if (ms.length) {
          if (!q.firstChild.textContent || q.firstChild.contains(ms[0])) q.prepend(ZW);
          if (q.lastChild.contains(ms[ms.length - 1])) q.append(ZW);
        }
      }
    }
    root.replaceChildren(...paras);
    root.classList.toggle('placeholder', isEmpty(src));
    return root;
  }

  const hex = (c) => {
    if (/^#[0-9a-f]{6}$/i.test(c)) return c.toLowerCase();
    const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(c);
    if (!m || m[4] === '0') return '';
    return '#' + [m[1], m[2], m[3]].map((n) => (+n).toString(16).padStart(2, '0')).join('');
  };

  function inherit(st, e) {
    const o = { ...st }, s = e.style, t = e.tagName;
    if (t === 'B' || t === 'STRONG') o.b = '1';
    if (t === 'I' || t === 'EM') o.i = '1';
    if (t === 'U') o.u = '1';
    if (t === 'S' || t === 'STRIKE' || t === 'DEL') o.s = '1';
    if (s.fontWeight) o.b = s.fontWeight === 'bold' || +s.fontWeight >= 600 ? '1' : '0';
    if (s.fontStyle) o.i = s.fontStyle === 'italic' ? '1' : '';
    const d = s.textDecorationLine || s.textDecoration || '';
    if (d.includes('underline')) o.u = '1';
    if (d.includes('line-through')) o.s = '1';
    const c = s.color || (t === 'FONT' && e.getAttribute('color')) || '';
    if (c) o.c = hex(c);
    if (s.backgroundColor) o.h = hex(s.backgroundColor);
    const f = s.fontFamily || (t === 'FONT' && e.getAttribute('face')) || '';
    if (f && fontKey(f)) o.f = fontKey(f);
    const z = /^([\d.]+)(pt|px)$/.exec(s.fontSize);
    if (z) o.z = String(Math.round(+z[1] * (z[2] === 'px' ? 0.75 : 1) * 10) / 10);
    return o;
  }

  /* DOM → 문자열. range를 주면 커서 위치에 표시 문자를 끼워 넣는다 */
  function read(root, range) {
    const lines = [];
    let line, pending = false;
    const newLine = (align) => { line = { align: align || '', runs: [] }; lines.push(line); pending = false; };
    newLine();
    const emit = (t, st, mark) => {
      if (!t) return;
      if (pending && !mark) newLine();
      const key = 'biuschzf'.split('').filter((k) => st[k]).map((k) => k + st[k]).join(';');
      const l = line.runs[line.runs.length - 1];
      if (l && (l.key === key || mark)) l.t += t;
      else line.runs.push({ key: mark ? '' : key, t });
    };
    const marks = (node, off, st) => {
      if (!range) return;
      if (range.startContainer === node && range.startOffset === off) emit(A, st, true);
      if (!range.collapsed && range.endContainer === node && range.endOffset === off) emit(Z, st, true);
    };
    const clean = (t) => hide(t).replace(/[\u200B\uE000\uE001]/g, '').replace(/\u00a0/g, ' ').replace(/\r?\n/g, ' ');
    const walk = (node, st) => {
      if (node.nodeType === 3) {
        const t = node.data;
        const cuts = range ? [range.startContainer === node && range.startOffset, !range.collapsed && range.endContainer === node && range.endOffset] : [];
        let at = 0;
        cuts.forEach((c, i) => {
          if (c === false || c == null) return;
          emit(clean(t.slice(at, c)), st);
          if (pending) newLine();
          emit(i ? Z : A, st, true);
          at = c;
        });
        emit(clean(t.slice(at)), st);
        return;
      }
      if (node.nodeType !== 1) return;
      if (node.classList.contains('math')) {
        const big = node.classList.contains('math-display'), d = big ? '$$' : '$';
        emit(node.dataset.hwp != null ? `⟪${big ? 'd' : 'i'}${node.dataset.a ? ';' + node.dataset.a : ''}:${node.dataset.hwp}⟫` : d + node.dataset.tex + d, st);
        return;
      }
      if (node.tagName === 'BR') {
        let n = node;
        while (n !== root && !n.nextSibling && !/^(DIV|P)$/.test(n.parentNode.tagName)) n = n.parentNode;
        if (n !== root && n.nextSibling && n.nextSibling.nodeName !== 'DIV') { if (pending) newLine(); newLine(); }
        return;
      }
      const isBlock = node !== root && /^(DIV|P|LI|H\d)$/.test(node.tagName);
      if (isBlock) {
        if (pending || line.runs.some((r) => /[^\uE000\uE001]/.test(r.t))) newLine(); // 커서 표시만 있으면 아직 빈 줄
        const a = Object.keys(ALIGN).find((k) => ALIGN[k] === node.style.textAlign);
        if (a) line.align = a;
      }
      const s2 = node === root ? st : inherit(st, node);
      [...node.childNodes].forEach((c, i) => { marks(node, i, s2); walk(c, s2); });
      marks(node, node.childNodes.length, s2);
      if (isBlock) pending = true;
    };
    walk(root, {});
    return lines.map((l) => (l.align ? `⟦=${l.align}⟧` : '') + l.runs.map((r) => (r.key ? `⟦${r.key}⟧${r.t}⟦/⟧` : r.t)).join('')).join('\n');
  }

  // 선택한 부분만 저장용 문자열로
  function readRange(root, range) {
    let box = document.createElement('div');
    box.append(range.cloneContents());
    let n = range.commonAncestorContainer;
    if (n.nodeType !== 1) n = n.parentNode;
    for (; n !== root && !/^(DIV|P)$/.test(n.tagName); n = n.parentNode) { // 바깥에서 물려받던 글자 모양
      const w = n.cloneNode(false), d = document.createElement('div');
      w.append(...box.childNodes); d.append(w); box = d;
    }
    return read(box);
  }
  // 다른 프로그램에 붙일 글. 수식은 $…$ 로 남겨 다시 붙이면 수식이 된다
  const toText = (src) => plain(src.replace(/⟪([id])[^:⟪⟫]*:([^⟪⟫]*)⟫/g, (t, k, s) => (k === 'd' ? `$$${s}$$` : `$${s}$`)));

  /* 선택한 부분을 src로 바꿔 넣고 커서를 그 뒤에 둔다 */
  function replaceRange(root, range, src) {
    const all = read(root, range), a = all.indexOf(A);
    const z = all.includes(Z) ? all.indexOf(Z) : a;
    if (a < 0) return false;
    // 그 자리에서 열려 있는 글자 모양
    const open = (s) => { const m = (s.match(/⟦(?!=)[^⟦⟧]*⟧/g) || []).pop(); return m && m !== '⟦/⟧' ? m : ''; };
    const before = all.slice(0, a), after = all.slice(z + 1), s1 = open(before), s2 = open(all.slice(0, z));
    const put = src.replace(/[\uE000\uE001]/g, '').replace(/^⟦=[lcrj]⟧/, '');
    fill(root, before + (s1 && '⟦/⟧') + put + s2 + A + after);
    restore(root);
    return true;
  }

  // 줄의 맨 앞(뒤)에 있는 커서에서 앞(뒤)줄과 합친다. 합칠 줄이 없으면 false
  function joinLine(root, range, forward) {
    const all = read(root, range), a = all.indexOf(A);
    if (a < 0) return false;
    const x = all.slice(0, a), y = all.slice(a + 1);
    const x2 = forward ? x : x.replace(/\n(?:⟦=[lcrj]⟧)?((?:⟦[^=⟦⟧][^⟦⟧]*⟧)*)$/, '$1');
    const y2 = forward ? y.replace(/^(⟦\/⟧)?\n(?:⟦=[lcrj]⟧)?/, '$1') : y;
    if (x2 === x && y2 === y) return false;
    fill(root, x2 + A + y2);
    restore(root);
    return true;
  }

  // 범위의 끝이 수식 내부에 걸리면 수식 바깥으로 옮긴다
  function outside(range) {
    const r = range.cloneRange();
    const math = (n) => (n.nodeType === 1 ? n : n.parentElement)?.closest('.math');
    const a = math(range.startContainer), z = math(range.endContainer);
    if (range.collapsed) { if (a) { r.setStartAfter(a); r.collapse(true); } return r; }
    if (a) r.setStartBefore(a);
    if (z) r.setEndAfter(z);
    return r;
  }

  /* 표시 문자를 찾아 지우고 그 자리에 커서/선택을 되돌린다 */
  function restore(root, back) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const found = {};
    let n;
    const nodes = [];
    while ((n = w.nextNode())) nodes.push(n);
    for (const t of nodes) {
      for (;;) {
        const i = t.data.search(/[\uE000\uE001]/);
        if (i < 0) break;
        found[t.data[i]] = [t, i];
        t.deleteData(i, 1);
      }
    }
    const r = document.createRange();
    if (!found[A]) { r.selectNodeContents(root); r.collapse(false); }
    else {
      const p = found[A][0].parentNode.closest('.p');
      if (p && !p.textContent && !p.querySelector('br')) p.append(document.createElement('br'));
      // 수식 바로 앞의 빈 글자에는 커서가 머물지 못하므로 폭 없는 공백을 둔다
      const [t, at] = found[A];
      if (!t.data && !found[Z] && t.nextSibling?.classList?.contains('math')) t.data = ZW;
      r.setStart(t, at);
      if (found[Z]) r.setEnd(...found[Z]); else r.collapse(true);
    }
    root.focus({ preventScroll: true });
    const s = getSelection();
    s.removeAllRanges();
    if (back) s.setBaseAndExtent(r.endContainer, r.endOffset, r.startContainer, r.startOffset);
    else s.addRange(r);
  }

  // 직접 친 $…$ 처럼 아직 수식으로 바뀌지 않은 부분이 있는가
  function needsFill(root, src) {
    const n = (src.match(TOKEN) || []).filter((t) => '$*⟪'.includes(t[0])).length;
    return n !== root.querySelectorAll('.math').length;
  }

  window.Rich = { FONTS, firstFamily, fontKey, plain, hide, isEmpty, mathEl, modernize, texToHwp, fill, read, readRange, replaceRange, joinLine, toText, outside, restore, needsFill };
})();
