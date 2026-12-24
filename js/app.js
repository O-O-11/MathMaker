/* 편집기 동작 */
(function () {
  'use strict';
  const { STAGES, DEFAULT_SPEC, SPEC_LIMITS, MAKERS, OBJECTS, newObject, uid, clone, newPage, nextTypeLabel, sampleBook, normalize } = window.Model;
  const { renderPage, h } = window.Render;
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

  // 한글 조합 중이거나 수식 창이 열려 있으면 커서 자리를 지키려고 다시 그리기를 미룬다
  const holding = () => composing || $('eqdlg').open;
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
    if ($('eqdlg').open) { redrawLater = true; return; }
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
    if (!ed || e.isComposing) return;
    const f = ed.dataset.f;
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
  SH.addEventListener('paste', (e) => {
    if (!e.target.closest('.ed') || [...e.clipboardData.files].some((x) => x.type.startsWith('image/'))) return;
    e.preventDefault(); // 다른 프로그램의 서식은 버리고 글자만
    document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\r/g, ''));
  });
  SH.addEventListener('drop', (e) => { if (e.target.closest('.ed')) e.preventDefault(); });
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
  $('ribbon').addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  $('fmt').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) format(b.dataset.cmd || b.dataset.align);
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

  /* ---------- 수식 편집기 (한글과 같은 단축키) ----------
     본 제품은 한글과컴퓨터의 한글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다. */
  // 코드: [이름, 단축키 표시, 넣을 스크립트 또는 목록]. {} 는 채울 칸
  const EQ_KEYS = {
    KeyO: ['분수', 'Ctrl+O', '{} over {}'],
    KeyR: ['근호', 'Ctrl+R', 'sqrt {}'],
    KeyS: ['합', 'Ctrl+S', 'sum _{} ^{}'],
    KeyI: ['적분', 'Ctrl+I', 'int _{} ^{}'],
    KeyL: ['극한', 'Ctrl+L', 'lim _{}'],
    KeyD: ['장식', 'Ctrl+D', [['bar {}', '선분, 켤레'], ['vec {}', '벡터'], ['hat {}', ''], ['arch {}', '호'], ['dot {}', ''], ['ddot {}', ''], ['tilde {}', ''], ['check {}', ''], ['acute {}', ''], ['grave {}', ''], ['dyad {}', '직선'], ['under {}', '밑줄']]],
    KeyE: ['상호 관계', 'Ctrl+E', [['rel -> {} {}', ''], ['rel <-> {} {}', ''], ['rel larrow {} {}', ''], ['buildrel -> {}', ''], ['buildrel <-> {}', ''], ['rel = {} {}', '']]],
    Digit9: ['괄호', 'Ctrl+9', [['left ( {} right )', ''], ['left { {} right }', ''], ['left [ {} right ]', ''], ['left | {} right |', ''], ['left < {} right >', ''], ['left lfloor {} right rfloor', '']]],
    Digit0: ['경우', 'Ctrl+0', 'cases{{} # {}}'],
    KeyP: ['세로 쌓기', 'Ctrl+P', 'pile{{} # {}}'],
    KeyM: ['행렬', 'Ctrl+M', 'pmatrix{{} & {} # {} & {}}'],
  };
  const EQ_SYMS = {
    '그리스 문자': [...window.HwpEq.GREEK, 'Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Phi', 'Psi', 'Omega'],
    '집합': ['in', 'notin', 'owns', 'subset', 'supset', 'subseteq', 'supseteq', 'smallunion', 'smallinter', 'emptyset', 'union', 'inter', 'prod', 'vee', 'wedge'],
    '연산, 논리': ['times', 'div', '+-', '-+', 'cdot', 'circ', 'le', 'ge', '!=', '==', 'approx', 'image', 'sim', 'cong', 'propto', 'therefore', 'because', 'forall', 'exist', 'partial', 'inf', 'lnot'],
    '화살표': ['->', 'larrow', '<->', 'RARROW', 'LARROW', 'LRARROW', 'uparrow', 'downarrow', 'nearrow', 'searrow', 'mapsto'],
    '기타': ['cdots', 'ldots', 'vdots', 'ddots', 'triangle', 'angle', 'rtangle', 'bot', 'DEG', 'prime', 'ell', 'star', 'diamond', 'bullet'],
  };
  let eqOpenedAt = 0;
  function editMath(old) {
    let ed, range = null;
    if (old) ed = old.closest('.ed');
    else {
      if (composing) document.activeElement.blur(); // 조합 중이던 한글을 먼저 확정
      ed = edAtCaret();
      if (!ed) { tell('수식을 넣을 글을 먼저 클릭하세요.'); return; }
      range = Rich.outside(lastRange);
    }
    const d = $('eqdlg');
    const asHwp = old ? old.dataset.hwp ?? Rich.texToHwp(old.dataset.tex) : '';
    const start = asHwp ?? old.dataset.tex;
    const ta = h('textarea'); ta.value = start; ta.spellcheck = false;
    ta.setAttribute('aria-label', '수식 스크립트 입력 창');
    const mode = h('select'); mode.setAttribute('aria-label', '수식 문법');
    mode.append(new Option('한글 수식', 'hwp'), new Option('LaTeX', 'tex'));
    mode.value = asHwp == null ? 'tex' : 'hwp';
    const isHwp = () => mode.value === 'hwp';
    const view = h('div'); view.id = 'eqview';
    const chk = h('input'); chk.type = 'checkbox'; chk.checked = !!old?.classList.contains('math-display');
    const lab = h('label', 'check'); lab.append(chk, '가운데에 별도 줄로 넣기');
    const src = () => {
      const v = ta.value.replace(/[⟦⟧⟪⟫]/g, '').trim();
      return isHwp() ? v : v.replace(/\$/g, '').replace(/\s*\n\s*/g, ' ');
    };
    const build = () => Rich.mathEl(src(), chk.checked, isHwp());
    const show = () => {
      spans = [];
      // 위치가 어긋나지 않게 앞뒤 빈칸을 자르지 않은 원문으로 그린다
      view.replaceChildren(src() ? (isHwp() ? Rich.mathEl(ta.value, chk.checked, true, { spans }) : build()) : h('span', 'eqempty', '여기를 클릭하거나 아래에 입력하세요'));
      ta.placeholder = isHwp() ? '스크립트 입력 창   예) {-b +- sqrt {b^2 -4ac}} over {2a}' : '예) \\frac{1}{2}';
      bar.hidden = syms.hidden = !isHwp();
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
    function drawCaret() {
      view.querySelectorAll('.eqcaret, .eqsel').forEach((x) => x.remove());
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
      if (!c) { if (!src()) put('eqcaret', V.left + V.width / 2, V.top + V.height / 2 - 14, 2, 28); return; }
      if (c.slot) put('eqsel', c.slot.left, c.slot.top, c.slot.width, c.slot.height);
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

    let pop = null;
    const closePop = () => { pop?.remove(); pop = null; };
    function openPop(anchor, list, grid) {
      closePop();
      pop = h('div', 'eqpop' + (grid ? ' grid' : ''));
      for (const it of list) {
        const [t, note] = Array.isArray(it) ? it : [it, ''];
        const b = button('', () => { closePop(); insert(t); });
        b.type = 'button'; b.title = t;
        b.append(Rich.mathEl(t.replace(/\{\}/g, grid ? '{}' : '{a}'), false, true));
        if (note) b.append(h('small', '', note));
        pop.append(b);
      }
      form.append(pop);
      pop.style.left = Math.min(anchor.offsetLeft, form.offsetWidth - pop.offsetWidth) + 'px';
      pop.style.top = anchor.offsetTop + anchor.offsetHeight + 4 + 'px';
      pop.firstElementChild.focus();
      pop.addEventListener('keydown', (e) => {
        const L = [...pop.children], i = L.indexOf(document.activeElement);
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (step) { e.preventDefault(); L[(i + step + L.length) % L.length].focus(); }
        else if (/^[1-9]$/.test(e.key) && L[e.key - 1]) { e.preventDefault(); L[e.key - 1].click(); }
      });
    }
    function runKey(code) {
      const [, , t] = EQ_KEYS[code];
      if (Array.isArray(t)) openPop(bar.querySelector(`[data-k=${code}]`), t);
      else insert(t);
    }

    const bar = h('div', 'keys');
    for (const [code, [name, key]] of Object.entries(EQ_KEYS)) {
      const b = button(name, () => runKey(code));
      b.type = 'button'; b.dataset.k = code; b.title = `${name} (${key})`;
      b.append(h('small', '', key));
      bar.append(b);
    }
    const syms = h('div', 'keys');
    for (const [name, list] of Object.entries(EQ_SYMS)) {
      const b = button(name + ' ▾', () => openPop(b, list, true));
      b.type = 'button';
      syms.append(b);
    }

    const cancel = button('취소 (Esc)', () => leave()); cancel.type = 'button';
    const foot = h('div', 'end'); foot.append(mode, lab, h('span', 'gap'), cancel, h('button', 'primary', '넣기 (Shift+Esc)'));
    const form = h('form'); form.method = 'dialog';
    form.append(h('h2', '', '수식 편집기'), bar, syms, view, ta, foot,
      h('p', 'hint eqnote', 'Tab 다음 칸 · Shift+Tab 이전 칸 · # 줄 바꿈 · & 칸 맞춤 · ~ 빈칸 · 본 제품은 한글과컴퓨터의 한글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다.'));
    form.addEventListener('click', (e) => { if (pop && !pop.contains(e.target) && !e.target.closest('.keys')) closePop(); });
    for (const x of [ta, chk]) x.addEventListener('input', show);
    mode.addEventListener('input', () => {
      // 문법을 바꾸면 쓰던 수식도 옮겨 준다
      const v = ta.value.trim(), t = v && (isHwp() ? Rich.texToHwp(v) : window.HwpEq.convert(v).trim());
      if (t) ta.value = t;
      setVisual(false);
      show();
    });

    const back = () => { if (redrawLater) drawSheet(); };
    function leave() {
      if (ta.value.trim() !== start.trim() && !confirm('고친 수식을 넣지 않고 닫을까요?')) return;
      d.close();
      back();
      if (ed.isConnected) {
        ed.focus({ preventScroll: true });
        if (range) { const s = getSelection(); s.removeAllRanges(); s.addRange(range); }
      }
    }
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      d.close();
      const r = range || document.createRange();
      if (old) { r.setStartBefore(old); r.setEndAfter(old); }
      const holder = r.startContainer; // 빈 문단을 채우던 <br>은 수식이 들어가면 필요 없다
      if (holder.nodeName === 'DIV' && holder.childNodes.length === 1 && holder.firstChild.nodeName === 'BR') holder.firstChild.remove();
      r.deleteContents();
      if (src()) { r.insertNode(build()); r.collapse(false); }
      ed.focus({ preventScroll: true });
      const s = getSelection();
      s.removeAllRanges(); s.addRange(r);
      lastKey = '';
      commitEd(ed, true);
      back();
    });
    d.oncancel = (e) => { e.preventDefault(); };
    form.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (e.isComposing) return;
        if (e.shiftKey) form.requestSubmit();
        else if (pop) { closePop(); ta.focus(); }
        else leave();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && isHwp() && EQ_KEYS[e.code]) {
        e.preventDefault(); // 브라우저의 열기, 새로고침, 인쇄 대신 수식 기능
        if (!e.repeat) runKey(e.code);
        return;
      }
      if (e.target !== ta) return;
      if (e.key === 'Tab' && isHwp()) {
        e.preventDefault();
        setCaret(e.shiftKey ? prevSlot() : nextSlot());
      } else if (e.code === 'KeyN' && !e.ctrlKey && !ta.value && performance.now() - eqOpenedAt < 500) e.preventDefault(); // Ctrl+M,N 의 N
      else if (visual && isHwp() && !e.isComposing && e.keyCode !== 229) {
        if (/^(Arrow|Backspace|Delete)/.test(e.key) || /^[\^_]$/.test(e.key)) tidy();
        if (visualKey(e)) { e.preventDefault(); drawCaret(); }
      }
    });
    d.replaceChildren(form);
    show();
    d.showModal();
    ta.focus();
    setCaret(ta.value.length);
  }
  $('eq').addEventListener('click', () => { eqOpenedAt = 0; editMath(); });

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
    eqOpenedAt = performance.now();
    editMath();
  }, true);

  /* ---------- 오른쪽 속성 패널 ---------- */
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

  function drawPanel() {
    const P = $('panel');
    const p = page(), b = node();
    const top = P.dataset.sel === String(sel) ? P.scrollTop : 0;
    P.dataset.sel = String(sel);
    const s = h('section');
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
    if (!b) {
      s.append(h('h2', '', '편집'), h('p', 'hint', '지면의 글을 클릭하고 바로 입력하세요. 글상자, 표, 그림, 도형은 원하는 자리로 끌어다 놓을 수 있습니다.'));
    } else if (b.type === 'object') {
      s.append(h('h2', '', OBJECTS[b.kind]));
      s.append(row(num('가로 위치 (mm)', 'x', -400, 600), num('세로 위치 (mm)', 'y', -400, 800)), row(num('너비 (mm)', 'w', 0, 600), num('높이 (mm)', 'h', 0, 800)));
      if (b.kind === 'table') {
        const cols = b.cells[0].length;
        const act = (t, fn, off) => { const x = button(t, () => change(() => fn(node()))); x.disabled = !!off; return x; };
        s.append(row(
          act('줄 추가', (o) => { o.h = r1(o.h * (o.cells.length + 1) / o.cells.length); o.cells.push(Array(cols).fill('')); }, b.cells.length >= 50),
          act('줄 삭제', (o) => { o.h = r1(o.h * (o.cells.length - 1) / o.cells.length); o.cells.pop(); }, b.cells.length < 2),
          act('칸 추가', (o) => o.cells.forEach((r) => r.push('')), cols >= 20),
          act('칸 삭제', (o) => o.cells.forEach((r) => r.pop()), cols < 2),
        ), h('p', 'hint', 'Tab으로 다음 칸으로 갑니다. 줄과 칸은 맨 끝에서 늘고 줄어듭니다.'));
      }
      if (b.kind !== 'image') {
        const line = [num('선 굵기 (mm)', 'line', 0, 5, 0.1)];
        line.push(input('선 색', b.stroke || '#333333', set('stroke'), { type: 'color' }));
        s.append(row(...line));
        if (b.kind === 'line') s.append(check('반대 방향으로 기울이기', b.flip, (v) => { node().flip = v; }));
        else {
          s.append(check('배경 채우기', !!b.fill, (v) => { node().fill = v ? '#e8f5ec' : ''; }));
          if (b.fill) s.append(input('배경 색', b.fill, set('fill'), { type: 'color' }));
        }
      }
      const order = (t, end) => button(t, () => change(() => {
        const L = page().objects, i = L.findIndex((o) => o.id === sel);
        const [o] = L.splice(i, 1);
        if (end) L.push(o); else L.unshift(o);
      }));
      s.append(row(order('맨 앞으로', true), order('맨 뒤로', false)), h('p'));
    } else {
      s.append(h('h2', '', { problem: '문제', heading: '유형 제목', group: '지시문', concept: '개념 상자', text: '본문' }[b.type]));
      if (b.type === 'heading') s.append(check('핵심 설명', b.showTip, (v) => { node().showTip = v; if (!v) node().tip = ''; }));
      if (b.type === 'group') s.append(h('p', 'hint', '문제 번호 범위는 자동으로 붙습니다.'));
      if (b.type === 'problem') {
        s.append(
          check('객관식 (5지선다)', !!b.choices, (v) => {
            const t = node();
            if (!v) t.oldChoices = t.choices; // 다시 켜면 되살린다
            t.choices = v ? (t.oldChoices || ['', '', '', '', '']) : null;
          }),
          check('보기 상자', b.showBox, (v) => { node().showBox = v; if (!v) node().box = ''; }),
          row(
            input('표시', b.tag, set('tag'), { tag: 'select', options: [['', '없음'], ['대표문제', '대표문제'], ['중요', '중요'], ['서술형', '서술형']] }),
            input('난이도', b.level, set('level'), { tag: 'select', options: [['', '없음'], ['하', '하'], ['중', '중'], ['상', '상']] }),
          ),
        );
        const pick = h('input'); pick.type = 'file'; pick.accept = 'image/*'; pick.hidden = true;
        pick.addEventListener('change', () => pick.files[0] && addImage(pick.files[0], b.id));
        const imgs = row(button(b.img ? '문제 그림 바꾸기' : '문제 안에 그림', () => pick.click()));
        if (b.img) imgs.append(button('빼기', () => change(() => { node().img = ''; })));
        s.append(imgs, pick, h('p'));
        if (b.img) s.append(input('그림 너비', b.imgWidth, (v) => change(() => { node().imgWidth = +v; }, b.id + 'iw'), { type: 'range', min: 10, max: 100 }));
      }
      s.append(num('아래 간격 더하기 (mm)', 'space', -20, 280), check('이 블록부터 다음 단', b.brk, (v) => { node().brk = v; }));
      const i = p.blocks.indexOf(b);
      const up = button('↑', () => moveBlock(-1)); up.disabled = i === 0; up.title = '위로';
      const down = button('↓', () => moveBlock(1)); down.disabled = i === p.blocks.length - 1; down.title = '아래로';
      s.append(row(up, down), h('p'));
    }
    if (b) s.append(row(button('복제', () => change(() => insertCopy(node()))), button('삭제', removeNode, 'danger')));

    const g = h('section');
    g.append(h('h2', '', `페이지 설정 (${book.startPage + pageIndex()}쪽)`));
    g.append(input('단원명', p.chapter, (v) => change(() => { page().chapter = v; }, p.id + 'ch'), { placeholder: '예) 01 다항식의 연산' }));
    g.append(input('단계', p.stage, (v) => change(() => { const q = page(); q.stage = v; q.perCol = STAGES[v].perCol; }), { tag: 'select', options: Object.entries(STAGES).map(([k, v]) => [k, v.name]) }));
    g.append(input('문제 간격', p.auto ? '1' : '', (v) => change(() => {
      if (!v) { freezeGaps(); return; }
      page().auto = true;
      page().blocks.forEach((x) => { x.space = 0; x.brk = false; });
    }), { tag: 'select', options: [['1', '자동으로 고르게'], ['', '직접 조절']] }));
    if (p.auto) g.append(input('단당 문제 수', p.perCol, (v) => {
      const n = clampNum(v, 1, 20);
      if (n !== null) change(() => { page().perCol = Math.round(n); }, p.id + 'pc');
    }, { type: 'number', min: 1, max: 20 }));
    g.append(h('p', 'hint', p.auto ? '블록 아래의 초록 막대를 끌면 간격을 직접 조절할 수 있습니다.' : '"자동으로 고르게"를 고르면 간격이 처음 상태로 맞춰집니다.'));
    g.append(h('p', 'hint', '페이지 복제, 이동, 삭제는 왼쪽 미리보기에서 우클릭하세요.'));
    P.replaceChildren(s, g);
    P.scrollTop = top;
  }

  /* ---------- 블록 / 개체 / 페이지 조작 ---------- */
  function select(id) {
    sel = id;
    lastKey = '';
    markSel();
    drawPanel();
  }
  function addBlock(type) {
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
    const o = newObject(kind, extra), c = viewCenter();
    o.x = r1(c.x - o.w / 2); o.y = r1(Math.max(0, c.y - o.h / 2));
    change(() => { page().objects.push(o); sel = o.id; });
    if (o.kind === 'text' || o.kind === 'table') focusNode(o.id);
  }
  function insertCopy(n) {
    const c = clone(n), p = page();
    c.id = uid();
    if (c.type === 'object') { c.x = r1(c.x + 5); c.y = r1(c.y + 5); p.objects.push(c); }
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

  $('tools').addEventListener('click', (e) => {
    const { add, obj } = e.target.dataset;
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
  const MIME = 'application/x-mathmaker';
  const free = (e) => !$('dlg').open && !$('eqdlg').open && !e.target.closest?.('input, textarea, select, .ed, #side, #menu');
  const copyNode = (e) => {
    if (!free(e) || !node() || !getSelection().isCollapsed) return false;
    e.preventDefault();
    const n = node();
    e.clipboardData.setData(MIME, JSON.stringify({ n, im: n.img ? book.images[n.img] : null }));
    return true;
  };
  document.addEventListener('copy', copyNode);
  document.addEventListener('cut', (e) => { if (copyNode(e)) removeNode(); });
  document.addEventListener('paste', (e) => {
    const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f && !$('dlg').open && !$('eqdlg').open) {
      e.preventDefault();
      addImage(f, node()?.type === 'problem' ? sel : null);
      return;
    }
    const raw = free(e) && e.clipboardData.getData(MIME);
    if (!raw) return;
    e.preventDefault();
    let v;
    try {
      const { n, im } = JSON.parse(raw);
      // 파일을 열 때와 같은 검사를 거친다
      const p = normalize({ images: im ? { [n.img]: im } : {}, pages: [n.type === 'object' ? { objects: [n] } : { blocks: [n] }] });
      v = { n: p.pages[0].objects[0] || p.pages[0].blocks[0], images: p.images };
    } catch (err) { return; }
    if (!v.n) return;
    change(() => { Object.assign(book.images, v.images); insertCopy(v.n); });
  });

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
