/* 문제집 데이터 구조와 기본값 */
(function () {
  'use strict';

  // 단계별 기본값. perCol = 한 단에 넣을 문제 수 (문제 간격은 여기서 자동 계산)
  // concept, A, B, C는 저장 파일에 쓰는 이름이라 그대로 두고, 화면에는 0, 1, 2, 3단계로 보인다
  const STAGES = {
    concept: { badge: '0', name: '0단계 · 개념', desc: '문제 없이 개념만 정리', perCol: 4 },
    A: { badge: '1', name: '1단계 · 기본', desc: '짧은 연산 문제, 단당 8문제', perCol: 8 },
    B: { badge: '2', name: '2단계 · 유형', desc: '유형별 문제, 단당 4문제', perCol: 4 },
    C: { badge: '3', name: '3단계 · 심화', desc: '풀이 공간이 넓음, 단당 3문제', perCol: 3 },
    blank: { badge: '', name: '빈 페이지', desc: '블록을 직접 추가', perCol: 4 },
  };

  // 단계마다 하나씩 두는 테마 색
  const ACCENT = '#0f766e';
  const eachStage = (fn) => Object.fromEntries(Object.keys(STAGES).map((k) => [k, fn(k)]));

  // 판형은 시판 도서 표기(220×297mm) 기준, 나머지는 조정 가능한 기본값
  const DEFAULT_SPEC = {
    width: 220, height: 297,
    top: 26, bottom: 18, inner: 18, outer: 16,
    colGap: 10, minGap: 6, fontSize: 9.5, lineHeight: 1.7,
    accents: eachStage(() => ACCENT),
  };
  const SPEC_LIMITS = {
    width: [100, 420], height: [100, 594], top: [15, 60], bottom: [12, 60],
    inner: [5, 50], outer: [5, 50], colGap: [2, 30], minGap: [0, 60],
    fontSize: [6, 16], lineHeight: [1.2, 2.5],
  };

  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const clone = (v) => {
    if (Array.isArray(v)) return v.map(clone);
    if (v && typeof v === 'object') {
      const o = {};
      for (const k of Object.keys(v)) o[k] = clone(v[k]);
      return o;
    }
    return v;
  };

  const newProblem = (o) => Object.assign({
    id: uid(), type: 'problem', text: '', box: '', choices: null, choiceCols: '', // choiceCols: 한 줄에 놓을 선지 수. 비우면 자동
    tag: '', level: '', img: '', imgWidth: 60, showBox: false, showCond: false, cond: '', after: '', showSol: false, sol: '', // cond: (가)(나) 조건 상자, after: 그 아래 이어지는 글, sol: 해설
    space: 0, brk: false,
  }, o);
  const newHeading = (o) => Object.assign({ id: uid(), type: 'heading', label: '유형 01', title: '', tip: '', showTip: true, space: 0, brk: false }, o);
  const newGroup = (o) => Object.assign({ id: uid(), type: 'group', text: '', space: 0, brk: false }, o);
  const newConcept = (o) => Object.assign({ id: uid(), type: 'concept', title: '', text: '', space: 0, brk: false }, o);
  const newText = (o) => Object.assign({ id: uid(), type: 'text', text: '', space: 0, brk: false }, o);

  // 지면 위에 자유롭게 놓는 개체. 위치와 크기는 mm
  const OBJECTS = { text: '글상자', table: '표', image: '그림', rect: '사각형', ellipse: '타원', line: '선' };
  const newObject = (kind, o) => Object.assign({
    id: uid(), type: 'object', kind, x: 60, y: 100, w: 60, h: 25,
    text: '', img: '', cells: null, stroke: '#333333', line: 0.3, fill: '', flip: false,
  }, kind === 'table' ? { cells: [['', '', ''], ['', '', '']], w: 70, h: 16 } : null, kind === 'line' ? { h: 0 } : null, kind === 'image' ? { stroke: '' } : null, o);
  const MAKERS = { problem: newProblem, heading: newHeading, group: newGroup, concept: newConcept, text: newText };

  function nextTypeLabel(book) {
    let max = 0;
    for (const p of book.pages) for (const b of p.blocks) {
      const m = b.type === 'heading' && /^유형\s*(\d+)/.exec(window.Rich.plain(b.label));
      if (m) max = Math.max(max, +m[1]);
    }
    return '유형 ' + String(max + 1).padStart(2, '0');
  }

  function newPage(stage, chapter, book) {
    const page = { id: uid(), stage, chapter: chapter || '', perCol: STAGES[stage].perCol, auto: true, blocks: [], objects: [] };
    const problems = (n) => Array.from({ length: n }, () => newProblem());
    if (stage === 'concept') page.blocks = [newConcept(), newConcept()];
    if (stage === 'A') page.blocks = [newGroup(), ...problems(8), newGroup(), ...problems(8)];
    if (stage === 'B') page.blocks = [newHeading({ label: book ? nextTypeLabel(book) : '유형 01' }), newProblem({ tag: '대표문제' }), ...problems(7)];
    if (stage === 'C') page.blocks = problems(6);
    return page;
  }

  function sampleBook() {
    const ch = '01 다항식의 연산';
    const book = { version: 2, title: '새 수학 문제집', startNo: 1, startPage: 1, spec: clone(DEFAULT_SPEC), images: {}, pages: [] };
    book.pages.push({
      id: uid(), stage: 'B', chapter: ch, perCol: 4, auto: true, objects: [], blocks: [
        newHeading({ label: '유형 01', title: '다항식의 덧셈과 뺄셈', tip: '괄호를 먼저 풀고 동류항끼리 모아서 계산한다.' }),
        newProblem({ tag: '대표문제', level: '하', text: '두 다항식 $A=2x^2-xy+3y^2$, $B=x^2+4xy-y^2$에 대하여 $A-2B$를 계산하시오.' }),
        newProblem({ level: '중', text: '두 다항식 $A$, $B$에 대하여 $A+B=3x^2+x-2$, $A-B=x^2-5x+4$일 때, 다항식 $A$의 상수항은?', choices: ['$-2$', '$-1$', '$0$', '$1$', '$2$'] }),
        newProblem({ level: '중', text: '세 다항식 $A=x^2+2x$, $B=x-3$, $C=2x^2-1$에 대하여 $A-(B-2C)$를 간단히 하시오.' }),
        newProblem({ level: '중', text: '어떤 다항식에서 $x^2-3x+5$를 빼야 할 것을 잘못하여 더했더니 $4x^2+x+2$가 되었다. 바르게 계산한 결과를 구하시오.' }),
        newHeading({ label: '유형 02', title: '곱셈 공식의 변형', tip: '$a^2+b^2=(a+b)^2-2ab$를 이용한다.' }),
        newProblem({ tag: '대표문제', level: '중', text: '$a+b=5$, $ab=3$일 때, $\\frac{b}{a}+\\frac{a}{b}$의 값은?', choices: ['$\\frac{16}{3}$', '$\\frac{17}{3}$', '$6$', '$\\frac{19}{3}$', '$\\frac{20}{3}$'] }),
        newProblem({ level: '중', text: '$x-\\frac{1}{x}=4$일 때, $x^2+\\frac{1}{x^2}$의 값을 구하시오.' }),
        newProblem({ level: '상', showBox: true, text: '두 실수 $a$, $b$에 대하여 옳은 것만을 보기에서 있는 대로 고른 것은?', box: 'ㄱ. $(a+b)^2-(a-b)^2=4ab$\nㄴ. $a^2+b^2\\ge 2ab$\nㄷ. $(a+b)^3=a^3+b^3$', choices: ['ㄱ', 'ㄷ', 'ㄱ, ㄴ', 'ㄴ, ㄷ', 'ㄱ, ㄴ, ㄷ'] }),
      ],
    });
    return normalize(book);
  }

  /* 불러온 파일을 안전한 형태로 정리. 문제집 파일이 아니면 예외 */
  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.pages)) throw new Error('문제집 파일 형식이 아닙니다.');
    const str = (v) => (typeof v === 'string' ? v : '');
    // 예전에는 Tab이 띄어쓰기 4칸이었다. 한 번만 진짜 탭으로 바꾼다
    const tabbed = (t) => (raw.tabs ? t : t.replace(/⟪[^⟫]*⟫|(?<! )(?: {4})+(?! )/g, (x) => (x[0] === ' ' ? '\t'.repeat(x.length / 4) : x)));
    const rich = (v) => tabbed(window.Rich.modernize(str(v))); // 예전 LaTeX 수식을 한글 수식으로
    const num = (v, d, lo, hi) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, +v)) : d);
    const spec = {};
    for (const k of Object.keys(SPEC_LIMITS)) spec[k] = num(raw.spec && raw.spec[k], DEFAULT_SPEC[k], ...SPEC_LIMITS[k]);
    // 예전 파일은 색이 하나(accent)뿐이라 모든 단계에 그 색을 쓴다
    const color = (v, d) => (/^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d);
    const one = color(raw.spec && raw.spec.accent, ACCENT);
    spec.accents = eachStage((k) => color(raw.spec && raw.spec.accents && raw.spec.accents[k], one));
    const images = {};
    for (const [id, im] of Object.entries(raw.images || {})) {
      if (im && /^data:image\//.test(im.src) && im.w > 0 && im.h > 0) {
        images[id] = { src: im.src, w: +im.w, h: +im.h };
        const draw = window.Draw.clean(im.draw); // 직접 그린 그림이면 다시 고칠 수 있게 도형도 둔다
        if (draw) { images[id].draw = draw; images[id].src = window.Draw.refresh(images[id]); }
      }
    }
    const pages = raw.pages.filter((p) => p && typeof p === 'object').map((p) => {
      const stage = Object.hasOwn(STAGES, p.stage) ? p.stage : 'blank';
      return {
        id: uid(), stage, chapter: str(p.chapter),
        perCol: Math.round(num(p.perCol, STAGES[stage].perCol, 1, 20)),
        auto: p.auto !== false,
        objects: (Array.isArray(p.objects) ? p.objects : []).filter((o) => o && Object.hasOwn(OBJECTS, o.kind)).map((o) => {
          const n = newObject(o.kind);
          n.x = num(o.x, n.x, -400, 600); n.y = num(o.y, n.y, -400, 800);
          n.w = num(o.w, n.w, 0, 600); n.h = num(o.h, n.h, 0, 800);
          n.line = num(o.line, n.line, 0, 5); n.flip = o.flip === true; n.text = rich(o.text);
          for (const k of ['stroke', 'fill']) if (o[k] === '' || /^#[0-9a-f]{6}$/i.test(o[k])) n[k] = o[k];
          if (o.kind === 'image') n.img = Object.hasOwn(images, o.img) ? o.img : '';
          if (o.kind === 'table' && Array.isArray(o.cells) && o.cells.length && Array.isArray(o.cells[0])) {
            const cols = Math.min(20, Math.max(1, o.cells[0].length));
            n.cells = o.cells.slice(0, 50).map((r) => Array.from({ length: cols }, (_, c) => rich(r && r[c])));
          }
          return n;
        }).filter((o) => o.kind !== 'image' || o.img),
        blocks: (Array.isArray(p.blocks) ? p.blocks : []).filter((b) => b && Object.hasOwn(MAKERS, b.type)).map((b) => {
          const base = MAKERS[b.type]();
          for (const k of Object.keys(base)) if (typeof base[k] === 'string' && k !== 'id' && k !== 'type') base[k] = /^(text|box|cond|after|sol|title|tip|label)$/.test(k) ? rich(b[k]) : str(b[k]);
          base.space = num(b.space, 0, -20, 280);
          base.brk = b.brk === true;
          if (b.type === 'heading') base.showTip = b.showTip === true || !!base.tip.trim();
          if (b.type === 'problem') {
            base.showBox = b.showBox === true || !!base.box.trim();
            base.showCond = b.showCond === true || !!(base.cond + base.after).trim();
            base.showSol = b.showSol === true || !!base.sol.trim();
            base.choices = Array.isArray(b.choices) ? Array.from({ length: 5 }, (_, i) => rich(b.choices[i])) : null;
            if (base.tag !== '대표문제') base.tag = ''; // 예전의 중요, 서술형 표시는 없앴다
            if (!/^[1235]$/.test(base.choiceCols)) base.choiceCols = '';
            base.imgWidth = num(b.imgWidth, 60, 10, 100);
            if (!Object.hasOwn(images, base.img)) base.img = '';
          }
          return base;
        }),
      };
    });
    // 버전 1은 시작 쪽 기본값이 2였다. 그 값이 그대로 저장된 문제집은 1쪽으로 바로잡는다
    const startPage = raw.version === 1 && raw.startPage === 2 ? 1 : raw.startPage;
    return {
      version: 2, tabs: 1, title: str(raw.title) || '새 수학 문제집',
      startNo: Math.round(num(raw.startNo, 1, 1, 9999)), startPage: Math.round(num(startPage, 1, 1, 9999)),
      spec, images, pages: pages.length ? pages : [newPage('B')],
    };
  }

  window.Model = { STAGES, ACCENT, eachStage, DEFAULT_SPEC, SPEC_LIMITS, MAKERS, OBJECTS, newObject, uid, clone, newPage, nextTypeLabel, sampleBook, normalize };
})();
