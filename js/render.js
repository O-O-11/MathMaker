/* 페이지 조판: 블록을 2단에 배치하고 문제 간격을 계산한다 */
(function () {
  'use strict';
  const { STAGES } = window.Model;
  const MM = 96 / 25.4;

  function h(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  /* 글 + $수식$ + **굵게** 를 DOM으로. 사용자의 글은 항상 텍스트 노드로만 넣는다 */
  function rich(target, src) {
    const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$|\*\*([^*\n]+?)\*\*/g;
    let last = 0, m;
    while ((m = re.exec(src))) {
      if (m.index > last) target.append(src.slice(last, m.index));
      if (m[3] != null) target.append(h('b', '', m[3]));
      else {
        const display = m[1] != null;
        const s = h('span', display ? 'math-display' : 'math');
        window.katex.render(display ? m[1] : '\\displaystyle ' + m[2], s, { displayMode: display, throwOnError: false, errorColor: '#d32f2f' });
        target.append(s);
      }
      last = re.lastIndex;
    }
    if (last < src.length) target.append(src.slice(last));
    return target;
  }

  const field = (cls, src, placeholder) =>
    src.trim() ? rich(h('div', cls), src) : h('div', cls + ' placeholder', placeholder);

  const pad = (n) => String(n).padStart(4, '0');

  function blockEl(b, ctx) {
    const e = h('div', 'blk blk-' + b.type);
    e.dataset.id = b.id;
    if (b.type === 'heading') {
      const row = h('div', 'hd-row');
      row.append(h('span', 'hd-label', b.label), field('hd-title', b.title, '유형 이름'));
      e.append(row);
      if (b.tip.trim()) e.append(field('hd-tip', b.tip, ''));
    } else if (b.type === 'group') {
      const [a, z] = ctx.range;
      const t = field('gr-text', b.text, '다음을 계산하시오.');
      if (a) t.prepend(h('b', 'gr-range', a === z ? `[${pad(a)}] ` : `[${pad(a)} ~ ${pad(z)}] `));
      e.append(t);
    } else if (b.type === 'concept') {
      e.append(field('cc-title', b.title, '개념 제목'), field('cc-text', b.text, '개념 설명을 입력하세요.'));
    } else {
      const head = h('div', 'pb-head');
      head.append(h('span', 'pb-no', pad(ctx.no)));
      if (b.tag) head.append(h('span', 'pb-tag', b.tag));
      if (b.level) head.append(h('span', 'pb-level', b.level));
      e.append(head, field('pb-text', b.text, '문제를 입력하세요.'));
      const im = b.img && ctx.images[b.img];
      if (im) {
        const img = h('img', 'pb-img');
        img.src = im.src; img.alt = '';
        img.style.width = b.imgWidth + '%';
        img.style.aspectRatio = im.w + ' / ' + im.h;
        e.append(img);
      }
      if (b.box.trim()) {
        const box = h('div', 'pb-box');
        box.append(h('span', 'pb-box-title', '보기'), rich(h('div'), b.box));
        e.append(box);
      }
      if (b.choices) {
        const ul = h('div', 'pb-choices');
        b.choices.forEach((c, i) => {
          const li = h('div', 'pb-choice');
          li.append(h('span', 'pb-mark', '①②③④⑤'[i]), rich(h('span'), c));
          ul.append(li);
        });
        e.append(ul);
      }
    }
    return e;
  }

  // 가장 긴 선택지를 기준으로 한 줄에 5 / 3 / 2 / 1개
  function fitChoices(el) {
    const ul = el.querySelector('.pb-choices');
    if (!ul) return;
    ul.style.gridTemplateColumns = 'repeat(5, max-content)';
    const widest = Math.max(...[...ul.children].map((c) => c.getBoundingClientRect().width)) + 6;
    const total = el.getBoundingClientRect().width;
    const n = [5, 3, 2].find((k) => widest * k <= total) || 1;
    ul.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
  }

  /* blocks: [{problem, height, gap}] (px) → 단별 인덱스, 문제당 추가 여백, 넘친 위치 */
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
      if (cols[c].length && !(i > 0 && items[i - 1].keep) && (full || used + need > H + 0.5)) {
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
      if (!probs.length) return 0;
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

  /* 화면 밖 host에서 실제 크기로 조판. 반환한 el은 복제해서 쓴다 */
  function renderPage(book, index, firstNo, host) {
    const page = book.pages[index];
    const s = book.spec;
    const pageNo = book.startPage + index;
    const odd = pageNo % 2 === 1; // 홀수 = 오른쪽 면, 안쪽 여백이 왼쪽
    const el = h('div', 'page ' + (odd ? 'odd' : 'even'));
    const st = el.style;
    st.width = s.width + 'mm'; st.height = s.height + 'mm';
    st.setProperty('--accent', s.accent);
    st.setProperty('--top', s.top + 'mm'); st.setProperty('--bottom', s.bottom + 'mm');
    st.setProperty('--left', (odd ? s.inner : s.outer) + 'mm');
    st.setProperty('--right', (odd ? s.outer : s.inner) + 'mm');
    st.setProperty('--col-gap', s.colGap + 'mm');
    st.fontSize = s.fontSize + 'pt'; st.lineHeight = s.lineHeight;

    const head = h('div', 'pg-head');
    const stage = STAGES[page.stage];
    if (stage.badge) {
      const badge = h('div', 'pg-stage');
      badge.append(h('b', '', stage.badge), page.stage === 'concept' ? '' : '단계');
      head.append(badge);
    }
    head.append(h('div', 'pg-chapter', page.chapter));
    const cols = h('div', 'pg-cols');
    const colEls = [h('div', 'pg-col'), h('div', 'pg-col')];
    cols.append(...colEls);
    const foot = h('div', 'pg-foot');
    foot.append(h('b', '', pageNo), h('span', '', page.chapter));
    el.append(head, cols, foot);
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
      gap: (b.type === 'problem' ? s.minGap + b.space : b.type === 'concept' ? 5 : 3) * MM,
    }));
    const H = colEls[0].getBoundingClientRect().height;
    const L = layout(items, H, page.perCol);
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

  window.Render = { renderPage, layout, h };
})();
