/* 편집기 동작 */
(function () {
  'use strict';
  const { STAGES, ACCENT, eachStage, DEFAULT_SPEC, SPEC_LIMITS, MAKERS, OBJECTS, newObject, uid, clone, newPage, nextTypeLabel, sampleBook, normalize } = window.Model;
  const { renderPage, paint, h } = window.Render;
  const Rich = window.Rich;
  const $ = (id) => document.getElementById(id);
  const MM = 96 / 25.4;
  const THUMB_W = 160;

  let book = sampleBook();
  let cur = book.pages[0].id;   // 선택된 페이지
  let sel = null;               // 선택된 블록이나 개체
  let zoom = 0;                 // 0 = 폭 맞춤
  let past = [], future = [];
  let lastKey = '', lastTime = 0;
  let cache = new Map();        // 페이지 id → 조판 결과

  const pageIndex = () => Math.max(0, book.pages.findIndex((p) => p.id === cur));
  const page = () => book.pages[pageIndex()];
  const node = () => findNode(sel);

  /* ---------- 변경 / 실행 취소 ---------- */
  const snap = () => ({ book: clone(book), cur, sel });
  // key가 같고 연달아 들어온 입력은 한 번의 실행 취소로 묶는다
  // live면 지면을 갈아 끼우지 않는다(글 입력 중)
  function change(fn, key, live) {
    const now = Date.now();
    if (!key || key !== lastKey || now - lastTime > 1000) {
      past.push(snap());
      if (past.length > 100) past.shift();
    }
    future = [];
    lastKey = key || ''; lastTime = now;
    fn();
    refresh(!key, live);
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

  function refresh(withPanel, live) {
    if (!book.pages.some((p) => p.id === cur)) cur = book.pages[0].id;
    if (sel && !node()) sel = null;
    typeset();
    paintUi(book.spec.accents[page().stage]);
    drawThumbs();
    if (live) syncSheet(); else drawSheet();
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

  // 한글 조합 중이거나 수식 창, 문자표가 열려 있으면 커서 자리를 지키려고 다시 그리기를 미룬다
  let picking = false; // 문자표가 열려 있음
  const holding = () => composing || picking || $('eqdlg').open;
  function drawSheet() {
    if (holding() && $('sheet').firstChild) { redrawLater = true; return; }
    const r = cache.get(cur);
    const caret = captureCaret();
    const w = book.spec.width * MM, ht = book.spec.height * MM;
    const z = zoom || Math.min(2, Math.max(0.2, ($('canvas').clientWidth - 48) / w));
    const c = r.el.cloneNode(true);
    c.style.transform = `scale(${z})`;
    makeEditable(c);
    $('sheet').style.width = w * z + 'px';
    $('sheet').style.height = ht * z + 'px';
    $('sheet').dataset.z = z;
    $('sheet').replaceChildren(c, h('div'));
    $('sheet').lastChild.id = 'over';
    $('zoom').textContent = Math.round(z * 100) + '%';
    redrawLater = false;
    restoreCaret(caret);
    markSel();
    drawWarn();
  }
  function makeEditable(root) {
    for (const e of root.querySelectorAll('.ed')) { e.contentEditable = 'true'; e.spellcheck = false; }
    for (const e of root.querySelectorAll('.blk, .obj')) e._html = e.outerHTML;
  }
  function drawWarn() {
    const r = cache.get(cur);
    const warn = $('warn');
    warn.hidden = !r.overflow.length && !r.tooTall.length;
    warn.firstElementChild.textContent = r.overflow.length
      ? `블록 ${r.overflow.length}개가 지면에 들어가지 않아 보이지 않습니다.`
      : '한 단보다 긴 블록이 있어 아래가 잘립니다. 내용이나 여백을 줄여 주세요.';
    $('spill').hidden = !r.overflow.length;
    $('where').textContent = `${pageIndex() + 1} / ${book.pages.length}쪽   ·   ${STAGES[page().stage].name}   ·   문제 ${page().blocks.filter((b) => b.type === 'problem').length}개`;
  }

  /* 입력 중에는 커서가 있는 블록을 그대로 두고 나머지만 새 조판에 맞춘다.
     한글 조합 중에 DOM을 갈아 끼우면 글자가 깨지기 때문이다 */
  function syncSheet() {
    if (picking || $('eqdlg').open) { redrawLater = true; return; }
    const live = $('sheet').firstChild, now = cache.get(cur).el;
    const act = activeEd()?.closest('.blk, .obj');
    const ids = (root, q) => [...root.querySelectorAll(q)].map((c) => [...c.children].map((e) => e.dataset.id).join()).join('|');
    if (ids(live, '.pg-col, .pg-objs') !== ids(now, '.pg-col, .pg-objs')) {
      if (composing) redrawLater = true; else drawSheet();
      return;
    }
    const fresh = now.cloneNode(true);
    makeEditable(fresh);
    const news = [...fresh.querySelectorAll('.blk, .obj')];
    [...live.querySelectorAll('.blk, .obj')].forEach((e, i) => {
      if (e === act) {
        e.style.marginBottom = news[i].style.marginBottom;
        window.Render.hang(e);
        const a = e.querySelector('.pb-choices'), b = news[i].querySelector('.pb-choices');
        if (a && b) a.style.gridTemplateColumns = b.style.gridTemplateColumns;
      } else if (e._html !== news[i]._html) e.replaceWith(news[i]);
    });
    for (const q of ['.pg-head', '.pg-foot']) live.querySelector(q).replaceWith(fresh.querySelector(q));
    markSel();
    drawWarn();
  }

  // 선택 표시와 끌기 손잡이
  function markSel() {
    for (const e of $('sheet').querySelectorAll('.blk, .obj')) e.classList.toggle('on', e.dataset.id === sel);
    const over = $('over');
    if (!over) return;
    over.replaceChildren();
    const e = sel && $('sheet').querySelector(`[data-id="${sel}"]`);
    if (!e) return;
    const S = $('sheet').getBoundingClientRect(), r = e.getBoundingClientRect();
    const isObj = e.classList.contains('obj');
    const m = isObj ? 0 : 5;
    const x = r.left - S.left - m, y = r.top - S.top - m, w = r.width + 2 * m, ht = r.height + 2 * m;
    const put = (cls, handle, px, py, title, pw) => {
      const d = h('div', cls);
      d.style.left = px + 'px'; d.style.top = py + 'px';
      if (pw) d.style.width = pw + 'px';
      if (handle) d.dataset.h = handle;
      if (title) d.title = title;
      over.append(d);
      return d;
    };
    const f = put('frame' + (isObj ? '' : ' blkf'), '', x, y, '', w);
    f.style.height = ht + 'px';
    put('grip', isObj ? 'move' : 'order', x - 22, y, isObj ? '끌어서 옮기기' : '끌어서 순서 바꾸기').textContent = '✥';
    if (isObj) {
      const o = node();
      if (o.kind !== 'line' || o.w || !o.h) put('knob', 'e', x + w, y + ht / 2, '너비').style.cursor = 'ew-resize';
      put('knob', 's', x + w / 2, y + ht, '높이').style.cursor = 'ns-resize';
      put('knob', 'se', x + w, y + ht, '크기').style.cursor = 'nwse-resize';
    } else {
      const gap = parseFloat(e.style.marginBottom) * +$('sheet').dataset.z;
      put('gapbar', 'gap', x, Math.min(r.bottom - S.top + gap, S.height - 8), '끌어서 아래 간격 조절', w);
    }
  }

  /* ---------- 지면에서 바로 입력 ---------- */
  let composing = false, redrawLater = false;
  let lastRange = null; // 도구 모음을 누르는 동안에도 기억할 커서 위치
  const activeEd = () => (document.activeElement?.isContentEditable ? document.activeElement.closest('#sheet .ed') : null);
  const ownerId = (ed) => ed.closest('.blk, .obj').dataset.id;
  const findNode = (id) => page().blocks.find((b) => b.id === id) || page().objects.find((o) => o.id === id) || null;
  const getField = (n, f) => f.split('.').reduce((v, k) => v?.[k], n);
  function setField(n, f, v) {
    const ks = f.split('.'), last = ks.pop();
    ks.reduce((o, k) => o[k], n)[last] = v;
  }
  const edOf = (id, f) => $('sheet').querySelector(`[data-id="${id}"] .ed[data-f="${f}"]`);
  const rangeIn = (ed) => {
    const s = getSelection();
    return s.rangeCount && ed.contains(s.getRangeAt(0).commonAncestorContainer) ? Rich.outside(s.getRangeAt(0)) : null;
  };
  const isBackward = () => {
    const s = getSelection(), r = s.rangeCount && s.getRangeAt(0);
    return !!r && !r.collapsed && s.anchorNode === r.endContainer && s.anchorOffset === r.endOffset;
  };
  function captureCaret() {
    const ed = activeEd();
    if (!ed) return null;
    return { id: ownerId(ed), f: ed.dataset.f, src: Rich.read(ed), marked: Rich.read(ed, rangeIn(ed)), back: isBackward() };
  }
  function restoreCaret(c) {
    if (!c) return;
    const ed = edOf(c.id, c.f), n = findNode(c.id);
    if (!ed || !n) return;
    // 실행 취소 등으로 내용이 달라졌으면 옛 글로 덮지 않고 커서만 끝에 둔다
    if (getField(n, c.f) === c.src) Rich.fill(ed, c.marked);
    Rich.restore(ed, c.back);
  }
  // 화면의 글을 데이터에 반영. force면 서식 DOM을 깨끗이 다시 그린다
  function commitEd(ed, force) {
    const n = findNode(ownerId(ed));
    if (!n) return;
    const f = ed.dataset.f;
    let src = Rich.read(ed);
    ed.classList.toggle('placeholder', Rich.isEmpty(src));
    if (!composing && (force || Rich.needsFill(ed, src))) {
      const marked = Rich.modernize(Rich.read(ed, rangeIn(ed)), true), back = isBackward();
      Rich.fill(ed, marked);
      Rich.restore(ed, back);
      src = Rich.read(ed);
    }
    if (getField(n, f) !== src) change(() => setField(findNode(n.id), f, src), n.id + f, true);
    else if (redrawLater && !composing) drawSheet();
  }

  let quiet = false; // execCommand가 도중에 내는 input을 무시
  const SH = $('sheet');
  SH.addEventListener('input', (e) => { const ed = e.target.closest?.('.ed'); if (ed && !quiet) commitEd(ed); });
  SH.addEventListener('compositionstart', () => { composing = true; });
  SH.addEventListener('compositionend', (e) => {
    composing = false;
    const ed = e.target.closest?.('.ed');
    if (ed) commitEd(ed);
    if (redrawLater) drawSheet();
  });
  SH.addEventListener('focusin', (e) => {
    const ed = e.target.closest('.ed');
    if (ed && ownerId(ed) !== sel) select(ownerId(ed));
  });
  SH.addEventListener('keydown', (e) => {
    const ed = e.target.closest('.ed');
    if (!ed) return;
    const f = ed.dataset.f;
    // 여러 줄을 쓰는 글에서 Tab은 들여쓰기. 한 줄짜리 칸과 표에서는 다음 칸으로 간다
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey && !/^(choices|cells|label$|title$)/.test(f)) {
      e.preventDefault();
      if (e.isComposing) setTimeout(() => indent(ed, e.shiftKey)); else indent(ed, e.shiftKey); // 조합 중이던 한글을 먼저 확정
      return;
    }
    if (e.isComposing) return;
    if (e.key === 'Tab') {
      const all = [...SH.querySelectorAll('.ed')];
      const n = all[all.indexOf(ed) + (e.shiftKey ? -1 : 1)];
      if (n) { e.preventDefault(); focusEnd(n); }
    } else if (e.key === 'Enter' && (/^choices/.test(f) || f === 'label' || (f === 'title'))) {
      e.preventDefault();
      const all = [...ed.closest('.blk').querySelectorAll('.ed')];
      const n = all[all.indexOf(ed) + 1];
      if (n) focusEnd(n);
    } else if (e.key === 'Escape') ed.blur();
  });
  // 수식 앞에서 줄을 나누면 브라우저가 빈 줄을 하나 더 넣으므로, 수식이 있는 줄은 직접 나눈다
  SH.addEventListener('beforeinput', (e) => {
    const del = /^deleteContent(Backward|Forward)$/.exec(e.inputType);
    if (!del && !/^insert(Paragraph|LineBreak)$/.test(e.inputType) || quiet) return;
    const ed = e.target.closest?.('.ed'), r = ed && rangeIn(ed);
    if (!r || /^choices|^label$|^title$/.test(ed.dataset.f)) return;
    if (del) { // 줄을 합칠 때도 브라우저는 엉뚱한 글자 모양을 남긴다
      if (!r.collapsed || !ed.querySelector('.math') || !Rich.joinLine(ed, r, del[1] === 'Forward')) return;
      e.preventDefault();
      lastKey = '';
      commitEd(ed);
      lastKey = '';
      return;
    }
    const paras = [...ed.children].filter((p) => r.intersectsNode(p));
    if (!paras.some((p) => p.querySelector('.math'))) return;
    e.preventDefault();
    const al = { left: 'l', center: 'c', right: 'r', justify: 'j' }[paras[0].style.textAlign]; // 새 줄도 같은 정렬로
    putText(ed, r, '\n' + (al ? `⟦=${al}⟧` : ''));
  });
  SH.addEventListener('paste', (e) => {
    if (!e.target.closest('.ed') || [...e.clipboardData.files].some((x) => x.type.startsWith('image/'))) return;
    e.preventDefault();
    const ed = e.target.closest('.ed'), r = rangeIn(ed), src = e.clipboardData.getData(MIME_TEXT);
    if (src && r) { putText(ed, r, src); return; }
    if (pasteNode(e)) return;
    // 다른 프로그램의 서식은 버리고 글자만
    document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\r/g, ''));
  });
  SH.addEventListener('drop', (e) => { if (e.target.closest('.ed')) e.preventDefault(); });
  // 커서만 있으면 그 자리에 탭을 넣고, 여러 글자를 골랐거나 Shift+Tab이면 고른 줄들의 맨 앞을 밀거나 당긴다
  const INDENT = '\t'; // 너비는 page.css의 tab-size
  function indent(ed, out) {
    const r = rangeIn(ed);
    if (!r) return;
    lastKey = '';
    if (r.collapsed && !out) document.execCommand('insertText', false, INDENT);
    else {
      const back = isBackward(), lines = Rich.read(ed, r).split('\n');
      const a = lines.findIndex((l) => l.includes('\uE000')), z = Math.max(a, lines.findIndex((l) => l.includes('\uE001')));
      if (a < 0) return;
      for (let i = a; i <= z; i++) lines[i] = out
        ? lines[i].replace(/^((?:⟦[^⟦⟧]*⟧|[\uE000\uE001])*)(?:\t| {1,4})/, '$1')
        : lines[i].replace(/^(⟦=[lcrj]⟧)?/, (m) => m + INDENT);
      Rich.fill(ed, lines.join('\n'));
      Rich.restore(ed, back);
      commitEd(ed);
    }
    lastKey = '';
  }
  function putText(ed, r, src) {
    if (/^choices|^label$|^title$/.test(ed.dataset.f)) src = src.replace(/\n(⟦=[lcrj]⟧)?/g, ' ');
    if (!Rich.replaceRange(ed, r, src)) return;
    lastKey = '';
    commitEd(ed);
    lastKey = '';
  }
  // 한 번 누른 수식. 커서는 수식 옆에 있지만 복사와 잘라내기는 이 수식에 한다
  let picked = null;
  function pick(m) {
    picked?.classList.remove('picked');
    picked = m;
    m?.classList.add('picked');
  }
  SH.addEventListener('pointerdown', () => pick(null), true);
  SH.addEventListener('focusout', () => pick(null));
  SH.addEventListener('keydown', (e) => { if (!e.ctrlKey && !e.metaKey) pick(null); }, true);
  /* 글에서 복사 / 잘라내기. 고른 글이나 수식이 없으면 블록을 통째로 복사한다 */
  for (const type of ['copy', 'cut']) SH.addEventListener(type, (e) => {
    const ed = e.target.closest?.('.ed') || activeEd();
    let r = ed && rangeIn(ed);
    if (!r || $('dlg').open || $('eqdlg').open) return;
    if (r.collapsed && picked?.isConnected && ed.contains(picked)) { r = document.createRange(); r.selectNode(picked); }
    if (r.collapsed) {
      if (type === 'copy') { putNode(e); tell('블록을 통째로 복사했습니다. 붙일 쪽에서 Ctrl+V를 누르세요.'); }
      return;
    }
    e.preventDefault();
    const src = Rich.readRange(ed, r);
    e.clipboardData.setData(MIME_TEXT, src);
    e.clipboardData.setData('text/plain', Rich.toText(src));
    clip = null;
    if (type === 'cut') { pick(null); putText(ed, r, ''); }
  });
  function focusEnd(ed) {
    ed.focus({ preventScroll: true });
    const r = document.createRange();
    const last = ed.lastElementChild || ed;
    r.selectNodeContents(last);
    r.collapse(last.childNodes.length === 1 && last.firstChild.nodeName === 'BR'); // 빈 문단은 <br> 앞에
    const s = getSelection();
    s.removeAllRanges(); s.addRange(r);
    ed.scrollIntoView({ block: 'nearest' });
  }
  const focusNode = (id) => { const ed = $('sheet').querySelector(`[data-id="${id}"] .ed:not(.hd-label)`); if (ed) focusEnd(ed); };

  /* ---------- 글자 / 문단 모양 ---------- */
  document.addEventListener('selectionchange', () => {
    const ed = activeEd(), r = ed && rangeIn(ed);
    if (!r) return;
    lastRange = r.cloneRange();
    for (const b of $('fmt').querySelectorAll('[data-cmd], [data-align]')) {
      const c = b.dataset.cmd || b.dataset.align;
      if (c !== 'removeFormat') b.classList.toggle('on', document.queryCommandState(c));
    }
    // 선택했을 때는 끝 글자, 커서만 있을 때는 그 자리의 모양을 보여 준다
    const at = r.endContainer.nodeType === 1 ? r.endContainer.childNodes[Math.max(0, r.endOffset - 1)] || r.endContainer : r.endContainer;
    const cs = getComputedStyle(at.nodeType === 1 ? at : at.parentElement);
    if (document.activeElement !== $('size')) $('size').value = Math.round(parseFloat(cs.fontSize) * 7.5) / 10;
    $('font').value = Rich.fontKey(cs.fontFamily) || '';
  });
  // selectionchange는 한 박자 늦게 오므로, 쓰기 직전에 지금 선택을 읽는다
  function edAtCaret() {
    const act = activeEd(), now = act && rangeIn(act);
    if (now) lastRange = now.cloneRange();
    const at = lastRange?.startContainer;
    return (at?.isConnected && (at.nodeType === 1 ? at : at.parentElement).closest('#sheet .ed')) || null;
  }
  // 커서가 있던 글, 없으면 선택한 블록 전체에 적용
  function format(cmd, value) {
    let eds;
    const edAt = edAtCaret();
    if (edAt && ownerId(edAt) === sel) {
      edAt.focus({ preventScroll: true });
      const s = getSelection();
      s.removeAllRanges(); s.addRange(Rich.outside(lastRange));
      eds = [edAt];
    } else eds = sel ? [...SH.querySelectorAll(`[data-id="${sel}"] .ed`)] : [];
    if (!eds.length) { tell('먼저 글을 클릭하거나 블록을 선택하세요.'); return; }
    lastKey = '';
    const whole = eds[0] !== edAt;
    const fields = eds.map((ed) => [ownerId(ed), ed.dataset.f]);
    for (const [id, f] of fields) {
      const ed = edOf(id, f);
      if (!ed) continue;
      if (whole) { ed.focus({ preventScroll: true }); getSelection().selectAllChildren(ed); }
      const r = rangeIn(ed);
      quiet = true;
      if (cmd === 'size' && r.collapsed) {
        // 다음에 칠 글자부터 적용
        const sp = h('span', '', '\u200B');
        sp.style.fontSize = value + 'pt';
        r.insertNode(sp);
        getSelection().collapse(sp.firstChild, 1);
        quiet = false;
        return;
      }
      document.execCommand('styleWithCSS', false, cmd !== 'size');
      document.execCommand(cmd === 'size' ? 'fontSize' : cmd, false, cmd === 'size' ? '7' : value);
      if (cmd === 'size') {
        for (const x of ed.querySelectorAll('font[size="7"]')) {
          x.removeAttribute('size');
          x.style.fontSize = value + 'pt';
          for (const y of x.querySelectorAll('[style*="font-size"]')) if (!y.closest('.math')) y.style.fontSize = '';
        }
      }
      quiet = false;
      // 커서만 있을 때는 다음 글자부터 적용되도록 DOM을 건드리지 않는다
      commitEd(ed, !rangeIn(ed)?.collapsed);
    }
  }
  $('ribbon').addEventListener('mousedown', (e) => { if (e.target.closest('button') && !e.target.closest('#r-edit')) e.preventDefault(); });
  $('fmt').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    const c = b && (b.dataset.cmd || b.dataset.align);
    if (c) format(c);
  });
  $('font').append(...Object.entries(Rich.FONTS).map(([k, f]) => new Option(f.name, k)));
  $('font').addEventListener('change', (e) => format('fontName', Rich.firstFamily(Rich.FONTS[e.target.value].css)));
  $('size').addEventListener('change', (e) => { const n = clampNum(e.target.value, 4, 100); if (n) format('size', n); });
  $('color').addEventListener('change', (e) => format('foreColor', e.target.value));
  $('hilite').addEventListener('change', (e) => format('hiliteColor', e.target.value));

  let tellTimer = 0;
  function tell(t) {
    status(t, true);
    clearTimeout(tellTimer);
    tellTimer = setTimeout(() => status(''), 3500);
  }

  /* ---------- 수식 넣기 (편집 창은 eqedit.js) ---------- */
  function editMath(old, chord) {
    let ed, range = null;
    if (old) ed = old.closest('.ed');
    else {
      if (composing) document.activeElement.blur(); // 조합 중이던 한글을 먼저 확정
      ed = edAtCaret();
      if (!ed) { tell('수식을 넣을 글을 먼저 클릭하세요.'); return; }
      range = Rich.outside(lastRange);
    }
    const hwp = old ? old.dataset.hwp ?? Rich.texToHwp(old.dataset.tex) : '';
    window.EqEditor.open({
      src: hwp ?? old.dataset.tex, hwp: hwp != null, chord,
      display: !!old?.classList.contains('math-display'), attrs: old?.dataset.a || '',
      pt: Math.round(parseFloat(getComputedStyle(old ? old.parentElement : ed).fontSize) * 7.5) / 10,
      done(v) {
        const r = range || document.createRange();
        if (v) {
          if (old) { r.setStartBefore(old); r.setEndAfter(old); }
          const holder = r.startContainer; // 빈 문단을 채우던 <br>은 수식이 들어가면 필요 없다
          if (holder.nodeName === 'DIV' && holder.childNodes.length === 1 && holder.firstChild.nodeName === 'BR') holder.firstChild.remove();
          r.deleteContents();
          if (v.src) { r.insertNode(Rich.mathEl(v.src, v.display, v.hwp, null, v.attrs)); r.collapse(false); }
        } else if (old) r.setStartAfter(old);
        ed.focus({ preventScroll: true });
        const s = getSelection();
        s.removeAllRanges(); s.addRange(r);
        if (v) { lastKey = ''; commitEd(ed, true); }
        if (redrawLater) drawSheet();
      },
    });
  }
  $('eq').addEventListener('click', () => editMath());

  // 수식 단축키: Ctrl+N,M (한글과 같음), Ctrl+M,N, Ctrl+M
  let chordAt = -1e9;
  document.addEventListener('keydown', (e) => {
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey;
    if (ctrl && e.code === 'KeyN') {
      // 일반 탭에서는 브라우저가 먼저 가져가고, 앱 창과 전체 화면에서만 여기까지 온다
      e.preventDefault();
      if (!$('eqdlg').open) chordAt = performance.now();
      return;
    }
    if (e.code !== 'KeyM' || $('eqdlg').open || $('dlg').open || e.repeat) return;
    const chord = performance.now() - chordAt < 1500;
    if (!ctrl && !(chord && !e.shiftKey && !e.altKey)) return;
    e.preventDefault();
    e.stopPropagation();
    chordAt = -1e9;
    editMath(null, true);
  }, true);

  /* ---------- 문자표 (창은 chars.js) ---------- */
  function openChars() {
    if (composing) document.activeElement.blur(); // 조합 중이던 한글을 먼저 확정
    const ed = edAtCaret();
    if (!ed) { tell('문자를 넣을 글을 먼저 클릭하세요.'); return; }
    const range = Rich.outside(lastRange);
    picking = true;
    window.CharMap.open({
      dlg: $('dlg'),
      done(t) {
        picking = false;
        ed.focus({ preventScroll: true });
        const s = getSelection();
        s.removeAllRanges(); s.addRange(range);
        if (t) { lastKey = ''; document.execCommand('insertText', false, t); lastKey = ''; }
        if (redrawLater) drawSheet();
      },
    });
  }
  $('chars').addEventListener('click', openChars);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'F10' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
    e.preventDefault();
    if (!e.repeat && !$('dlg').open && !$('eqdlg').open) openChars();
  });

  /* ---------- 도구 모음 탭 ---------- */
  const TABS = [...$('tabs').children];
  function openTab(name) {
    for (const t of TABS) {
      const on = t.id === 'tab-' + name;
      t.setAttribute('aria-selected', on);
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute('aria-controls')).hidden = !on;
    }
  }
  $('tabs').addEventListener('mousedown', (e) => e.preventDefault()); // 글의 커서를 지킨다
  $('tabs').addEventListener('click', (e) => { const t = e.target.closest('button'); if (t) openTab(t.id.slice(4)); });
  $('tabs').addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault(); e.stopPropagation();
    const t = TABS[(TABS.indexOf(e.target) + d + TABS.length) % TABS.length];
    openTab(t.id.slice(4)); t.focus();
  });
  openTab('insert');

  /* ---------- 편집 탭과 쪽 탭의 설정 ---------- */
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
  // 묶음. 작은 항목은 위아래 두 줄로, 큰 단추는 한 칸씩 놓인다
  const group = (...kids) => { const r = h('div', 'grp'); r.append(...kids); return r; };
  const big = (icon, text, fn, off, title) => {
    const b = button(text, fn, 'big');
    b.prepend(window.Icons.svg(icon));
    b.disabled = !!off;
    if (title) b.title = title;
    return b;
  };
  const clampNum = (v, lo, hi) => (v.trim() !== '' && Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : null);

  function drawPanel() { drawNodeTab(); drawPageTab(); }
  function drawNodeTab() {
    const P = $('r-edit'), p = page(), b = node();
    if (!b) {
      P.replaceChildren(h('p', 'hint', '지면에서 문제나 글상자, 표, 그림 등을 클릭하면 여기에 설정이 나타납니다.'));
      return;
    }
    const set = (k) => (v) => change(() => { node()[k] = v; }, b.id + k);
    const num = (label, k, lo, hi, step) => input(label, b[k], (v) => {
      const n = clampNum(v, lo, hi);
      if (n !== null) change(() => { if (k === 'space') freezeGaps(); node()[k] = n; }, b.id + k);
    }, { type: 'number', min: lo, max: hi, step: step || 1 });
    const check = (label, on, fn) => {
      const l = h('label', 'check'), c = h('input');
      c.type = 'checkbox'; c.checked = on;
      c.addEventListener('change', () => change(() => fn(c.checked)));
      l.append(c, label);
      return l;
    };
    const name = b.type === 'object' ? OBJECTS[b.kind] : { problem: '문제', heading: '유형 제목', group: '지시문', concept: '개념 상자', text: '본문' }[b.type];
    const out = [group(h('span', 'what', name))];
    const last = [big('copy', '복제', () => change(() => insertCopy(node()))), big('trash', '삭제', removeNode)];
    if (b.type === 'object') {
      out.push(group(num('가로 위치 (mm)', 'x', -400, 600), num('세로 위치 (mm)', 'y', -400, 800), num('너비 (mm)', 'w', 0, 600), num('높이 (mm)', 'h', 0, 800)));
      if (b.kind === 'table') {
        const cols = b.cells[0].length;
        const act = (t, fn, off) => { const x = button(t, () => change(() => fn(node()))); x.disabled = !!off; x.title = '맨 끝에서 늘고 줄어듭니다'; return x; };
        out.push(group(
          act('줄 추가', (o) => { o.h = r1(o.h * (o.cells.length + 1) / o.cells.length); o.cells.push(Array(cols).fill('')); }, b.cells.length >= 50),
          act('줄 삭제', (o) => { o.h = r1(o.h * (o.cells.length - 1) / o.cells.length); o.cells.pop(); }, b.cells.length < 2),
          act('칸 추가', (o) => o.cells.forEach((r) => r.push('')), cols >= 20),
          act('칸 삭제', (o) => o.cells.forEach((r) => r.pop()), cols < 2),
        ));
      }
      if (b.kind !== 'image') {
        const look = group(num('선 굵기 (mm)', 'line', 0, 5, 0.1), input('선 색', b.stroke || '#333333', set('stroke'), { type: 'color' }));
        if (b.kind === 'line') look.append(check('반대 방향으로 기울이기', b.flip, (v) => { node().flip = v; }));
        else {
          look.append(check('배경 채우기', !!b.fill, (v) => { node().fill = v ? '#e8f5ec' : ''; }));
          if (b.fill) look.append(input('배경 색', b.fill, set('fill'), { type: 'color' }));
        }
        out.push(look);
      }
      const order = (icon, t, end) => big(icon, t, () => change(() => {
        const L = page().objects, i = L.findIndex((o) => o.id === sel);
        const [o] = L.splice(i, 1);
        if (end) L.push(o); else L.unshift(o);
      }));
      out.push(group(order('front', '맨 앞으로', true), order('back', '맨 뒤로', false)));
    } else {
      if (b.type === 'heading') out.push(group(check('핵심 설명', b.showTip, (v) => { node().showTip = v; if (!v) node().tip = ''; })));
      if (b.type === 'problem') {
        // 끄면 칸이 사라지고, 다시 켜면 적었던 글을 되살린다
        const fold = (label, show, ...keys) => check(label, b[show], (v) => {
          const t = node();
          t[show] = v;
          for (const k of keys) { if (v) t[k] = t['old-' + k] || ''; else { t['old-' + k] = t[k]; t[k] = ''; } }
        });
        out.push(group(
          check('객관식 (5지선다)', !!b.choices, (v) => {
            const t = node();
            if (!v) t.oldChoices = t.choices; // 다시 켜면 되살린다
            t.choices = v ? (t.oldChoices || ['', '', '', '', '']) : null;
          }),
          ...(b.choices ? [input('선지 배열', b.choiceCols, set('choiceCols'), { tag: 'select', options: [['', '자동'], ['5', '한 줄에 5개'], ['3', '3개 + 2개'], ['2', '2개 + 2개 + 1개'], ['1', '한 줄에 1개']] })] : []),
          fold('보기 상자', 'showBox', 'box'),
          fold('(가)(나) 상자', 'showCond', 'cond', 'after'),
          fold('해설', 'showSol', 'sol'),
          check('대표문제', !!b.tag, (v) => { node().tag = v ? '대표문제' : ''; }),
          input('난이도', b.level, set('level'), { tag: 'select', options: [['', '없음'], ['하', '하'], ['중', '중'], ['상', '상']] }),
        ));
        const pick = h('input'); pick.type = 'file'; pick.accept = 'image/*'; pick.hidden = true;
        pick.addEventListener('change', () => pick.files[0] && addImage(pick.files[0], b.id));
        const put = big('image', b.img ? '그림 바꾸기' : '문제 안에 그림', () => openPicMenu(put, pick, b.id));
        put.setAttribute('aria-haspopup', 'menu');
        const imgs = group(put);
        if (b.img && book.images[b.img].draw) imgs.append(big('pen', '그림 고치기', () => drawPic(b.id, true)));
        if (b.img) imgs.append(
          input('그림 너비', b.imgWidth, (v) => change(() => { node().imgWidth = +v; }, b.id + 'iw'), { type: 'range', min: 10, max: 100 }),
          button('그림 빼기', () => change(() => { node().img = ''; })),
        );
        imgs.append(pick);
        out.push(imgs);
      }
      const gap = num('아래 간격 더하기 (mm)', 'space', -20, 280);
      gap.title = '지면에서 블록 아래의 색 막대를 끌어도 됩니다';
      out.push(group(gap, check('이 블록부터 다음 단', b.brk, (v) => { node().brk = v; })));
      const i = p.blocks.indexOf(b);
      last.unshift(big('up', '위로', () => moveBlock(-1), i === 0), big('down', '아래로', () => moveBlock(1), i === p.blocks.length - 1));
    }
    P.replaceChildren(...out, group(...last));
  }
  function drawPageTab() {
    const p = page(), i = pageIndex(), n = book.pages.length;
    const gap = input('문제 간격', p.auto ? '1' : '', (v) => change(() => {
      if (!v) { freezeGaps(); return; }
      page().auto = true;
      page().blocks.forEach((x) => { x.space = 0; x.brk = false; });
    }), { tag: 'select', options: [['1', '자동으로 고르게'], ['', '직접 조절']] });
    gap.title = p.auto ? '블록 아래의 색 막대를 끌면 간격을 직접 조절할 수 있습니다' : '"자동으로 고르게"를 고르면 간격이 처음 상태로 맞춰집니다';
    const set = group(
      input('단원명', p.chapter, (v) => change(() => { page().chapter = v; }, p.id + 'ch'), { type: 'text', placeholder: '예) 01 다항식의 연산' }),
      input('단계', p.stage, (v) => change(() => { const q = page(); q.stage = v; q.perCol = STAGES[v].perCol; }), { tag: 'select', options: Object.entries(STAGES).map(([k, v]) => [k, v.name]) }),
      gap,
    );
    if (p.auto) set.append(input('단당 문제 수', p.perCol, (v) => {
      const x = clampNum(v, 1, 20);
      if (x !== null) change(() => { page().perCol = Math.round(x); }, p.id + 'pc');
    }, { type: 'number', min: 1, max: 20 }));
    const add = big('addpage', '내지 추가', () => openMenu(add, pageIndex() + 1, true), false, '이 쪽 뒤에 추가');
    $('pageset').replaceChildren(
      group(h('span', 'what', `${book.startPage + i}쪽`)), set,
      group(add, big('copy', '쪽 복제', duplicatePage), big('up', '위로', () => movePage(-1), i === 0), big('down', '아래로', () => movePage(1), i === n - 1), big('trash', '쪽 삭제', removePage, n < 2)),
    );
  }

  /* ---------- 블록 / 개체 / 페이지 조작 ---------- */
  function select(id) {
    sel = id;
    lastKey = '';
    if (node()?.type === 'object') openTab('edit');
    markSel();
    drawPanel();
  }
  function addBlock(type) {
    activeEd()?.blur(); // 다시 그릴 때 커서가 원래 글로 돌아가지 않게
    change(() => {
      const b = MAKERS[type](type === 'heading' ? { label: nextTypeLabel(book) } : undefined);
      const list = page().blocks;
      const i = list.findIndex((x) => x.id === sel);
      list.splice(i < 0 ? list.length : i + 1, 0, b);
      sel = b.id;
    });
    focusNode(sel);
  }
  // 지금 화면에 보이는 지면의 가운데 (mm)
  function viewCenter() {
    const c = $('canvas').getBoundingClientRect(), s = SH.getBoundingClientRect(), z = +SH.dataset.z * MM;
    const y = (Math.max(c.top, s.top) + Math.min(c.bottom, s.bottom)) / 2 - s.top;
    return { x: book.spec.width / 2, y: y / z };
  }
  function addObject(kind, extra) {
    activeEd()?.blur(); // 다시 그릴 때 커서가 원래 글로 돌아가지 않게
    const o = newObject(kind, extra), c = viewCenter();
    o.x = r1(c.x - o.w / 2); o.y = r1(Math.max(0, c.y - o.h / 2));
    change(() => { page().objects.push(o); sel = o.id; });
    openTab('edit');
    if (o.kind === 'text' || o.kind === 'table') focusNode(o.id);
  }
  function insertCopy(n) {
    const c = clone(n), p = page();
    c.id = uid();
    if (c.type === 'object') { while (p.objects.some((o) => o.x === c.x && o.y === c.y)) { c.x = r1(c.x + 5); c.y = r1(c.y + 5); } p.objects.push(c); } // 다른 쪽에는 같은 자리에
    else {
      const i = p.blocks.findIndex((x) => x.id === sel);
      p.blocks.splice(i < 0 ? p.blocks.length : i + 1, 0, c);
    }
    sel = c.id;
  }
  function moveBlock(d) {
    change(() => {
      const list = page().blocks, i = list.findIndex((x) => x.id === sel);
      if (i + d < 0 || i + d >= list.length) return;
      list.splice(i + d, 0, list.splice(i, 1)[0]);
    });
  }
  function removeNode() {
    change(() => {
      const p = page(), list = node().type === 'object' ? p.objects : p.blocks;
      const i = list.findIndex((x) => x.id === sel);
      list.splice(i, 1);
      sel = list === p.blocks ? (list[i] || list[i - 1] || {}).id || null : null;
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
    for (const n of [...c.blocks, ...c.objects]) n.id = uid();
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
    for (const b of [...p.blocks, ...p.objects]) if (b.img && book.images[b.img]) images[b.img] = clone(book.images[b.img]);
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
      const n = { id: uid(), stage: p.stage, chapter: p.chapter, perCol: p.perCol, auto: p.auto, blocks: moved, objects: [] };
      moved[0].brk = false;
      book.pages.splice(pageIndex() + 1, 0, n);
      cur = n.id; sel = null;
    });
    showThumb();
  });

  function openPicMenu(anchor, pick, id) {
    menuFrom = anchor;
    const item = (name, desc, fn) => {
      const b = button(name, () => { closeMenu(); fn(); });
      b.setAttribute('role', 'menuitem');
      b.append(h('small', '', desc));
      return b;
    };
    $('menu').replaceChildren(
      item('그림 불러오기', '컴퓨터에 있는 그림 파일', () => pick.click()),
      item('직접 만들기', '도형, 각, 좌표평면과 그래프 그리기', () => drawPic(id, false)),
    );
    $('menu').classList.remove('ctx');
    const r = anchor.getBoundingClientRect();
    placeMenu(r.left, r.bottom + 6);
  }
  // 문제에 넣을 그림을 그린다. again이면 넣어 둔 그림을 고친다
  function drawPic(id, again) {
    const old = again ? book.images[findNode(id).img] : null;
    window.Draw.open({
      dlg: $('dlg'), draw: old?.draw,
      done: (im) => change(() => {
        const b = findNode(id), key = uid();
        if (!b) return;
        // 그림판에서 보던 크기 그대로. 고칠 때는 조절해 둔 배율을 지킨다
        const scale = old ? b.imgWidth / old.w : 100 / window.Draw.WIDTH;
        book.images[key] = im;
        b.img = key;
        b.imgWidth = Math.min(100, Math.max(10, Math.round(im.w * scale)));
      }),
    });
  }

  function addImage(file, blockId) {
    const rd = new FileReader();
    rd.onerror = () => alert('그림을 읽지 못했습니다.');
    rd.onload = () => {
      const im = new Image();
      im.onerror = () => alert('지원하지 않는 그림 형식입니다.');
      im.onload = () => {
        const id = uid();
        const pic = { src: rd.result, w: im.naturalWidth || 300, h: im.naturalHeight || 200 };
        if (!blockId) { // 지면 위에 자유롭게 놓는 그림
          const w = Math.max(10, Math.min(70, pic.w / MM));
          book.images[id] = pic;
          addObject('image', { img: id, w: r1(w), h: r1(w * pic.h / pic.w) });
          return;
        }
        // 읽는 동안 다른 곳을 선택했더라도 원래 문제에 넣는다
        const target = book.pages.flatMap((p) => p.blocks).find((b) => b.id === blockId);
        if (!target) return;
        change(() => {
          book.images[id] = pic;
          target.img = id;
        });
      };
      im.src = rd.result;
    };
    rd.readAsDataURL(file);
  }

  /* ---------- 내지 추가 메뉴 ---------- */
  let menuAt = 0, menuFrom = null;
  function openMenu(anchor, at, below) {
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
    if (below) placeMenu(r.left, r.bottom + 6); else placeMenu(r.right + 8, r.top);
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

  /* ---------- 테마 색 ---------- */
  const THEMES = {
    청록: ACCENT, 초록: '#15803d', 하늘: '#0369a1', 파랑: '#1d4ed8', 남색: '#1e3a8a', 보라: '#6d28d9',
    자주: '#a21caf', 분홍: '#be185d', 빨강: '#b91c1c', 주황: '#c2410c', 갈색: '#854d0e', 회색: '#374151',
  };
  // 편집기 화면은 흰 글자가 읽히도록 너무 밝은 색을 어둡게 해서 쓴다
  function paintUi(color) {
    let c = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
    const light = () => c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    while (1.05 / (light() + 0.05) < 4.5) c = c.map((v) => v * 0.95);
    document.documentElement.style.setProperty('--ui', `rgb(${c.map(Math.round).join(' ')})`);
  }
  function openThemeMenu() {
    const m = $('menu');
    menuFrom = $('theme');
    let stage = page().stage; // 색을 바꿀 단계
    const now = () => book.spec.accents[stage];
    const set = (v) => {
      if (v !== now()) change(() => { book.spec.accents[stage] = v; });
      mark();
    };
    const list = h('div', 'stages');
    for (const [k, s] of Object.entries(STAGES)) {
      const b = button('', () => { stage = k; mark(); });
      b.dataset.k = k;
      b.setAttribute('role', 'menuitemradio');
      b.append(h('i'), s.name);
      list.append(b);
    }
    const dots = h('div', 'swatches');
    for (const [name, v] of Object.entries(THEMES)) {
      const b = button('', () => set(v));
      b.style.background = v; b.style.setProperty('--c', v);
      b.dataset.c = v; b.title = name;
      b.setAttribute('aria-label', name); b.setAttribute('role', 'menuitemradio');
      dots.append(b);
    }
    const own = h('label', 'custom', '직접 고르기'), pick = h('input');
    pick.type = 'color';
    // 고르는 동안은 색만 미리 보이고, 다 고르면 한 번에 저장한다
    pick.addEventListener('input', () => {
      if (stage === page().stage) paintUi(pick.value);
      document.querySelectorAll(`.page[data-stage="${stage}"]`).forEach((e) => paint(e, pick.value));
    });
    pick.addEventListener('change', () => set(pick.value));
    own.append(pick);
    const all = button('모든 단계에 이 색 쓰기', () => {
      if (!confirm('모든 페이지에 이 색을 적용하시겠습니까?')) return;
      const v = now();
      change(() => { book.spec.accents = eachStage(() => v); });
      mark();
    });
    all.setAttribute('role', 'menuitem');
    const mark = () => {
      pick.value = now();
      for (const b of list.children) {
        b.setAttribute('aria-checked', b.dataset.k === stage);
        b.firstChild.style.background = book.spec.accents[b.dataset.k];
      }
      for (const b of dots.children) b.setAttribute('aria-checked', b.dataset.c === now());
      all.disabled = Object.values(book.spec.accents).every((v) => v === now());
    };
    mark();
    m.replaceChildren(list, h('hr'), dots, own, h('hr'), all);
    m.classList.remove('ctx');
    const r = $('theme').getBoundingClientRect();
    placeMenu(r.left, r.bottom + 6);
    list.querySelector('[aria-checked=true]').focus();
  }
  $('theme').addEventListener('click', openThemeMenu);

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
      if (e.key.toLowerCase() === 'v' && !clip) return; // 쪽을 복사하지 않았으면 복사해 둔 블록을 붙인다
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

  /* ---------- 지면: 선택, 개체 끌기 ---------- */
  let dragged = false;
  $('canvas').addEventListener('click', (e) => {
    if (dragged) { dragged = false; return; }
    if (e.target.closest('#over')) return;
    const id = e.target.closest('.blk, .obj')?.dataset.id || null;
    if (id !== sel) select(id);
  });
  // 클릭으로 커서가 수식 안에 갇히면 입력이 안 되므로, 가까운 쪽 옆으로 빼낸다
  SH.addEventListener('click', (e) => {
    const s = getSelection(), n = s.anchorNode;
    if (!n || !s.isCollapsed) return;
    // 수식 근처만 눌러도 브라우저가 커서를 수식 안에 넣는 일이 있어 커서 위치도 본다
    const m = (n.nodeType === 1 ? n : n.parentElement).closest('.ed .math') || e.target.closest('.ed .math');
    if (!m) return;
    const b = m.getBoundingClientRect(), r = document.createRange();
    if (e.clientX < b.left + b.width / 2) r.setStartBefore(m); else r.setStartAfter(m);
    r.collapse(true);
    m.closest('.ed').focus({ preventScroll: true });
    s.removeAllRanges(); s.addRange(r);
    if (e.target.closest('.math') === m) pick(m);
  });
  SH.addEventListener('dblclick', (e) => {
    const m = e.target.closest('.ed .math');
    if (m) { e.preventDefault(); editMath(m); }
  });

  // 끄는 동안 move, 놓을 때 done. 움직임은 mm로 준다
  function drag(e, move, done) {
    const z = +SH.dataset.z * MM, x0 = e.clientX, y0 = e.clientY;
    let moved = false;
    const on = (ev) => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 3) return;
      moved = true;
      move((ev.clientX - x0) / z, (ev.clientY - y0) / z, ev);
    };
    const off = (ev) => {
      removeEventListener('pointermove', on); removeEventListener('pointerup', off); removeEventListener('pointercancel', off);
      if (moved && ev.type === 'pointerup') { dragged = true; setTimeout(() => { dragged = false; }, 0); done(); }
      else if (moved) drawSheet();
    };
    addEventListener('pointermove', on); addEventListener('pointerup', off); addEventListener('pointercancel', off);
  }
  const r1 = (n) => Math.round(n * 10) / 10;
  SH.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    let kind = e.target.dataset.h;
    const el = e.target.closest('.obj');
    if (!kind && el && !e.target.closest('.ed')) { if (sel !== el.dataset.id) select(el.dataset.id); kind = 'move'; }
    if (!kind) return;
    e.preventDefault();
    document.activeElement?.blur?.();
    const n = node();
    if (!n) return;
    if (kind === 'gap') dragGap(e, n);
    else if (kind === 'order') dragOrder(e, n);
    else {
      const to = {};
      const S = book.spec;
      drag(e, (dx, dy) => {
        if (kind === 'move') {
          to.x = r1(Math.min(S.width - 5, Math.max(5 - n.w, n.x + dx)));
          to.y = r1(Math.min(S.height - 5, Math.max(0, n.y + dy)));
        }
        const min = n.kind === 'line' ? 0 : 5;
        if (kind.includes('e') && kind !== 'move') to.w = r1(Math.max(min, n.w + dx));
        if (kind.includes('s')) to.h = r1(Math.max(min, n.h + dy));
        if (n.kind === 'image' && kind === 'se') to.h = r1(to.w * n.h / n.w); // 비율 유지
        const live = SH.querySelector(`[data-id="${n.id}"]`);
        for (const [k, css] of [['x', 'left'], ['y', 'top'], ['w', 'width'], ['h', n.kind === 'text' ? 'minHeight' : 'height']]) if (k in to) live.style[css] = to[k] + 'mm';
        markSel();
      }, () => change(() => Object.assign(node(), to)));
    }
  });

  // 자동 간격을 지금 보이는 간격 그대로 직접 조절 방식으로 바꾼다
  function freezeGaps() {
    const p = page();
    if (!p.auto) return;
    const cols = cache.get(cur).el.querySelectorAll('.pg-col');
    cols.forEach((col, c) => [...col.children].forEach((e, i) => {
      const b = findNode(e.dataset.id);
      b.space = Math.floor((parseFloat(e.style.marginBottom) / MM - window.Render.baseGap(b, book.spec)) * 10) / 10;
      if (c && !i) b.brk = true;
    }));
    p.auto = false;
  }
  function dragGap(e, n) {
    const el = SH.querySelector(`[data-id="${n.id}"]`);
    const g0 = parseFloat(el.style.marginBottom) / MM;
    let g = g0;
    drag(e, (dx, dy) => { g = Math.max(0, g0 + dy); el.style.marginBottom = g + 'mm'; markSel(); }, () => change(() => {
      freezeGaps();
      node().space = r1(Math.min(280, g - window.Render.baseGap(node(), book.spec)));
    }));
  }
  function dragOrder(e, n) {
    let to = null;
    drag(e, (dx, dy, ev) => {
      const els = [...SH.querySelectorAll('.blk')].filter((x) => x.dataset.id !== n.id);
      const S = SH.getBoundingClientRect();
      let best = null;
      for (const x of els) {
        const r = x.getBoundingClientRect();
        const far = ev.clientX < r.left - 30 || ev.clientX > r.right + 30 ? 5000 : 0;
        for (const after of [false, true]) {
          const y = after ? r.bottom : r.top, d = Math.abs(ev.clientY - y) + far;
          if (!best || d < best.d) best = { d, y, r, id: x.dataset.id, after };
        }
      }
      to = best;
      $('over').querySelector('.drop')?.remove();
      if (!best) return;
      const l = h('div', 'drop');
      l.style.cssText = `left:${best.r.left - S.left}px;width:${best.r.width}px;top:${best.y - S.top + (best.after ? 3 : -6)}px`;
      $('over').append(l);
    }, () => {
      if (!to) return;
      change(() => {
        const L = page().blocks;
        const [b] = L.splice(L.findIndex((x) => x.id === n.id), 1);
        L.splice(L.findIndex((x) => x.id === to.id) + (to.after ? 1 : 0), 0, b);
      });
    });
  }

  $('r-insert').addEventListener('click', (e) => {
    const { add, obj } = e.target.closest('button')?.dataset || {};
    if (add) addBlock(add);
    if (obj) addObject(obj);
  });
  $('pic').addEventListener('click', () => $('picfile').click());
  $('picfile').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) addImage(f, null); });
  const setZoom = (d) => { zoom = Math.min(3, Math.max(0.3, Math.round((+SH.dataset.z + d) * 10) / 10)); drawSheet(); };
  $('zoom-in').addEventListener('click', () => setZoom(0.1));
  $('zoom-out').addEventListener('click', () => setZoom(-0.1));
  $('zoom-fit').addEventListener('click', () => { zoom = 0; drawSheet(); });
  window.addEventListener('resize', () => { if (!zoom) drawSheet(); });

  /* 선택한 블록이나 개체를 통째로 복사 / 붙여넣기 */
  const MIME = 'application/x-mathmaker', MIME_TEXT = 'application/x-mathmaker-text';
  const free = (e) => !$('dlg').open && !$('eqdlg').open && !e.target.closest?.('input, textarea, select, .ed, #side, #menu');
  const copyNode = (e) => {
    if (e.defaultPrevented || !free(e) || !node() || !getSelection().isCollapsed) return false;
    putNode(e);
    return true;
  };
  function putNode(e) {
    e.preventDefault();
    clip = null; // 마지막에 복사한 것만 붙인다
    const n = node();
    e.clipboardData.setData(MIME, JSON.stringify({ n, im: n.img ? book.images[n.img] : null }));
  }
  document.addEventListener('copy', copyNode);
  document.addEventListener('cut', (e) => { if (copyNode(e)) removeNode(); });
  document.addEventListener('paste', (e) => {
    const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f && !$('dlg').open && !$('eqdlg').open) {
      e.preventDefault();
      addImage(f, node()?.type === 'problem' ? sel : null);
      return;
    }
    if (e.defaultPrevented || $('dlg').open || $('eqdlg').open || e.target.closest?.('input, textarea, select, .ed, #menu')) return;
    if (!pasteNode(e) && e.clipboardData.getData(MIME_TEXT)) tell('붙여 넣을 글을 먼저 클릭하세요.');
  });
  function pasteNode(e) {
    const raw = e.clipboardData.getData(MIME);
    if (!raw) return false;
    e.preventDefault();
    let v;
    try {
      const { n, im } = JSON.parse(raw);
      // 파일을 열 때와 같은 검사를 거친다
      const p = normalize({ tabs: 1, images: im ? { [n.img]: im } : {}, pages: [n.type === 'object' ? { objects: [n] } : { blocks: [n] }] });
      v = { n: p.pages[0].objects[0] || p.pages[0].blocks[0], images: p.images };
    } catch (err) { return true; }
    if (!v.n) return true;
    if (activeEd()) activeEd().blur(); // 다시 그릴 때 커서가 원래 글로 돌아가지 않게
    change(() => { Object.assign(book.images, v.images); insertCopy(v.n); });
    return true;
  }

  document.addEventListener('keydown', (e) => {
    if ($('dlg').open || $('eqdlg').open || e.isComposing) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      const f = e.target.closest?.('.ed') && { b: 'bold', i: 'italic', u: 'underline' }[k];
      if (k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      else if (k === 'y') { e.preventDefault(); redo(); }
      else if (k === 's') { e.preventDefault(); saveFile(); }
      else if (f) { e.preventDefault(); format(f); }
      return;
    }
    if (e.target.closest('input, textarea, select, .ed, #side, #menu')) return;
    const n = node();
    if ((k === 'delete' || k === 'backspace') && n) { e.preventDefault(); removeNode(); }
    if (k === 'escape') select(null);
    const a = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
    if (a && n?.type === 'object') {
      e.preventDefault();
      const s = e.shiftKey ? 5 : 1;
      change(() => { n.x = r1(n.x + a[0] * s); n.y = r1(n.y + a[1] * s); }, n.id + 'nudge');
    }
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
    const used = new Set(book.pages.flatMap((p) => [...p.blocks, ...p.objects].map((b) => b.img)));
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

  function download(blob, ext) {
    const a = h('a');
    a.href = URL.createObjectURL(blob);
    a.download = (book.title.replace(/[\\/:*?"<>|]/g, '_').trim() || '문제집') + ext;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  const saveFile = () => download(new Blob([JSON.stringify(exportBook())], { type: 'application/json' }), '.mathbook.json');
  async function saveHwp() {
    tell('한글 파일을 만드는 중…');
    try {
      const host = $('measure').appendChild(h('div')); // 조판에 쓰는 자리와 섞이지 않게 따로 둔다
      try { download(await window.Hwpx.build(book, book.pages.map((p) => cache.get(p.id)), host, exportBook()), '.hwpx'); } finally { host.remove(); }
      status('한글 파일을 저장했습니다');
    } catch (err) {
      console.error(err);
      alert('한글 파일을 만들지 못했습니다.');
    }
  }
  function openSaveMenu(anchor) {
    const m = $('menu');
    menuFrom = anchor;
    const item = (name, desc, fn) => {
      const b = button(name, () => { closeMenu(); fn(); });
      b.setAttribute('role', 'menuitem');
      b.append(h('small', '', desc));
      return b;
    };
    m.replaceChildren(
      item('PDF 파일 (.pdf)', '인쇄 창의 대상에서 "PDF로 저장"을 고르세요', () => $('pdf').click()),
      item('한글 파일 (.hwpx)', '한글에서 글과 수식을 고칠 수 있음', saveHwp),
      h('hr'),
      item('문제집 파일 (.json)', '여기서 다시 열어 고칠 때 쓰는 파일. Ctrl+S', saveFile),
    );
    m.classList.remove('ctx');
    const r = anchor.getBoundingClientRect();
    placeMenu(r.left, r.bottom + 6);
  }
  function replaceBook(b) { change(() => { book = b; cur = b.pages[0].id; sel = null; }); }

  $('title').addEventListener('input', (e) => change(() => { book.title = e.target.value; }, 'title'));
  $('undo').addEventListener('click', undo);
  $('redo').addEventListener('click', redo);
  for (const id of ['save', 'save2']) $(id).addEventListener('click', () => openSaveMenu($(id)));
  $('open').addEventListener('click', () => $('file').click());
  async function openFile(f) {
    const head = new Uint8Array(await f.slice(0, 4).arrayBuffer()), sig = String.fromCharCode(...head);
    if (sig === '%PDF') { alert('PDF에는 글과 수식을 다시 고칠 수 있는 정보가 없어 불러올 수 없습니다.\n문제집 파일(.json)이나 한글 파일(.hwpx)을 열어 주세요.'); return; }
    if (head[0] === 0xD0 && head[1] === 0xCF) { alert('예전 형식(.hwp)은 바로 열 수 없습니다.\n한글에서 "다른 이름으로 저장하기"를 눌러 파일 형식을 "한글 표준 문서 (*.hwpx)"로 저장한 뒤 그 파일을 열어 주세요.'); return; }
    try {
      if (sig.startsWith('PK')) await openHwpx(f);
      else replaceBook(normalize(JSON.parse(await f.text())));
    } catch (err) {
      console.error(err);
      alert('파일을 열지 못했습니다. 문제집 파일(.json)이나 한글 파일(.hwpx)인지 확인해 주세요.');
    }
  }
  async function openHwpx(f) {
    tell('한글 파일을 불러오는 중…');
    const { raw, exact, meta, lost } = await window.HwpxIn.read(await f.arrayBuffer(), book);
    if (!exact && !raw.title) raw.title = f.name.replace(/\.hwpx$/i, '');
    const b = normalize(raw);
    if (!exact && !meta) spread(b);
    replaceBook(b);
    if (exact) return;
    const n = b.pages.reduce((s, p) => s + p.blocks.filter((x) => x.type === 'problem').length, 0);
    const notes = [
      lost.pic && `읽을 수 없는 그림 ${lost.pic}개는 빠졌습니다.`,
      lost.shape && `묶은 개체, 차트 등 ${lost.shape}개는 빠졌습니다.`,
      lost.note && `미주 ${lost.note}개의 내용(정답, 해설)은 빠졌습니다.`,
      lost.moved && `표나 그림 ${lost.moved}개는 지면 위에 따로 놓았으니 자리를 맞춰 주세요.`,
    ].filter(Boolean);
    alert(`한글 파일에서 문제 ${n}개를 불러왔습니다.` + (notes.length ? '\n\n' + notes.join('\n') : '') + '\n\n빠지거나 잘못 나뉜 곳이 없는지 확인해 주세요. 실행 취소(Ctrl+Z)를 누르면 불러오기 전으로 돌아갑니다.');
  }
  // 지면에 넘치는 블록을 다음 쪽으로 넘겨 모두 보이게 한다
  function spread(b) {
    const host = $('measure').appendChild(h('div'));
    for (let i = 0; i < b.pages.length && b.pages.length < 500; i++) {
      const p = b.pages[i], ids = new Set(renderPage(b, i, 1, host).overflow);
      if (!ids.size || ids.size === p.blocks.length) continue;
      b.pages.splice(i + 1, 0, { ...p, id: uid(), blocks: p.blocks.filter((x) => ids.has(x.id)), objects: [] });
      p.blocks = p.blocks.filter((x) => !ids.has(x.id));
    }
    host.remove();
  }
  $('file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) openFile(f);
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
  $('pdf2').addEventListener('click', () => $('pdf').click());
  $('pdf').addEventListener('click', () => {
    const bad = book.pages.map((p, i) => [cache.get(p.id), book.startPage + i])
      .filter(([r]) => r.overflow.length || r.tooTall.length).map(([, n]) => n + '쪽');
    if (bad.length && !confirm(`${bad.join(', ')}에 지면을 넘친 내용이 있어 인쇄에서 빠지거나 잘립니다. 그래도 인쇄할까요?`)) return;
    preparePrint(); // @page 크기는 인쇄 창이 열리기 전에 정해져 있어야 한다
    window.print();
  });

  /* ---------- 앱으로 설치 ---------- */
  // 앱 창에서는 Ctrl+N을 브라우저가 가로채지 않아 한글과 같은 Ctrl+N,M을 쓸 수 있다
  if (location.protocol === 'https:') {
    const l = h('link'); l.rel = 'manifest'; l.href = 'manifest.webmanifest';
    document.head.append(l);
  }
  let installer = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installer = e; $('install').hidden = false; });
  window.addEventListener('appinstalled', () => { $('install').hidden = true; });
  $('install').addEventListener('click', () => { installer?.prompt(); installer = null; $('install').hidden = true; });

  /* ---------- 시작 ---------- */
  // 글꼴이 늦게 도착하면 글 높이가 달라지므로 다시 조판
  document.fonts.addEventListener('loadingdone', () => { cache.clear(); refresh(false, !!SH.firstChild); });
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
