/* 한글 수식 스크립트 → LaTeX
   본 제품은 한글과컴퓨터의 한글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다. */
(function (root) {
  'use strict';
  const GREEK = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega'.split(' ');
  // 항상 로만체인 함수. 붙여 쓴 logx, sinx도 알아본다
  const PREFIX = 'arcsin arccos arctan cosec sinh cosh tanh coth asin acos atan sin cos tan cot sec csc log ln'.split(' ');
  const ROMAN = new Set([...PREFIX, ...'lg max min exp Exp arc det gcd lcm mod if for and hom ker deg arg dim Pr or'.split(' ')]);

  const SYM = {
    times: '\\times', div: '\\div', divide: '\\div', plusminus: '\\pm', minusplus: '\\mp', cdot: '\\cdot',
    circ: '\\circ', bullet: '\\bullet', ast: '\\ast', star: '\\star', bigcirc: '\\bigcirc', emptyset: '\\varnothing',
    therefore: '\\therefore', because: '\\because', identical: '\\equiv', exist: '\\exists', ne: '\\neq', neq: '\\neq',
    doteq: '\\doteq', image: '\\fallingdotseq', reimage: '\\risingdotseq', sim: '\\sim', approx: '\\approx', simeq: '\\simeq',
    cong: '\\cong', equiv: '\\equiv', asymp: '\\asymp', iso: '\\Bumpeq', diamond: '\\diamond', dsum: '\\dotplus', forall: '\\forall',
    prime: "'", partial: '\\partial', inf: '\\infty', infinity: '\\infty', lnot: '\\neg', propto: '\\propto', xor: '\\veebar',
    triangled: '\\triangledown', dagger: '\\dagger', ddagger: '\\ddagger', nabla: '\\nabla',
    coprod: '\\coprod', cap: '\\cap', cup: '\\cup', sqcap: '\\sqcap', sqcup: '\\sqcup', oplus: '\\oplus', ominus: '\\ominus',
    otimes: '\\otimes', odot: '\\odot', oslash: '\\oslash', vee: '\\vee', wedge: '\\wedge', subset: '\\subset', supset: '\\supset',
    subseteq: '\\subseteq', supseteq: '\\supseteq', in: '\\in', owns: '\\ni', ni: '\\ni', notin: '\\notin', le: '\\le', leq: '\\le', ge: '\\ge', geq: '\\ge',
    sqsubset: '\\sqsubset', sqsupset: '\\sqsupset', sqsubseteq: '\\sqsubseteq', sqsupseteq: '\\sqsupseteq', lll: '\\lll', ggg: '\\ggg',
    prec: '\\prec', succ: '\\succ', uplus: '\\uplus',
    nwarrow: '\\nwarrow', searrow: '\\searrow', nearrow: '\\nearrow', swarrow: '\\swarrow', hookleft: '\\hookleftarrow', hookright: '\\hookrightarrow', mapsto: '\\mapsto',
    cdots: '\\cdots', ldots: '\\ldots', vdots: '\\vdots', ddots: '\\ddots', triangle: '\\triangle', angle: '\\angle', msangle: '\\measuredangle',
    sangle: '\\sphericalangle', rtangle: '\\text{⊾}', vdash: '\\vdash', hleft: '\\dashv', bot: '\\bot', top: '\\top', models: '\\models',
    laplace: '\\mathcal{L}', centigrade: '\\text{℃}', fahrenheit: '\\text{℉}', angstrom: '\\text{Å}',
    aleph: '\\aleph', hbar: '\\hbar', imath: '\\imath', jmath: '\\jmath', ohm: '\\Omega', ell: '\\ell', liter: '\\ell', wp: '\\wp', imag: '\\Im',
    vartheta: '\\vartheta', varpi: '\\varpi', varsigma: '\\varsigma', varupsilon: '\\upsilon', varphi: '\\varphi', varepsilon: '\\varepsilon',
    lbrace: '\\{', rbrace: '\\}', lceil: '\\lceil', rceil: '\\rceil', lfloor: '\\lfloor', rfloor: '\\rfloor',
  };
  // 소문자는 홑화살표, 대문자는 겹화살표
  const ARROW = {
    larrow: ['\\leftarrow', '\\Leftarrow'], rarrow: ['\\rightarrow', '\\Rightarrow'], uparrow: ['\\uparrow', '\\Uparrow'], downarrow: ['\\downarrow', '\\Downarrow'],
    udarrow: ['\\updownarrow', '\\Updownarrow'], lrarrow: ['\\leftrightarrow', '\\Leftrightarrow'], vert: ['|', '\\|'],
  };
  const BIG = {
    sum: '\\sum', prod: '\\prod', union: '\\bigcup', inter: '\\bigcap', bigsqcup: '\\bigsqcup', bigoplus: '\\bigoplus', bigotimes: '\\bigotimes',
    int: '\\int', dint: '\\iint', tint: '\\iiint', oint: '\\oint', odint: '\\oiint', otint: '\\oiiint',
    smallsum: '\\textstyle\\sum\\nolimits', smallprod: '\\textstyle\\prod\\nolimits', smallunion: '\\cup', smallinter: '\\cap', smallcoprod: '\\amalg', smallint: '\\smallint', smalloint: '\\textstyle\\oint',
  };
  // [한 글자, 여러 글자]
  const DECO = {
    hat: ['\\hat', '\\widehat'], check: ['\\check', '\\widecheck'], tilde: ['\\tilde', '\\widetilde'], acute: ['\\acute', '\\acute'], grave: ['\\grave', '\\grave'],
    dot: ['\\dot', '\\dot'], ddot: ['\\ddot', '\\ddot'], bar: ['\\overline', '\\overline'], vec: ['\\overrightarrow', '\\overrightarrow'],
    dyad: ['\\overleftrightarrow', '\\overleftrightarrow'], under: ['\\underline', '\\underline'], arch: ['\\overgroup', '\\overgroup'], box: ['\\boxed', '\\boxed'],
  };
  const MATRIX = { matrix: 'matrix', pmatrix: 'pmatrix', bmatrix: 'bmatrix', dmatrix: 'vmatrix' };
  const OPS = { '<->': '\\leftrightarrow', '->': '\\rightarrow', '<<<': '\\lll', '>>>': '\\ggg', '<<': '\\ll', '>>': '\\gg', '<=': '\\le', '>=': '\\ge', '!=': '\\neq', '==': '\\equiv', '+-': '\\pm', '-+': '\\mp' };
  const XARROW = {
    '\\rightarrow': '\\xrightarrow', '\\leftarrow': '\\xleftarrow', '\\leftrightarrow': '\\xleftrightarrow',
    '\\Rightarrow': '\\xRightarrow', '\\Leftarrow': '\\xLeftarrow', '\\Leftrightarrow': '\\xLeftrightarrow',
  };
  // 표시용으로 감쌀 때 기호 앞뒤 간격을 지키기 위한 분류
  const BIN = new Set('times div divide plusminus minusplus cdot circ bullet ast star bigcirc cap cup sqcap sqcup oplus ominus otimes odot oslash vee wedge uplus dsum xor diamond smallunion smallinter smallcoprod + - * +- -+ × ÷ ± ∓ ·'.split(' '));
  const REL = new Set('identical ne neq doteq image reimage sim approx simeq cong equiv asymp iso propto subset supset subseteq supseteq in owns ni notin le leq ge geq sqsubset sqsupset sqsubseteq sqsupseteq lll ggg prec succ nwarrow searrow nearrow swarrow hookleft hookright mapsto vdash hleft models therefore because larrow rarrow uparrow downarrow udarrow lrarrow = < > : <-> -> <<< >>> << >> <= >= != == ≤ ≥ ≠ ∈ ∉ ⊂ ⊃ → ← ↔ ⇒ ⇔ ∴ ∵'.split(' '));
  const INFIX = new Set(['over', 'atop', 'choose', 'lsub', 'lsup']);
  const CMDS = new Set([...INFIX, ...Object.keys(MATRIX), 'sqrt', 'root', 'of', 'left', 'right', 'cases', 'pile', 'lpile', 'rpile', 'eqalign', 'binom', 'rel', 'buildrel', 'bigg',
    'not', 'color', 'ladder', 'sladder', 'longdiv', 'rm', 'it', 'bold', 'rmbold', 'sup', 'sub', 'overbrace', 'underbrace', 'col', 'lcol', 'rcol', 'ccol', ...Object.keys(DECO)]);

  function tokenize(src) {
    const re = /\s+|"([^"]*)"?|\d+(?:\.\d+)?|[A-Za-z]+|[가-힣ㄱ-ㅎㅏ-ㅣ一-龥]+|<->|->|<<<|>>>|<<|>>|<=|>=|!=|==|\+-|-\+|[\s\S]/gu;
    const out = [];
    let m, sp = true;
    while ((m = re.exec(src))) {
      const v = m[0];
      if (/^\s/.test(v)) { sp = true; continue; }
      const t = m[1] != null ? 'str' : /^\d/.test(v) ? 'num' : /^[A-Za-z]/.test(v) ? 'word' : /^[가-힣ㄱ-ㅎㅏ-ㅣ一-龥]/.test(v) ? 'ko' : v.length === 1 && '{}#&^_~`'.includes(v) ? v : 'sym';
      out.push({ t, v: m[1] != null ? m[1] : v, sp, at: m.index, end: re.lastIndex });
      sp = false;
    }
    return out;
  }

  const esc = (s) => s.replace(/[\\{}$%#&_^~]/g, (c) => ({ '\\': '\\textbackslash{}', '^': '\\textasciicircum{}', '~': '\\textasciitilde{}' }[c] || '\\' + c));

  function convert(src, opt) {
    const slots = opt && opt.slots;
    // mark: 그려진 조각마다 원문 위치(data-s, data-e)를 붙여 클릭한 곳을 찾을 수 있게 한다
    const mark = opt && opt.mark, spans = (opt && opt.spans) || [], fix = (opt && opt.fix) || [];
    let mute = 0;
    const T = tokenize(src);
    let i = 0;
    const low = (k) => (T[k] && T[k].t === 'word' ? T[k].v.toLowerCase() : '');
    const isCmd = (k) => CMDS.has(low(k)) || Object.hasOwn(BIG, low(k)) || (T[k]?.t === 'word' && /^[lL]im$/.test(T[k].v));
    const is = (k, t) => T[k] && T[k].t === t;

    const tag = (s, e, x, extra) => (mark && !mute ? `\\htmlData{s=${s},e=${e}${extra || ''}}{${x}}` : x);
    // 글자나 기호 하나. key면 여러 글자로 된 명령어라 통째로 다룬다
    function leaf(s, e, x, name, key) {
      if (!mark || mute) return x;
      const t = tag(s, e, x, key ? ',k=1' : '');
      return BIN.has(name) ? `\\mathbin{${t}}` : REL.has(name) ? `\\mathrel{${t}}` : /^[([]$/.test(name) ? `\\mathopen{${t}}` : /^[)\]!]$/.test(name) ? `\\mathclose{${t}}` : /^[,;]$/.test(name) ? `\\mathpunct{${t}}` : t;
    }
    const endPrev = () => (i ? T[i - 1].end : 0);
    const quietly = (fn) => { mute++; const v = fn(); mute--; return v; };
    function word(w, font, at) {
      const x = plainWord(w, font);
      if (!mark || mute) return x;
      const l = w.toLowerCase();
      if (ROMAN.has(w) || w === 'DEG' || Object.hasOwn(ARROW, l) || GREEK.includes(l) || Object.hasOwn(SYM, l)) return leaf(at, at + w.length, x, l, true);
      const f = PREFIX.find((p) => w.startsWith(p));
      if (f) return leaf(at, at + f.length, plainWord(f, font), f, true) + word(w.slice(f.length), font, at + f.length);
      return [...w].map((c, k) => tag(at + k, at + k + 1, plainWord(c, font))).join('');
    }
    function plainWord(w, font) {
      const l = w.toLowerCase();
      if (ROMAN.has(w)) return `\\operatorname{${w}}`;
      if (w === 'DEG') return '{}^{\\circ}';
      if (Object.hasOwn(ARROW, l)) return ARROW[l][w === w.toUpperCase() ? 1 : 0] + ' ';
      if (GREEK.includes(l)) return '\\' + (w[0] === w[0].toUpperCase() ? l[0].toUpperCase() + l.slice(1) : l) + ' ';
      if (Object.hasOwn(SYM, l)) return SYM[l] + ' ';
      const f = PREFIX.find((p) => w.startsWith(p));
      if (f) return `\\operatorname{${f}}${plainWord(w.slice(f.length), font)}`;
      return font === 'rm' ? `\\mathrm{${w}}` : font === 'bold' ? `\\boldsymbol{${w}}` : font === 'rmbold' ? `\\mathbf{${w}}` : w;
    }
    const plainTok = (k) => T[k] && (T[k].t === 'num' || T[k].t === 'ko' || T[k].t === 'word') && !isCmd(k);
    function atom(font) {
      const k = T[i++];
      const each = (fn) => (mark && !mute ? [...k.v].map((c, n) => tag(k.at + n, k.at + n + 1, fn(c))).join('') : fn(k.v));
      if (k.t === 'num') return each(/^(bold|rmbold)$/.test(font) ? (c) => `\\mathbf{${c}}` : (c) => c);
      if (k.t === 'ko') return each((c) => `\\text{${c}}`);
      return word(k.v, font, k.at);
    }
    // 빈칸으로 구분되는 한 항. 붙여 쓴 숫자와 글자는 한 항이다
    function run(font) {
      let s = atom(font);
      while (plainTok(i) && !T[i].sp) s += atom(font);
      return s;
    }
    // 명령어의 인수 하나
    function arg(font) {
      const k = T[i];
      if (!k || k.t === '}' || k.t === '#' || k.t === '&') { fix.push([endPrev(), endPrev()]); return slot(endPrev()); }
      if (k.t === '{') return group(font);
      let x;
      if (plainTok(i)) x = run(font);
      else if (k.t === 'sym' && /^[-+]$/.test(k.v) && T[i + 1] && !T[i + 1].sp && plainTok(i + 1)) { i++; x = leaf(k.at, k.end, k.v, k.v) + run(font); }
      else x = item({ font }) || '';
      fix.push([k.at, endPrev()]); // 중괄호 없이 쓴 인수
      return x;
    }
    const slot = (at) => (slots ? tag(at, at, '{\\color{#0f766e}\\square}', ',slot=1') : '');
    function group(font) {
      const at = T[i++].end; // {
      const r = rows(font);
      if (is(i, '}')) i++;
      if (r.length === 1 && r[0].length === 1) return r[0][0] || slot(at);
      return `\\begin{matrix}${r.map((c) => c.join('&')).join('\\\\')}\\end{matrix}`;
    }
    // }, 또는 끝까지. # 은 줄, & 은 칸
    function rows(font) {
      const out = [[]], st = { font };
      for (;;) {
        out[out.length - 1].push(seq(st));
        if (is(i, '&')) i++;
        else if (is(i, '#')) { i++; out.push([]); } else return out;
      }
    }
    // { ... } 안의 줄과 칸. 괄호가 없으면 항 하나
    function body(font) {
      if (!is(i, '{')) return [[arg(font)]];
      i++;
      const r = rows(font);
      if (is(i, '}')) i++;
      return r;
    }
    const grid = (r) => r.map((c) => c.join(' & ')).join(' \\\\ ');
    const array = (r, a) => `\\begin{array}{${a.repeat(Math.max(...r.map((c) => c.length)))}}${grid(r)}\\end{array}`;

    function raw() { // { } 안의 원문
      if (!is(i, '{')) return T[i] ? T[i++].v : '';
      const from = T[i].at + 1;
      let d = 0;
      for (; i < T.length; i++) {
        if (T[i].t === '{') d++;
        if (T[i].t === '}' && !--d) return src.slice(from, T[i++].at);
      }
      return src.slice(from);
    }
    function delim() {
      const k = T[i];
      if (!k) return '.';
      i++;
      if (k.t === '{' || k.t === '}') return '\\' + k.v;
      const l = k.v.toLowerCase();
      if (l === 'vert') return k.v === 'VERT' ? '\\|' : '|';
      if (/^(lbrace|rbrace|lceil|rceil|lfloor|rfloor)$/.test(l)) return SYM[l];
      if (k.v === '<') return '\\langle';
      if (k.v === '>') return '\\rangle';
      if ('()[]|/'.includes(k.v)) return k.v;
      if (k.v !== '.') i--;
      return '.';
    }
    const digits = (s) => s.replace(/[^0-9.]/g, '');

    function command(st) {
      const font = st.font, w = T[i].v, l = w.toLowerCase();
      i++;
      if (/^[lL]im$/.test(w)) return `\\operatorname*{${w}}`;
      if (Object.hasOwn(BIG, l)) return BIG[l] + ' ';
      if (Object.hasOwn(DECO, l)) {
        const a = arg(font);
        return `${DECO[l][a.replace(/\\htmlData\{[^}]*\}/g, '').replace(/[{}]/g, '').replace(/\\[a-zA-Z]+|\s/g, 'x').length > 1 ? 1 : 0]}{${a}}`;
      }
      if (Object.hasOwn(MATRIX, l)) {
        // matrix { col{a#b} col{c#d} } 는 칸 단위 입력
        const env = MATRIX[l];
        if (is(i, '{') && /^[lrc]?col$/.test(low(i + 1))) {
          i++;
          const cs = [];
          let al = '';
          while (/^[lrc]?col$/.test(low(i))) {
            al += { l: 'l', r: 'r' }[low(i)[0]] || 'c';
            i++;
            cs.push(body(font).map((c) => c.join(' ')));
          }
          if (is(i, '}')) i++;
          const n = Math.max(...cs.map((c) => c.length));
          const t = `\\begin{array}{${al}}${Array.from({ length: n }, (_, r) => cs.map((c) => c[r] || '').join(' & ')).join(' \\\\ ')}\\end{array}`;
          const d = { pmatrix: ['(', ')'], bmatrix: ['[', ']'], vmatrix: ['|', '|'] }[env];
          return d ? `\\left${d[0]}${t}\\right${d[1]}` : t;
        }
        return `\\begin{${env}}${grid(body(font))}\\end{${env}}`;
      }
      switch (l) {
        case 'rm': case 'it': case 'bold': case 'rmbold': st.font = l === 'it' ? '' : l; return '';
        case 'sqrt': case 'root': {
          const a = arg(font);
          if (low(i) === 'of') { i++; return `\\sqrt[${a}]{${arg(font)}}`; }
          return `\\sqrt{${a}}`;
        }
        case 'left': {
          const a = delim();
          let s = '';
          for (;;) {
            s += seq({ font }, true);
            if (is(i, '&') || is(i, '#')) { i++; s += '\\ '; } else break;
          }
          let b = '.';
          if (low(i) === 'right') { i++; b = delim(); }
          return `\\left${a} ${s}\\right${b} `;
        }
        case 'cases': return `\\begin{cases}${grid(body(font))}\\end{cases}`;
        case 'pile': return array(body(font), 'c');
        case 'lpile': return array(body(font), 'l');
        case 'rpile': return array(body(font), 'r');
        case 'eqalign': return `\\begin{aligned}${grid(body(font))}\\end{aligned}`;
        case 'binom': { const a = arg(font); return `\\binom{${a}}{${arg(font)}}`; }
        case 'overbrace': { const a = arg(font); return `\\overbrace{${a}}^{${is(i, '{') ? arg(font) : ''}}`; }
        case 'underbrace': { const a = arg(font); return `\\underbrace{${a}}_{${is(i, '{') ? arg(font) : ''}}`; }
        case 'rel': case 'buildrel': {
          const a = quietly(() => item({ font }) || '').trim(), up = arg(font), dn = l === 'rel' ? arg(font) : '';
          return XARROW[a] ? `${XARROW[a]}[${dn}]{${up}}` : `\\mathrel{\\underset{${dn}}{\\overset{${up}}{${a}}}}`;
        }
        case 'bigg': {
          const k = T[i];
          if (k && (('()[]|/'.includes(k.v)) || /^(uparrow|downarrow|vert)$/i.test(k.v))) return `\\Bigg${delimLike()}`;
          return `{\\Large ${quietly(() => item({ font }) || '')}}`;
        }
        case 'not': { const a = quietly(() => item({ font }) || ''); return `\\not ${a}`; }
        case 'color': {
          const c = raw().split(',').map((n) => Math.min(255, Math.max(0, parseInt(n, 10) || 0)));
          const hex = '#' + [0, 1, 2].map((k) => (c[k] || 0).toString(16).padStart(2, '0')).join('');
          return `\\textcolor{${hex}}{${arg(font)}}`;
        }
        case 'ladder': case 'sladder': {
          const r = body(font);
          const last = r.length - 1;
          return `\\begin{array}{rl}${r.map((c, k) => {
            // 마지막 줄은 나누는 수 없이 몫(과 나머지)만 있다. 끝의 빈 칸이 그 표시
            const res = k === last && c.length > 1 && !c[c.length - 1];
            const n = (res ? c : c.slice(1)).filter(Boolean).join('\\enspace ');
            return k < last ? `${c[0]} & \\hspace{-0.8em}\\underline{\\smash{\\big)}\\,${n}\\,}` : `${res ? '' : c[0]} & \\hspace{-0.8em}\\phantom{\\big)}\\,${n}`;
          }).join(' \\\\ ')}\\end{array}`;
        }
        case 'longdiv': {
          const d = raw(), q = digits(raw()), ls = raw().split('#').map((x) => x.trim());
          const n = digits(ls[0] || ''), D = n.length;
          const ph = (k) => (k > 0 ? `\\phantom{${'0'.repeat(k)}}` : '');
          const manual = ls.some((x) => x.includes('~'));
          const steps = ls.slice(1).map((x, k) => {
            const v = digits(x);
            if (manual) return ph((/^~*/.exec(x)[0]).length) + v;
            const right = Math.min(D - 1, D - q.length + (k >> 1) + (k % 2));
            return ph(right + 1 - v.length) + v;
          });
          return `\\begin{array}{rl}& \\hspace{-0.8em}\\phantom{\\big)}${ph(D - q.length)}${q} \\\\ ${digits(d)} & \\hspace{-0.8em}\\overline{\\smash{\\big)}${n}}${steps.map((x, k) => ` \\\\ & \\hspace{-0.8em}\\phantom{\\big)}${k % 2 || k === steps.length - 1 ? x : `\\underline{${x}}`}`).join('')}\\end{array}`;
        }
        case 'sup': return `{}^{${arg(font)}}`;
        case 'sub': return `{}_{${arg(font)}}`;
        case 'col': case 'lcol': case 'rcol': case 'ccol': return array(body(font), { l: 'l', r: 'r' }[l[0]] || 'c');
        default: return ''; // of, right 등이 혼자 나온 경우
      }
    }
    function delimLike() {
      const k = T[i], l = k.v.toLowerCase();
      if (l === 'uparrow' || l === 'downarrow') { i++; return '\\' + l; }
      return delim();
    }

    // 첨자를 뺀 항목 하나
    function item(st) {
      const k = T[i];
      if (!k) return null;
      if (k.t === '{') return `{${group(st.font)}}`;
      if (isCmd(i)) return command(st);
      if (plainTok(i)) return run(st.font);
      i++;
      const lf = (x, name) => leaf(k.at, k.end, x, name || k.v, k.v.length > 1);
      if (k.t === 'str') return tag(k.at, k.end, `\\text{${esc(k.v)}}`, ',k=1');
      if (k.t === '^' || k.t === '_') return ''; // 첨자 기호가 거듭 나온 경우
      if (k.t === '~') return tag(k.at, k.end, '\\ ');
      if (k.t === '`') return tag(k.at, k.end, '\\,');
      if (Object.hasOwn(OPS, k.v)) return lf(OPS[k.v] + ' ');
      if (/[\\%$]/.test(k.v)) return lf(k.v === '\\' ? '\\backslash ' : '\\' + k.v);
      return lf(/^[\x21-\x7e]$/.test(k.v) || /[·×÷±∓≤≥≠∞°′√∑∫π∈∉⊂⊃∪∩→←↔⇒⇔∠△∴∵…]/.test(k.v) ? k.v : `\\text{${esc(k.v)}}`);
    }

    // 큰 연산자는 감싸도 위아래 첨자 자리가 유지되어야 한다
    const bigTag = (s0, e, x, l) => (!mark || mute ? x : /^small(union|inter|coprod)$/.test(l) ? leaf(s0, e, x, l, true)
      : `\\mathop{${tag(s0, e, x.replace('\\nolimits', ''), ',k=1')}}${/int$|^small/.test(l) ? '\\nolimits' : '\\limits'} `);

    function seq(st, inLeft) {
      const out = []; // { x: LaTeX, s, e: 원문 범위, box: 통째로 지울 구조, group: { } 하나 }
      let used = { '^': false, _: false };
      const fresh = () => { used = { '^': false, _: false }; };
      const last = () => { if (!out.length) out.push({ x: '{}', s: endPrev(), e: endPrev(), none: true }); return out[out.length - 1]; };
      while (i < T.length) {
        const k = T[i];
        if (k.t === '}' || k.t === '&' || k.t === '#') break;
        const l = low(i);
        if (l === 'right') { if (inLeft) break; i++; delim(); continue; }
        if (k.t === '^' || k.t === '_' || l === 'sup' || l === 'sub') {
          const p = last();
          i++;
          const c = k.t === '_' || l === 'sub' ? '_' : '^';
          const a = arg(st.font).replace(/\\dfrac/g, '\\frac'); // 첨자 안의 분수는 작게
          if (used[c]) { p.x = `{${p.x}}`; fresh(); }
          p.x += `${c}{${a}}`;
          p.e = endPrev(); p.group = false; p.wrap = true;
          spans.push([k.at, p.e]);
          used[c] = true;
          continue;
        }
        if (INFIX.has(l)) {
          let a = out.pop();
          if (!a) { a = { x: slot(k.at), s: k.at, e: k.at }; fix.push([k.at, k.at]); } else if (!a.group) fix.push([a.s, a.e]);
          i++;
          const b0 = T[i] ? T[i].at : 0, wasGroup = is(i, '{');
          let b = arg(st.font);
          // 분모 뒤의 첨자는 분모에 붙는다
          if (is(i, '^') || is(i, '_')) {
            while (is(i, '^') || is(i, '_')) { const c = T[i++].t; b += `${c}{${arg(st.font)}}`; }
            if (!wasGroup) fix.splice(fix.findIndex((f) => f[0] === b0 && f[1] !== b0), 1);
            fix.push([b0, endPrev()]);
          }
          const x = l === 'over' ? `\\dfrac{${a.x}}{${b}}` : l === 'atop' ? `{{${a.x}}\\atop{${b}}}` : l === 'choose' ? `\\binom{${a.x}}{${b}}` : `{}${l === 'lsub' ? '_' : '^'}{${b}}${a.x}`;
          out.push({ x, s: a.s, e: endPrev(), wrap: true, box: true });
          fresh();
          continue;
        }
        if (k.t === 'sym' && k.v === "'") {
          const p = last();
          i++;
          p.x = used['^'] ? `{${p.x}}'` : `${p.x}'`;
          p.e = k.end; p.group = false; p.wrap = true;
          continue;
        }
        const cmd = isCmd(i), big = Object.hasOwn(BIG, l) || /^[lL]im$/.test(k.v), grp = k.t === '{';
        let x = item(st);
        if (!x) continue;
        if (cmd && big) x = bigTag(k.at, k.end, x, l);
        out.push({ x, s: k.at, e: endPrev(), group: grp, wrap: (cmd && !big) || grp, box: (cmd && !big) || grp });
        fresh();
      }
      return out.map((p) => {
        if (p.box) spans.push([p.s, p.e]);
        return p.wrap && !p.none ? tag(p.s, p.e, p.x) : p.x;
      }).join(' ');
    }

    let r = rows('');
    while (i < T.length) { i++; const more = rows(''); r[r.length - 1].push(...more.shift()); r = r.concat(more); } // 짝이 안 맞는 } 는 건너뛴다
    if (r.length === 1) return r[0].join('\\quad ');
    return r.some((c) => c.length > 1) ? `\\begin{aligned}${grid(r)}\\end{aligned}` : array(r, 'l');
  }

  /* 중괄호 없이 쓴 인수에 { } 를 채운다. 1 over 2 → {1} over {2}
     그림 위에서 고칠 때 이어 친 글자가 분자나 첨자를 벗어나지 않게 하기 위해서다 */
  function brace(src, caret) {
    const fix = [];
    convert(src, { fix });
    const at = new Map();
    const add = (p, k) => { if (!at.has(p)) at.set(p, { close: 0, empty: 0, open: 0 }); at.get(p)[k]++; };
    for (const [a, z] of fix) if (a === z) add(a, 'empty'); else { add(a, 'open'); add(z, 'close'); }
    let out = '', c = caret;
    for (let p = 0; p <= src.length; p++) {
      const f = at.get(p);
      if (f) {
        const t = '}'.repeat(f.close), u = ' {}'.repeat(f.empty) + '{'.repeat(f.open);
        if (p < caret) c += t.length + u.length;
        else if (p === caret && f.open) c += t.length + u.length;
        out += t + u;
      }
      out += src[p] || '';
    }
    return { src: out, caret: c };
  }

  /* LaTeX → 한글 수식. 모르는 명령이 있으면 null */
  function fromTex(tex) {
    const T = tex.match(/\\[a-zA-Z]+\*?|\\[\s\S]|[\s\S]/g) || [];
    const back = { leq: 'le', geq: 'ge', neq: '!=', ne: '!=', to: '->', infty: 'inf', cdot: 'cdot', pm: '+-', mp: '-+', emptyset: 'emptyset', varnothing: 'emptyset', ast: 'ast', neg: 'lnot', exists: 'exist', ni: 'owns', cup: 'smallunion', cap: 'smallinter', bigcup: 'union', bigcap: 'inter', sum: 'sum', prod: 'prod', int: 'int', iint: 'dint', iiint: 'tint', oint: 'oint', lim: 'lim', leftarrow: 'larrow', rightarrow: '->', leftrightarrow: '<->', Rightarrow: 'RARROW', Leftarrow: 'LARROW', Leftrightarrow: 'LRARROW', perp: 'bot', dots: 'ldots', degree: 'DEG', mid: '|', vert: '|', lbrace: 'lbrace', rbrace: 'rbrace', langle: '<', rangle: '>' };
    for (const g of GREEK) { back[g] = g; back[g[0].toUpperCase() + g.slice(1)] = g[0].toUpperCase() + g.slice(1); }
    for (const [k, v] of Object.entries(SYM)) { const m = /^\\([a-zA-Z]+)$/.exec(v); if (m && !back[m[1]]) back[m[1]] = k; }
    for (const f of ROMAN) back[f] ??= f;
    const deco = { overline: 'bar', bar: 'bar', vec: 'vec', overrightarrow: 'vec', hat: 'hat', widehat: 'hat', tilde: 'tilde', widetilde: 'tilde', dot: 'dot', ddot: 'ddot', underline: 'under', acute: 'acute', grave: 'grave', check: 'check', overleftrightarrow: 'dyad', boxed: 'box' };
    const env = { cases: 'cases', pmatrix: 'pmatrix', bmatrix: 'bmatrix', vmatrix: 'dmatrix', matrix: 'matrix', aligned: 'eqalign' };
    const bad = () => { throw new Error('unknown'); };
    let i = 0;
    const skip = () => { while (/^\s$/.test(T[i] || '')) i++; };
    const rawArg = () => { skip(); if (T[i++] !== '{') bad(); let t = '', d = 1; for (; i < T.length; i++) { if (T[i] === '{') d++; if (T[i] === '}' && !--d) { i++; return t; } t += T[i]; } return bad(); };
    const arg = () => { skip(); if (i >= T.length) bad(); if (T[i] === '{') { i++; const t = seq('}'); i++; return `{${t}}`; } return `{${one().trim()}}`; };
    const delim = () => { skip(); const t = T[i++] || bad(); const m = { '\\{': 'lbrace', '\\}': 'rbrace', '\\langle': '<', '\\rangle': '>', '\\vert': '|', '\\|': 'VERT', '\\lfloor': 'lfloor', '\\rfloor': 'rfloor', '\\lceil': 'lceil', '\\rceil': 'rceil' }; return m[t] || (/^[()[\]|./]$/.test(t) ? t : bad()); };
    function one() {
      const t = T[i++];
      if (/^\s$/.test(t)) return ' ';
      if (t === '{') { const x = seq('}'); i++; return `{${x}}`; }
      if (t === '^' || t === '_') return `${t}${arg()} `;
      if (/^[a-zA-Z]$/.test(t)) {
        let w = t;
        while (/^[a-zA-Z]$/.test(T[i] || '')) w += T[i++];
        // 이어 쓴 글자가 한글 수식 명령어와 겹치면 띄운다
        const plain = quiet(w) === w;
        return plain ? w : [...w].join(' ');
      }
      if (t[0] !== '\\') return /^[#&~`"$%\\]$/.test(t) ? bad() : t;
      const c = t.slice(1);
      if (/^[dt]?frac$/.test(c)) {
        const x = `${arg()} over ${arg()}`;
        skip();
        return /^[\^_']$/.test(T[i] || '') ? ` {${x}} ` : ` ${x} `; // 뒤에 첨자가 붙으면 분수 전체를 묶는다
      }
      if (c === 'sqrt') { skip(); if (T[i] === '[') { i++; const n = seq(']'); i++; return ` root {${n}} of ${arg()} `; } return ` sqrt ${arg()} `; }
      if (c === 'binom') { const a = arg(); return ` binom ${a} ${arg()} `; }
      if (Object.hasOwn(deco, c)) return ` ${deco[c]} ${arg()} `;
      if (c === 'text') { const x = rawArg(); return /["\\$]/.test(x) ? bad() : ` "${x}" `; }
      if (c === 'mathrm' || c === 'operatorname') return ` {rm ${rawArg().replace(/[^A-Za-z0-9 ]/g, bad)}} `;
      if (c === 'left') { const a = delim(), x = seq('\\right'); i++; return ` left ${a} ${x} right ${delim()} `; }
      if (c === 'begin') {
        const n = rawArg();
        if (!Object.hasOwn(env, n)) bad();
        let x = '';
        for (;;) { x += seq('\\end', true); if (i >= T.length) bad(); if (T[i] === '&') { i++; x += ' & '; } else if (T[i] === '\\\\') { i++; x += ' # '; } else break; }
        i++; if (rawArg() !== n) bad();
        return ` ${env[n]}{${x.replace(/ # \s*$/, '')}} `;
      }
      if (c === 'displaystyle' || c === 'limits' || c === '!') return '';
      if (c === ',' || c === ':') return ' ` ';
      if (c === ';' || c === ' ' || c === 'quad') return ' ~ ';
      if (c === 'qquad') return ' ~~ ';
      if (c === '{') return ' lbrace ';
      if (c === '}') return ' rbrace ';
      if (c === '%') return '%';
      if (c === '|') return ' VERT ';
      return Object.hasOwn(back, c) ? ` ${back[c]} ` : bad();
    }
    function seq(stop, table) {
      let x = '';
      while (i < T.length && T[i] !== stop) {
        if (T[i] === '}' || T[i] === '\\right') bad();
        if (T[i] === '&' || T[i] === '\\\\') { if (table) break; bad(); }
        x += one();
      }
      if (stop && i >= T.length) bad();
      return x;
    }
    const quiet = (w) => convert(w).replace(/\s/g, '');
    try { return seq().replace(/ {2,}/g, ' ').trim(); } catch (e) { return null; }
  }

  root.HwpEq = { convert, brace, fromTex, SYM, GREEK };
})(typeof window === 'undefined' ? globalThis : window);
