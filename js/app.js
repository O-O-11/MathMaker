/* 편집기 동작 */
(function () {
  'use strict';
  const { STAGES, DEFAULT_SPEC, SPEC_LIMITS, MAKERS, uid, clone, newPage, nextTypeLabel, sampleBook, normalize } = window.Model;
  const { renderPage, h } = window.Render;
  const $ = (id) => document.getElementById(id);
  const MM = 96 / 25.4;
  const THUMB_W = 160;

  let book = sampleBook();
  let cur = book.pages[0].id;   // 선택된 페이지
  let sel = null;               // 선택된 블록
  let zoom = 0;                 // 0 = 폭 맞춤
  let past = [], future = [];
  let lastKey = '', lastTime = 0;
  let cache = new Map();        // 페이지 id → 조판 결과

  const pageIndex = () => Math.max(0, book.pages.findIndex((p) => p.id === cur));
  const page = () => book.pages[pageIndex()];
  const block = () => page().blocks.find((b) => b.id === sel) || null;

  /* ---------- 변경 / 실행 취소 ---------- */
  const snap = () => ({ book: clone(book), cur, sel });
  // key가 같고 연달아 들어온 입력은 한 번의 실행 취소로 묶는다
  function change(fn, key) {
    const now = Date.now();
    if (!key || key !== lastKey || now - lastTime > 1000) {
      past.push(snap());
      if (past.length > 100) past.shift();
    }
    future = [];
    lastKey = key || ''; lastTime = now;
    fn();
    refresh(!key);
    scheduleSave();
  }
  function travel(from, to) {
    if (!from.length) return;
    to.push(snap());
    ({ book, cur, sel } = from.pop());
    lastKey = '';
    refresh(true);
    scheduleSave();
  }
  const undo = () => travel(past, future);
  const redo = () => travel(future, past);

  /* ---------- 그리기 ---------- */
  function typeset() {
    let no = book.startNo;
    const next = new Map();
    const spec = JSON.stringify(book.spec);
    book.pages.forEach((p, i) => {
      const key = JSON.stringify(p) + no + '/' + (book.startPage + i) + spec;
      let r = cache.get(p.id);
      if (!r || r.key !== key) {
        r = renderPage(book, i, no, $('measure'));
        r.key = key;
      }
      next.set(p.id, r);
      no = r.nextNo;
    });
    cache = next;
  }

  function refresh(withPanel) {
    if (!book.pages.some((p) => p.id === cur)) cur = book.pages[0].id;
    if (sel && !block()) sel = null;
    typeset();
    drawThumbs();
    drawSheet();
    if (withPanel) drawPanel();
    if (document.activeElement !== $('title')) $('title').value = book.title;
    $('undo').disabled = !past.length;
    $('redo').disabled = !future.length;
  }

  function drawThumbs() {
    const box = $('thumbs');
    const old = new Map([...box.children].map((e) => [e.dataset.id, e]));
    const scale = THUMB_W / (book.spec.width * MM);
    const list = book.pages.map((p, i) => {
      const r = cache.get(p.id);
      let t = old.get(p.id);
      if (!t) {
        t = h('div', 'thumb');
        t.dataset.id = p.id;
        t.draggable = true;
        const add = h('button', 'thumb-add', '+');
        add.title = '이 뒤에 내지 추가';
        t.append(h('span', 'thumb-no'), h('button', 'thumb-view'), add);
      }
      t.querySelector('.thumb-no').textContent = book.startPage + i;
      const view = t.querySelector('.thumb-view');
      if (t._r !== r) {
        t._r = r;
        const c = r.el.cloneNode(true);
        c.style.transform = `scale(${scale})`;
        view.style.width = THUMB_W + 'px';
        view.style.height = book.spec.height * MM * scale + 'px';
        view.replaceChildren(c);
        t.querySelector('.thumb-warn')?.remove();
        if (r.overflow.length || r.tooTall.length) t.append(h('span', 'thumb-warn', '넘침'));
      }
      view.setAttribute('aria-label', `${book.startPage + i}쪽, ${STAGES[p.stage].name}`);
      view.setAttribute('aria-current', p.id === cur ? 'page' : 'false');
      t.classList.toggle('on', p.id === cur);
      return t;
    });
    // 순서가 그대로면 DOM을 건드리지 않아 포커스가 유지된다
    if (list.length !== box.children.length || list.some((e, i) => box.children[i] !== e)) box.replaceChildren(...list);
  }

  function drawSheet() {
    const r = cache.get(cur);
    const w = book.spec.width * MM, ht = book.spec.height * MM;
    const z = zoom || Math.min(2, Math.max(0.2, ($('canvas').clientWidth - 48) / w));
    const c = r.el.cloneNode(true);
    c.style.transform = `scale(${z})`;
    $('sheet').style.width = w * z + 'px';
    $('sheet').style.height = ht * z + 'px';
    $('sheet').replaceChildren(c);
    $('sheet').dataset.z = z;
    $('zoom').textContent = Math.round(z * 100) + '%';
    markSel();
    const warn = $('warn');
    warn.hidden = !r.overflow.length && !r.tooTall.length;
    warn.firstElementChild.textContent = r.overflow.length
      ? `블록 ${r.overflow.length}개가 지면에 들어가지 않아 보이지 않습니다.`
      : '한 단보다 긴 블록이 있어 아래가 잘립니다. 내용이나 여백을 줄여 주세요.';
    $('spill').hidden = !r.overflow.length;
  }
  function markSel() {
    for (const e of $('sheet').querySelectorAll('.blk')) e.classList.toggle('on', e.dataset.id === sel);
  }

  /* ---------- 오른쪽 편집 패널 ---------- */
  function input(label, value, on, attrs) {
    const wrap = h('label', 'f');
    const a = attrs || {};
    const e = h(a.tag || 'input');
    if (a.options) for (const [v, t] of a.options) e.append(new Option(t, v));
    for (const [k, v] of Object.entries(a)) if (k !== 'tag' && k !== 'options') e.setAttribute(k, v);
    e.value = value;
    e.addEventListener('input', () => on(e.value, e));
    wrap.append(h('span', '', label), e);
    return wrap;
  }
  const button = (text, fn, cls) => {
    const b = h('button', cls || '', text);
    b.addEventListener('click', fn);
    return b;
  };
  const row = (...kids) => { const r = h('div', 'row'); r.append(...kids); return r; };
  const clampNum = (v, lo, hi) => (v.trim() !== '' && Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : null);

  const SNIPS = [
    ['분수', '\\frac{', '}{}'], ['거듭제곱', '^{', '}'], ['아래첨자', '_{', '}'], ['루트', '\\sqrt{', '}'],
    ['≤', '\\le ', ''], ['≥', '\\ge ', ''], ['≠', '\\ne ', ''], ['×', '\\times ', ''],
    ['∑', '\\sum_{k=1}^{n} ', ''], ['∫', '\\int_{a}^{b} ', ''], ['lim', '\\lim_{x \\to 0} ', ''], ['벡터', '\\overrightarrow{', '}'],
  ];
  let lastField = null;
  function insertSnippet(pre, post) {
    const e = lastField;
    if (!e || !e.isConnected) return;
    const { selectionStart: a, selectionEnd: z, value } = e;
    // 앞쪽 $ 개수가 홀수면 이미 수식 안이다
    const inside = (value.slice(0, a).match(/\$/g) || []).length % 2 === 1;
    const l = (inside ? '' : '$') + pre, r = post + (inside ? '' : '$');
    e.focus();
    e.setRangeText(l + value.slice(a, z) + r, a, z, 'end');
    e.selectionStart = e.selectionEnd = z + l.length;
    e.dispatchEvent(new Event('input'));
  }

  function drawPanel() {
    const P = $('panel');
    const p = page(), b = block();
    const top = P.dataset.sel === String(sel) ? P.scrollTop : 0;
    P.dataset.sel = String(sel);
    const kids = [];

    if (b) {
      const s = h('section');
      const set = (k) => (v) => change(() => { block()[k] = v; }, b.id + k);
      const area = (label, k, rows, ph) => input(label, b[k], set(k), { tag: 'textarea', rows, 'data-k': k, placeholder: ph || '' });
      s.append(h('h2', '', { problem: '문제', heading: '유형 제목', group: '지시문', concept: '개념 상자' }[b.type] + ' 편집'));
      const keys = h('div', 'keys');
      for (const [t, pre, post] of SNIPS) {
        const k = button(t, () => insertSnippet(pre, post));
        k.addEventListener('mousedown', (e) => e.preventDefault());
        keys.append(k);
      }
      if (b.type === 'heading') {
        s.append(input('번호', b.label, set('label')), input('유형 이름', b.title, set('title'), { 'data-k': 'title' }), area('핵심 설명 (선택)', 'tip', 3), keys);
      } else if (b.type === 'group') {
        s.append(area('지시문', 'text', 3, '다음을 계산하시오.'), keys, h('p', 'hint', '문제 번호 범위는 자동으로 붙습니다.'));
      } else if (b.type === 'concept') {
        s.append(input('제목', b.title, set('title')), area('설명', 'text', 10), keys);
      } else {
        s.append(area('문제', 'text', 6, '예) $x^2-3x+2=0$의 두 근의 합을 구하시오.'), keys,
          h('p', 'hint', '수식은 $ $ 사이에, 가운데 정렬 수식은 $$ $$ 사이에 LaTeX로 씁니다. 굵게는 **글자**.'));
        const chk = h('label', 'check');
        const c = h('input'); c.type = 'checkbox'; c.checked = !!b.choices;
        c.addEventListener('change', () => change(() => {
          const t = block();
          if (!c.checked) t.oldChoices = t.choices; // 다시 켜면 되살린다
          t.choices = c.checked ? (t.oldChoices || ['', '', '', '', '']) : null;
        }));
        chk.append(c, '객관식 (5지선다)');
        s.append(chk);
        if (b.choices) {
          b.choices.forEach((v, i) => {
            const d = h('div', 'choice');
            const e = h('input'); e.value = v; e.setAttribute('aria-label', `선택지 ${i + 1}`);
            e.addEventListener('input', () => change(() => { block().choices[i] = e.value; }, b.id + 'c' + i));
            d.append('①②③④⑤'[i], e);
            s.append(d);
          });
        }
        s.append(area('보기 상자 (선택)', 'box', 3, 'ㄱ. …'));
        s.append(row(
          input('표시', b.tag, set('tag'), { tag: 'select', options: [['', '없음'], ['대표문제', '대표문제'], ['중요', '중요'], ['서술형', '서술형']] }),
          input('난이도', b.level, set('level'), { tag: 'select', options: [['', '없음'], ['하', '하'], ['중', '중'], ['상', '상']] }),
        ));
        s.append(input('추가 풀이 공간 (mm)', b.space, (v) => {
          const n = clampNum(v, 0, 200);
          if (n !== null) change(() => { block().space = n; }, b.id + 'space');
        }, { type: 'number', min: 0, max: 200, step: 5 }));
        const pick = h('input'); pick.type = 'file'; pick.accept = 'image/*'; pick.hidden = true;
        pick.addEventListener('change', () => pick.files[0] && addImage(pick.files[0], b.id));
        const imgs = row(button(b.img ? '그림 바꾸기' : '그림 넣기', () => pick.click()));
        if (b.img) imgs.append(button('그림 빼기', () => change(() => { block().img = ''; })));
        s.append(imgs, pick, h('p', 'hint', '캡처한 그림은 Ctrl+V로 바로 붙여넣을 수 있습니다.'));
        if (b.img) s.append(input('그림 너비', b.imgWidth, (v) => change(() => { block().imgWidth = +v; }, b.id + 'iw'), { type: 'range', min: 10, max: 100 }));
      }
      const i = p.blocks.indexOf(b);
      const up = button('↑ 위로', () => moveBlock(-1)); up.disabled = i === 0;
      const down = button('↓ 아래로', () => moveBlock(1)); down.disabled = i === p.blocks.length - 1;
      s.append(row(up, down, button('복제', () => change(() => {
        const c = clone(block()); c.id = uid();
        page().blocks.splice(i + 1, 0, c); sel = c.id;
      })), button('삭제', removeBlock, 'danger')));
      kids.push(s);
    } else {
      const s = h('section');
      s.append(h('h2', '', '블록 편집'), h('p', 'hint', '지면에서 문제나 제목을 클릭하면 여기서 내용을 고칠 수 있습니다.'));
      kids.push(s);
    }

    const g = h('section');
    g.append(h('h2', '', `페이지 설정 (${book.startPage + pageIndex()}쪽)`));
    g.append(input('단원명', p.chapter, (v) => change(() => { page().chapter = v; }, p.id + 'ch'), { placeholder: '예) 01 다항식의 연산' }));
    g.append(row(
      input('단계', p.stage, (v) => change(() => { const q = page(); q.stage = v; q.perCol = STAGES[v].perCol; }), { tag: 'select', options: Object.entries(STAGES).map(([k, v]) => [k, v.name]) }),
      input('단당 문제 수', p.perCol, (v) => {
        const n = clampNum(v, 1, 20);
        if (n !== null) change(() => { page().perCol = Math.round(n); }, p.id + 'pc');
      }, { type: 'number', min: 1, max: 20 }),
    ));
    g.append(h('p', 'hint', '단당 문제 수를 줄이면 문제 사이 풀이 공간이 넓어집니다.'));
    g.append(h('p', 'hint', '페이지 복제, 이동, 삭제는 왼쪽 미리보기에서 우클릭하세요.'));
    kids.push(g);
    P.replaceChildren(...kids);
    P.scrollTop = top;
  }

  /* ---------- 블록 / 페이지 조작 ---------- */
  function select(id, focus) {
    sel = id;
    lastKey = '';
    markSel();
    drawPanel();
    if (focus) ($('panel').querySelector('[data-k=text], [data-k=title]') || {}).focus?.();
  }
  function addBlock(type) {
    change(() => {
      const b = MAKERS[type](type === 'heading' ? { label: nextTypeLabel(book) } : undefined);
      const list = page().blocks;
      const i = list.findIndex((x) => x.id === sel);
      list.splice(i < 0 ? list.length : i + 1, 0, b);
      sel = b.id;
    });
    $('panel').querySelector('[data-k=text], [data-k=title]')?.focus();
  }
  function moveBlock(d) {
    change(() => {
      const list = page().blocks, i = list.findIndex((x) => x.id === sel);
      if (i + d < 0 || i + d >= list.length) return;
      list.splice(i + d, 0, list.splice(i, 1)[0]);
    });
  }
  function removeBlock() {
    change(() => {
      const list = page().blocks, i = list.findIndex((x) => x.id === sel);
      list.splice(i, 1);
      sel = (list[i] || list[i - 1] || {}).id || null;
    });
  }
  function goPage(id) {
    if (id === cur) return;
    cur = id; sel = null; lastKey = '';
    refresh(true);
    $('canvas').scrollTop = 0;
    showThumb();
  }
  const showThumb = () => $('thumbs').querySelector('.thumb.on')?.scrollIntoView({ block: 'nearest' });
  function insertPage(stage, at) {
    change(() => {
      const prev = book.pages[at - 1];
      const p = newPage(stage, prev ? prev.chapter : '', book);
      book.pages.splice(at, 0, p);
      cur = p.id; sel = null;
    });
    $('canvas').scrollTop = 0;
    showThumb();
  }
  function removePage() {
    if (book.pages.length < 2) return;
    change(() => {
      const i = pageIndex();
      book.pages.splice(i, 1);
      cur = book.pages[Math.min(i, book.pages.length - 1)].id; sel = null;
    });
  }
  const freshCopy = (p) => {
    const c = clone(p);
    c.id = uid();
    c.blocks.forEach((b) => { b.id = uid(); });
    return c;
  };
  function duplicatePage() {
    change(() => {
      const c = freshCopy(page());
      book.pages.splice(pageIndex() + 1, 0, c);
      cur = c.id; sel = null;
    });
    showThumb();
  }
  function movePage(d) {
    const i = pageIndex(), to = i + d;
    if (to < 0 || to >= book.pages.length) return;
    change(() => { book.pages.splice(to, 0, book.pages.splice(i, 1)[0]); });
    showThumb();
  }
  let clip = null; // 복사한 페이지. 다른 문제집에도 붙일 수 있게 그림까지 담는다
  function copyPage() {
    const p = clone(page()), images = {};
    for (const b of p.blocks) if (b.img && book.images[b.img]) images[b.img] = clone(book.images[b.img]);
    clip = { page: p, images };
  }
  function cutPage() {
    if (book.pages.length < 2) return;
    copyPage();
    removePage();
  }
  function pastePage() {
    if (!clip) return;
    change(() => {
      const c = freshCopy(clip.page);
      Object.assign(book.images, clone(clip.images));
      book.pages.splice(pageIndex() + 1, 0, c);
      cur = c.id; sel = null;
    });
    showThumb();
  }
  $('spill').addEventListener('click', () => {
    const ids = new Set(cache.get(cur).overflow);
    change(() => {
      const p = page();
      const moved = p.blocks.filter((b) => ids.has(b.id));
      p.blocks = p.blocks.filter((b) => !ids.has(b.id));
      const n = { id: uid(), stage: p.stage, chapter: p.chapter, perCol: p.perCol, blocks: moved };
      book.pages.splice(pageIndex() + 1, 0, n);
      cur = n.id; sel = null;
    });
    showThumb();
  });

  function addImage(file, blockId) {
    const rd = new FileReader();
    rd.onerror = () => alert('그림을 읽지 못했습니다.');
    rd.onload = () => {
      const im = new Image();
      im.onerror = () => alert('지원하지 않는 그림 형식입니다.');
      im.onload = () => {
        // 읽는 동안 다른 곳을 선택했더라도 원래 문제에 넣는다
        const target = book.pages.flatMap((p) => p.blocks).find((b) => b.id === blockId);
        if (!target) return;
        change(() => {
          const id = uid();
          book.images[id] = { src: rd.result, w: im.naturalWidth || 300, h: im.naturalHeight || 200 };
          target.img = id;
        });
      };
      im.src = rd.result;
    };
    rd.readAsDataURL(file);
  }

  /* ---------- 내지 추가 메뉴 ---------- */
  let menuAt = 0, menuFrom = null;
  function openMenu(anchor, at) {
    menuAt = at; menuFrom = anchor;
    const m = $('menu');
    m.replaceChildren(...Object.entries(STAGES).map(([k, s]) => {
      const b = button(s.name, () => { closeMenu(); insertPage(k, menuAt); });
      b.setAttribute('role', 'menuitem');
      b.append(h('small', '', s.desc));
      return b;
    }));
    const r = anchor.getBoundingClientRect();
    m.classList.remove('ctx');
    placeMenu(r.right + 8, r.top);
  }
  function placeMenu(x, y) {
    const m = $('menu');
    m.hidden = false;
    m.style.left = Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8)) + 'px';
    m.style.top = Math.max(8, Math.min(y, innerHeight - m.offsetHeight - 8)) + 'px';
    m.querySelector('button:not(:disabled)').focus();
  }
  const focusThumb = () => $('thumbs').querySelector('.thumb.on .thumb-view')?.focus();
  function openPageMenu(x, y) {
    const i = pageIndex(), n = book.pages.length;
    const m = $('menu');
    menuFrom = $('thumbs').querySelector('.thumb.on .thumb-view');
    const item = (text, key, fn, off, cls) => {
      const b = button(text, () => { closeMenu(); fn(); focusThumb(); }, cls);
      b.setAttribute('role', 'menuitem');
      b.disabled = !!off;
      if (key) b.append(h('small', '', key));
      return b;
    };
    const add = button('새 내지 추가…', () => openMenu($('thumbs').querySelector('.thumb.on'), i + 1));
    add.setAttribute('role', 'menuitem');
    m.replaceChildren(
      item('잘라내기', 'Ctrl+X', cutPage, n < 2), item('복사', 'Ctrl+C', copyPage), item('붙여넣기', 'Ctrl+V', pastePage, !clip),
      h('hr'),
      add, item('페이지 복제', 'Ctrl+D', duplicatePage),
      h('hr'),
      item('위로 이동', '', () => movePage(-1), i === 0), item('아래로 이동', '', () => movePage(1), i === n - 1),
      h('hr'),
      item('페이지 삭제', 'Delete', removePage, n < 2, 'danger'),
    );
    m.classList.add('ctx');
    placeMenu(x, y);
  }
  const closeMenu = () => { $('menu').hidden = true; };
  $('add').addEventListener('click', () => openMenu($('add'), book.pages.length));
  document.addEventListener('pointerdown', (e) => { if (!$('menu').contains(e.target)) closeMenu(); });
  $('menu').addEventListener('keydown', (e) => {
    const list = [...$('menu').querySelectorAll('button:not(:disabled)')], i = list.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') list[(i + 1) % list.length].focus();
    else if (e.key === 'ArrowUp') list[(i - 1 + list.length) % list.length].focus();
    else if (e.key === 'Escape') { closeMenu(); menuFrom?.focus(); }
    else return;
    e.preventDefault(); e.stopPropagation();
  });

  /* ---------- 썸네일: 선택, 끌어서 순서 변경 ---------- */
  const T = $('thumbs');
  const thumbOf = (e) => e.target.closest?.('.thumb');
  T.addEventListener('click', (e) => {
    const t = thumbOf(e);
    if (!t) return;
    if (e.target.closest('.thumb-add')) openMenu(e.target, book.pages.findIndex((p) => p.id === t.dataset.id) + 1);
    else goPage(t.dataset.id);
  });
  T.addEventListener('contextmenu', (e) => {
    const t = thumbOf(e);
    if (!t) return;
    e.preventDefault();
    goPage(t.dataset.id);
    openPageMenu(e.clientX, e.clientY);
  });
  T.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey) {
      const act = { c: copyPage, x: cutPage, v: pastePage, d: duplicatePage }[e.key.toLowerCase()];
      if (act) { e.preventDefault(); act(); focusThumb(); }
      return;
    }
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (d) {
      const p = book.pages[pageIndex() + d];
      if (p) { goPage(p.id); T.querySelector('.thumb.on .thumb-view').focus(); }
      e.preventDefault();
    } else if (e.key === 'Delete') { removePage(); focusThumb(); }
  });
  let dragId = null;
  const clearDrop = () => T.querySelectorAll('.thumb').forEach((t) => t.classList.remove('drop-before', 'drop-after'));
  const isAfter = (t, e) => { const r = t.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; };
  T.addEventListener('dragstart', (e) => {
    dragId = thumbOf(e)?.dataset.id || null;
    if (dragId) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); }
  });
  T.addEventListener('dragover', (e) => {
    const t = thumbOf(e);
    if (!dragId || !t) return;
    e.preventDefault();
    clearDrop();
    t.classList.add(isAfter(t, e) ? 'drop-after' : 'drop-before');
  });
  T.addEventListener('drop', (e) => {
    const t = thumbOf(e);
    if (!dragId || !t) return;
    e.preventDefault();
    const id = dragId, target = t.dataset.id, after = isAfter(t, e);
    if (id === target) return;
    change(() => {
      const moved = book.pages.splice(book.pages.findIndex((p) => p.id === id), 1)[0];
      book.pages.splice(book.pages.findIndex((p) => p.id === target) + (after ? 1 : 0), 0, moved);
      if (cur !== id) sel = null;
      cur = id;
    });
  });
  T.addEventListener('dragend', () => { dragId = null; clearDrop(); });

  /* ---------- 지면 ---------- */
  $('canvas').addEventListener('click', (e) => select(e.target.closest('.blk')?.dataset.id || null));
  $('canvas').addEventListener('dblclick', (e) => { const b = e.target.closest('.blk'); if (b) select(b.dataset.id, true); });
  $('panel').addEventListener('focusin', (e) => { if (e.target.matches('textarea, input:not([type]), .choice input')) lastField = e.target; });
  $('tools').addEventListener('click', (e) => { const t = e.target.dataset.add; if (t) addBlock(t); });
  const setZoom = (d) => { zoom = Math.min(3, Math.max(0.3, Math.round((+$('sheet').dataset.z + d) * 10) / 10)); drawSheet(); };
  $('zoom-in').addEventListener('click', () => setZoom(0.1));
  $('zoom-out').addEventListener('click', () => setZoom(-0.1));
  $('zoom-fit').addEventListener('click', () => { zoom = 0; drawSheet(); });
  window.addEventListener('resize', () => { if (!zoom) drawSheet(); });

  document.addEventListener('paste', (e) => {
    const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f && block()?.type === 'problem') { e.preventDefault(); addImage(f, sel); }
  });
  document.addEventListener('keydown', (e) => {
    if ($('dlg').open) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if (k === 'y') { e.preventDefault(); redo(); }
      else if (k === 's') { e.preventDefault(); saveFile(); }
      return;
    }
    if (e.target.closest('input, textarea, select, #side, #menu')) return;
    if (k === 'delete' && sel) removeBlock();
    if (k === 'escape') select(null);
  });

  /* ---------- 저장 ---------- */
  function status(t, bad) { $('status').textContent = t; $('status').classList.toggle('bad', !!bad); }
  const db = new Promise((ok, no) => {
    const r = indexedDB.open('mathmaker', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('books');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  db.catch(() => {});
  // 실행 취소용으로 남겨 둔, 더는 쓰지 않는 그림은 저장에서 뺀다
  function exportBook() {
    const used = new Set(book.pages.flatMap((p) => p.blocks.map((b) => b.img)));
    return { ...book, images: Object.fromEntries(Object.entries(book.images).filter(([id]) => used.has(id))) };
  }
  let timer = 0;
  function scheduleSave() {
    status('저장 중…');
    clearTimeout(timer);
    timer = setTimeout(autosave, 400);
  }
  async function autosave() {
    clearTimeout(timer); timer = 0;
    try {
      const d = await db;
      await new Promise((ok, no) => {
        const tx = d.transaction('books', 'readwrite');
        tx.objectStore('books').put(exportBook(), 'current');
        tx.oncomplete = ok;
        tx.onerror = tx.onabort = () => no(tx.error);
      });
      if (!timer) status('이 브라우저에 자동 저장됨');
    } catch (err) {
      status('자동 저장 실패: 파일로 저장해 주세요', true);
    }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden && timer) autosave(); });
  window.addEventListener('beforeunload', (e) => { if (timer) { autosave(); e.preventDefault(); } });

  function saveFile() {
    const a = h('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(exportBook())], { type: 'application/json' }));
    a.download = (book.title.replace(/[\\/:*?"<>|]/g, '_').trim() || '문제집') + '.mathbook.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  function replaceBook(b) { change(() => { book = b; cur = b.pages[0].id; sel = null; }); }

  $('title').addEventListener('input', (e) => change(() => { book.title = e.target.value; }, 'title'));
  $('undo').addEventListener('click', undo);
  $('redo').addEventListener('click', redo);
  $('save').addEventListener('click', saveFile);
  $('open').addEventListener('click', () => $('file').click());
  $('file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try { replaceBook(normalize(JSON.parse(await f.text()))); }
    catch (err) { alert('파일을 열지 못했습니다. MathMaker에서 저장한 파일인지 확인해 주세요.'); }
  });
  $('new').addEventListener('click', () => {
    if (!confirm('새 문제집을 시작할까요? 지금 문제집을 남기려면 먼저 파일로 저장하세요.')) return;
    replaceBook(normalize({ pages: [newPage('B')], spec: book.spec }));
  });

  /* ---------- 규격 설정 ---------- */
  $('settings').addEventListener('click', () => {
    const d = $('dlg');
    const draft = { ...book.spec, startNo: book.startNo, startPage: book.startPage };
    const limits = { ...SPEC_LIMITS, startNo: [1, 9999], startPage: [1, 9999] };
    const names = {
      width: '판형 너비 (mm)', height: '판형 높이 (mm)', top: '위 여백 (mm)', bottom: '아래 여백 (mm)',
      inner: '안쪽(제본) 여백 (mm)', outer: '바깥 여백 (mm)', colGap: '단 사이 간격 (mm)', minGap: '문제 사이 최소 간격 (mm)',
      fontSize: '본문 글자 크기 (pt)', lineHeight: '줄 간격 (배)', startNo: '시작 문제 번호', startPage: '시작 쪽 번호',
    };
    const form = h('form'); form.method = 'dialog';
    const fill = () => {
      const g = h('div', 'grid2');
      for (const k of Object.keys(names)) {
        const [min, max] = limits[k];
        g.append(input(names[k], draft[k], (v) => { draft[k] = v; }, { type: 'number', required: '', min, max, step: /^start/.test(k) ? 1 : k === 'lineHeight' ? 0.05 : 0.5 }));
      }
      g.append(input('강조 색', draft.accent, (v) => { draft.accent = v; }, { type: 'color' }));
      return g;
    };
    let g = fill();
    const reset = button('기본값으로', () => { Object.assign(draft, DEFAULT_SPEC); const n = fill(); g.replaceWith(n); g = n; });
    const cancel = button('취소', () => d.close());
    reset.type = cancel.type = 'button';
    const end = h('div', 'end');
    end.append(reset, cancel, h('button', 'primary', '적용'));
    form.append(h('h2', '', '규격 설정'), h('p', 'hint', '판형 220×297mm는 쎈 고등 수학의 서점 표기 크기입니다. 여백과 글자 크기는 책을 재 보고 맞춰 주세요.'), g, end);
    form.addEventListener('submit', () => change(() => {
      for (const k of Object.keys(SPEC_LIMITS)) book.spec[k] = +draft[k];
      book.spec.accent = draft.accent;
      book.startNo = +draft.startNo; book.startPage = +draft.startPage;
    }));
    d.replaceChildren(form);
    d.showModal();
  });

  /* ---------- PDF / 인쇄 ---------- */
  const pageRule = document.head.appendChild(h('style'));
  function preparePrint() {
    pageRule.textContent = `@page { size: ${book.spec.width}mm ${book.spec.height}mm; margin: 0; }`;
    $('print').replaceChildren(...book.pages.map((p) => cache.get(p.id).el.cloneNode(true)));
  }
  window.addEventListener('beforeprint', preparePrint);
  window.addEventListener('afterprint', () => $('print').replaceChildren());
  $('pdf').addEventListener('click', () => {
    const bad = book.pages.map((p, i) => [cache.get(p.id), book.startPage + i])
      .filter(([r]) => r.overflow.length || r.tooTall.length).map(([, n]) => n + '쪽');
    if (bad.length && !confirm(`${bad.join(', ')}에 지면을 넘친 내용이 있어 인쇄에서 빠지거나 잘립니다. 그래도 인쇄할까요?`)) return;
    preparePrint(); // @page 크기는 인쇄 창이 열리기 전에 정해져 있어야 한다
    window.print();
  });

  /* ---------- 시작 ---------- */
  // 글꼴이 늦게 도착하면 글 높이가 달라지므로 다시 조판
  document.fonts.addEventListener('loadingdone', () => { cache.clear(); refresh(false); });
  (async () => {
    let note = '';
    try {
      const d = await db;
      const saved = await new Promise((ok, no) => {
        const r = d.transaction('books').objectStore('books').get('current');
        r.onsuccess = () => ok(r.result);
        r.onerror = () => no(r.error);
      });
      if (saved) { book = normalize(saved); cur = book.pages[0].id; }
    } catch (err) { note = '자동 저장을 쓸 수 없습니다. 파일로 저장해 주세요'; }
    refresh(true);
    if (note) status(note, true);
  })();
})();
