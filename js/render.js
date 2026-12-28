/* 페이지 조판: 블록을 2단에 배치하고 문제 간격을 계산한다 */
(function () {
  'use strict';
  const { STAGES, ACCENT } = window.Model;
  const MM = 96 / 25.4;

  function h(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* 지면에서 바로 고칠 수 있는 글 영역. f = 데이터 안의 위치 */
  function ed(cls, src, f, placeholder) {
    const e = h('div', cls + ' ed');
    e.dataset.f = f;
    e.dataset.ph = placeholder || '';
    return window.Rich.fill(e, src);
  }

  /* 상자 안에서 ㄱ. (가) 로 시작하는 줄은 둘째 줄부터 머리표 뒤에 맞춘다 */
  const HANG = [['hang-g', /^[\s\u200B]*[ㄱ-ㅎ]\./, 1.5], ['hang-k', /^[\s\u200B]*\([가-하]\)/, 2]]; // 너비(em)는 page.css와 같아야 한다
  function hang(root) {
    for (const p of root.querySelectorAll('.pb-box .p, .pb-cond .p')) for (const [cls, re] of HANG) p.classList.toggle(cls, re.test(p.textContent));
  }

  // 블록 아래 기본 간격 (mm)
  const baseGap = (b, spec) => (b.type === 'problem' ? spec.minGap : b.type === 'concept' ? 5 : 3);

  const pad = (n) => String(n).padStart(4, '0');

  function blockEl(b, ctx) {
    const e = h('div', 'blk blk-' + b.type);
    e.dataset.id = b.id;
    if (b.type === 'heading') {
      const row = h('div', 'hd-row');
      row.append(ed('hd-label', b.label, 'label', '번호'), ed('hd-title', b.title, 'title', '유형 이름'));
      e.append(row);
      if (b.showTip) e.append(ed('hd-tip', b.tip, 'tip', '핵심 설명'));
    } else if (b.type === 'group') {
      const [a, z] = ctx.range;
      if (a) e.append(h('b', 'gr-range', a === z ? `[${pad(a)}]` : `[${pad(a)} ~ ${pad(z)}]`));
      e.append(ed('gr-text', b.text, 'text', '다음을 계산하시오.'));
    } else if (b.type === 'concept') {
      e.append(ed('cc-title', b.title, 'title', '개념 제목'), ed('cc-text', b.text, 'text', '개념 설명을 입력하세요.'));
    } else if (b.type === 'text') {
      e.append(ed('tx-text', b.text, 'text', '내용을 입력하세요.'));
    } else {
      const head = h('div', 'pb-head');
      head.append(h('span', 'pb-no', pad(ctx.no)));
      if (b.tag) head.append(h('span', 'pb-tag', b.tag));
      if (b.level) head.append(h('span', 'pb-level', b.level));
      e.append(head, ed('pb-text', b.text, 'text', '문제를 입력하세요.'));
      const im = b.img && ctx.images[b.img];
      if (im) {
        const img = h('img', 'pb-img');
        img.src = im.src; img.alt = '';
        img.style.width = b.imgWidth + '%';
        img.style.aspectRatio = im.w + ' / ' + im.h;
        e.append(img);
      }
      if (b.showCond) {
        const box = h('div', 'pb-cond');
        box.append(ed('', b.cond, 'cond', '(가) …'));
        e.append(box, ed('pb-after', b.after, 'after', '상자 아래에 이어질 글 (없으면 비워 두기)'));
      }
      if (b.showBox) {
        const box = h('div', 'pb-box');
        box.append(h('span', 'pb-box-title', '<보 기>'), ed('', b.box, 'box', 'ㄱ. …'));
        e.append(box);
      }
      if (b.choices) {
        const ul = h('div', 'pb-choices');
        if (b.choiceCols) ul.dataset.cols = b.choiceCols;
        b.choices.forEach((c, i) => {
          const li = h('div', 'pb-choice');
          li.append(h('span', 'pb-mark', '①②③④⑤'[i]), ed('', c, 'choices.' + i, ''));
          ul.append(li);
        });
        e.append(ul);
      }
      if (b.showSol) {
        const sol = h('div', 'pb-sol');
        sol.append(h('span', 'pb-sol-title', '해설'), ed('pb-sol-text', b.sol, 'sol', '해설을 입력하세요.'));
        e.append(sol);
      }
      hang(e);
    }
    return e;
  }

  function objectEl(o, images) {
    const e = h('div', 'obj obj-' + o.kind);
    e.dataset.id = o.id;
    const s = e.style;
    s.left = o.x + 'mm'; s.top = o.y + 'mm'; s.width = o.w + 'mm';
    s[o.kind === 'text' ? 'minHeight' : 'height'] = o.h + 'mm';
    const border = o.stroke && o.line ? `${o.line}mm solid ${o.stroke}` : 'none';
    if (o.kind === 'image') {
      const img = h('img');
      img.src = images[o.img] ? images[o.img].src : ''; img.alt = ''; img.draggable = false;
      e.append(img);
    } else if (o.kind === 'line') {
      const NS = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(NS, 'svg');
      for (const w of [3, o.line || 0.3]) { // 굵은 투명 선은 클릭용
        const l = document.createElementNS(NS, 'line');
        const at = { x1: 0, x2: o.w + 'mm', y1: (o.flip ? o.h : 0) + 'mm', y2: (o.flip ? 0 : o.h) + 'mm', stroke: w === 3 ? 'transparent' : o.stroke || '#333333', 'stroke-width': w + 'mm' };
        for (const k of Object.keys(at)) l.setAttribute(k, at[k]);
        svg.append(l);
      }
      e.append(svg);
    } else if (o.kind === 'table') {
      const t = h('table'), body = h('tbody');
      o.cells.forEach((r, ri) => {
        const tr = h('tr');
        r.forEach((c, ci) => {
          const td = h('td');
          td.style.border = border;
          td.append(ed('', c, `cells.${ri}.${ci}`, ''));
          tr.append(td);
        });
        body.append(tr);
      });
      t.append(body);
      e.append(t);
      s.backgroundColor = o.fill;
    } else {
      s.border = border;
      s.backgroundColor = o.fill;
      if (o.kind === 'ellipse') s.borderRadius = '50%';
      if (o.kind === 'text') e.append(ed('', o.text, 'text', '글상자'));
    }
    return e;
  }

  // 한 줄에 5 / 3 / 2 / 1개. 문제에서 정하지 않았으면 가장 긴 선택지를 기준으로 고른다
  function fitChoices(el) {
    const ul = el.querySelector('.pb-choices');
    if (!ul) return;
    ul.style.gridTemplateColumns = 'repeat(5, max-content)';
    const widths = [...ul.children].map((c) => c.getBoundingClientRect().width + 6);
    const widest = Math.max(...widths);
    const total = el.getBoundingClientRect().width;
    const n = +ul.dataset.cols || [5, 3, 2].find((k) => widest * k <= total) || 1;
    // 같은 너비로 안 들어가는 배열을 골랐으면 칸마다 가장 긴 선택지에 맞춰 너비를 나눈다
    const cols = Array.from({ length: n }, (_, c) => (widest * n <= total ? 1 : Math.max(...widths.filter((_, i) => i % n === c))));
    const sum = cols.reduce((a, b) => a + b, 0);
    ul.style.gridTemplateColumns = cols.map((w) => `minmax(0, ${(w / sum * n).toFixed(3)}fr)`).join(' ');
    // 한글 파일의 탭 자리로 쓰는 둘째 칸부터의 시작 위치 (0~1)
    ul.dataset.tabs = cols.slice(1).map((_, i) => (cols.slice(0, i + 1).reduce((a, b) => a + b, 0) / sum).toFixed(4)).join(' ');
  }

  /* items: [{problem, keep, brk, height, gap}] (px) → 단별 인덱스, 문제당 추가 여백, 넘친 위치 */
  function layout(items, H, perCol) {
    const cols = [[], []];
    const tooTall = [];
    let c = 0, used = 0, count = 0, cut = items.length;
    for (let i = 0; i < items.length; i++) {
      // 제목·지시문은 뒤따르는 첫 문제와 같은 단에 둔다
      let j = i, need = 0;
      while (j < items.length && items[j].keep) { need += items[j].height + items[j].gap; j++; }
      need += j < items.length ? items[j].height : 0;
      const leadsProblem = j < items.length && items[j].problem;
      const full = leadsProblem && count >= perCol;
      if (cols[c].length && (items[i].brk || (!(i > 0 && items[i - 1].keep) && (full || used + need > H + 0.5)))) {
        if (c === 1) { cut = i; break; }
        c++; used = 0; count = 0;
      }
      if (used + items[i].height > H + 0.5) tooTall.push(i);
      cols[c].push(i);
      used += items[i].height + items[i].gap;
      if (items[i].problem) count++;
    }
    const extra = cols.map((col, ci) => {
      const probs = col.filter((i) => items[i].problem);
      if (!probs.length || perCol === Infinity) return 0;
      const sum = (list) => list.reduce((s, i) => s + items[i].height + items[i].gap, 0);
      const free = Math.max(0, H - sum(col)) / probs.length;
      const isLast = cut === items.length && (ci === 1 || !cols[1].length);
      if (!isLast || probs.length >= perCol) return free;
      // 덜 찬 마지막 단은 꽉 찬 단과 같은 간격을 유지
      const others = sum(col) - sum(probs);
      return Math.min(free, Math.max(0, (H - others) / perCol - sum(probs) / probs.length));
    });
    return { cols, extra, cut, tooTall };
  }

  // 테마 색을 지면에 입힌다. 핵심 설명 상자는 기본 테마에서만 정해 둔 연한 초록
  function paint(el, color) {
    el.style.setProperty('--accent', color);
    el.style.setProperty('--tip', color === ACCENT ? 'rgb(134 214 160 / 50%)' : `color-mix(in srgb, ${color} 18%, #fff)`);
  }

  /* 화면 밖 host에서 실제 크기로 조판. 반환한 el은 복제해서 쓴다 */
  function renderPage(book, index, firstNo, host) {
    const page = book.pages[index];
    const s = book.spec;
    const pageNo = book.startPage + index;
    const odd = pageNo % 2 === 1; // 홀수 = 오른쪽 면, 안쪽 여백이 왼쪽
    const el = h('div', 'page ' + (odd ? 'odd' : 'even'));
    const st = el.style;
    st.width = s.width + 'mm'; st.height = s.height + 'mm';
    el.dataset.stage = page.stage;
    paint(el, s.accents[page.stage]);
    st.setProperty('--top', s.top + 'mm'); st.setProperty('--bottom', s.bottom + 'mm');
    st.setProperty('--left', (odd ? s.inner : s.outer) + 'mm');
    st.setProperty('--right', (odd ? s.outer : s.inner) + 'mm');
    st.setProperty('--col-gap', s.colGap + 'mm');
    st.fontSize = s.fontSize + 'pt'; st.lineHeight = s.lineHeight;

    const head = h('div', 'pg-head');
    const stage = STAGES[page.stage];
    if (stage.badge) {
      const badge = h('div', 'pg-stage');
      badge.append(h('b', '', stage.badge), '단계');
      head.append(badge);
    } else if (page.stage === 'concept') {
      head.append(h('div', 'pg-stage')); // 글자 없이 자리만 두어 단원 이름 위치를 유지
    }
    head.append(h('div', 'pg-chapter', page.chapter));
    const cols = h('div', 'pg-cols');
    const colEls = [h('div', 'pg-col'), h('div', 'pg-col')];
    cols.append(...colEls);
    const foot = h('div', 'pg-foot');
    foot.append(h('b', '', pageNo), h('span', '', page.chapter));
    const objs = h('div', 'pg-objs');
    objs.append(...page.objects.map((o) => objectEl(o, book.images)));
    el.append(head, cols, foot, objs);
    host.replaceChildren(el);

    let no = firstNo;
    const nos = page.blocks.map((b) => (b.type === 'problem' ? no++ : 0));
    const els = page.blocks.map((b, i) => {
      let range = [0, 0];
      if (b.type === 'group') {
        let j = i + 1;
        while (j < nos.length && nos[j]) j++;
        if (j > i + 1) range = [nos[i + 1], nos[j - 1]];
      }
      return blockEl(b, { no: nos[i], range, images: book.images });
    });
    colEls[0].append(...els);
    els.forEach(fitChoices);
    const items = page.blocks.map((b, i) => ({
      problem: b.type === 'problem',
      keep: b.type === 'heading' || b.type === 'group',
      height: els[i].getBoundingClientRect().height,
      brk: b.brk,
      gap: Math.max(0, baseGap(b, s) + b.space) * MM,
    }));
    const H = colEls[0].getBoundingClientRect().height;
    const L = layout(items, H, page.auto ? page.perCol : Infinity);
    colEls[0].replaceChildren();
    L.cols.forEach((col, c) => col.forEach((i) => {
      els[i].style.marginBottom = items[i].gap + (items[i].problem ? L.extra[c] : 0) + 'px';
      colEls[c].append(els[i]);
    }));
    host.replaceChildren();
    return {
      el, nextNo: no,
      overflow: page.blocks.slice(L.cut).map((b) => b.id),
      tooTall: L.tooTall.map((i) => page.blocks[i].id),
    };
  }

  window.Render = { renderPage, hang, HANG, paint, layout, baseGap, h };
})();
