/* 한글 문서(.hwpx) → 문제집.
   1. MathMaker에서 만든 그대로면 안에 담아 둔 원본을 쓴다
   2. MathMaker에서 만들고 한글에서 고쳤으면 고친 내용을 읽어 블록으로 되돌린다
   3. 다른 한글 문서면 문제 번호(1. 2) 0001 자동 번호 미주)와 ①~⑤를 보고 나눈다
   본 제품은 한글과컴퓨터의 한글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다. */
(function () {
  'use strict';
  const MARKS = '①②③④⑤';
  const toMm = (u) => Math.round(u * 254 / 7200) / 10;

  /* ---------- zip 읽기 ---------- */
  async function unzip(buf) {
    const v = new DataView(buf), u8 = new Uint8Array(buf);
    let e = u8.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054B50) e--;
    if (e < 0) throw new Error('zip이 아님');
    const files = new Map();
    let p = v.getUint32(e + 16, true);
    for (let n = v.getUint16(e + 10, true); n > 0 && v.getUint32(p, true) === 0x02014B50; n--) {
      const nl = v.getUint16(p + 28, true), name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
      files.set(name, { how: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), at: v.getUint32(p + 42, true) });
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    const bytes = async (name) => {
      const f = files.get(name);
      if (!f) return null;
      const s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true);
      const raw = u8.subarray(s, s + f.size);
      if (!f.how) return raw;
      return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    };
    return { bytes, text: async (n) => { const b = await bytes(n); return b && new TextDecoder().decode(b); } };
  }

  /* ---------- XML 도우미. 이름공간은 보지 않는다 ---------- */
  const kids = (e, n) => (e ? [...e.children].filter((c) => !n || c.localName === n) : []);
  const kid = (e, ...path) => path.reduce((x, n) => x && kids(x, n)[0], e) || null;
  const all = (e, n) => [...e.getElementsByTagNameNS('*', n)];
  const at = (e, n, d) => (e && e.hasAttribute(n) ? e.getAttribute(n) : d);
  const num = (e, n) => { const x = +at(e, n, 0) || 0; return x > 0x7FFFFFFF ? x - 0x100000000 : x; }; // 음수는 부호 없는 수로 적혀 있다
  const color = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c.toLowerCase() : '');
  const parse = (s) => {
    const d = new DOMParser().parseFromString(s, 'text/xml');
    if (d.getElementsByTagName('parsererror').length) throw new Error('XML을 읽지 못함');
    return d.documentElement;
  };

  const FACES = [[/바탕|명조|batang|serif|myungjo/i, 'serif'], [/고딕|gothic|돋움|dotum|굴림/i, 'gothic'], [/궁서|gungs/i, 'gungsuh']];
  const EXACT = { 바탕: 'batang', 돋움: 'dotum', 궁서: 'gungsuh', '맑은 고딕': 'gothic', 함초롬바탕: 'serif' };
  const face = (n) => EXACT[n] || (FACES.find(([r]) => r.test(n)) || [0, 'serif'])[1];

  function readHead(root) {
    const fonts = kids(all(root, 'fontface').find((f) => at(f, 'lang') === 'HANGUL')).map((f) => at(f, 'face', ''));
    const fills = new Map(all(root, 'borderFill').map((b) => [at(b, 'id'), { fill: color(at(all(b, 'winBrush')[0], 'faceColor')), line: ['left', 'top'].map((n) => kid(b, n + 'Border')).find((x) => at(x, 'type', 'NONE') !== 'NONE'), bottom: kid(b, 'bottomBorder') }]));
    const chars = new Map(all(root, 'charPr').map((c) => [at(c, 'id'), {
      z: num(c, 'height') / 100, c: color(at(c, 'textColor')), h: color(at(c, 'shadeColor')),
      b: !!kid(c, 'bold'), i: !!kid(c, 'italic'), u: at(kid(c, 'underline'), 'type', 'NONE') === 'BOTTOM',
      s: !/^(NONE|3D)$/.test(at(kid(c, 'strikeout'), 'shape', 'NONE')), f: face(fonts[num(kid(c, 'fontRef'), 'hangul')] || ''),
    }]));
    const paras = new Map(all(root, 'paraPr').map((p) => {
      const m = all(p, 'margin')[0], hd = kid(p, 'heading');
      return [at(p, 'id'), { align: at(kid(p, 'align'), 'horizontal', 'LEFT'), next: num(kid(m, 'next'), 'value'), auto: /NUMBER/.test(at(hd, 'type', '')) && !num(hd, 'level') }];
    }));
    const text = all(root, 'style').filter((s) => at(s, 'engName') === 'MathMaker Text').map((s) => at(s, 'id'));
    return { fills, chars, paras, textStyle: new Set(text) };
  }

  /* 문단 → { items, align, … }. 문단 안의 개체도 순서대로 items에 담는다 */
  function readPara(p, H, lost) {
    const pr = H.paras.get(at(p, 'paraPrIDRef')) || {};
    const out = { items: [], align: pr.align, next: pr.next || 0, auto: pr.auto, isText: H.textStyle.has(at(p, 'styleIDRef')), col: at(p, 'columnBreak') === '1', page: at(p, 'pageBreak') === '1' };
    for (const r of kids(p, 'run')) {
      const st = H.chars.get(at(r, 'charPrIDRef')) || {};
      const text = (s) => {
        const l = out.items[out.items.length - 1];
        if (l && l.t != null && l.st === st) l.t += s; else if (s) out.items.push({ t: s, st });
      };
      for (const e of kids(r)) {
        const n = e.localName;
        if (n === 't') {
          for (const c of e.childNodes) {
            if (c.nodeType === 3) text(c.data);
            else if (c.localName === 'tab') text('\t');
            else if (c.localName === 'lineBreak') text('\n');
            else if (/^(nbSpace|fwSpace)$/.test(c.localName)) text(' ');
            else if (c.localName === 'hyphen') text('-');
          }
        } else if (n === 'equation') out.items.push({ eq: (kid(e, 'script')?.textContent || '').replace(/[⟦⟧⟪⟫]/g, '').replace(/\s*\r?\n\s*/g, ' ').trim(), c: color(at(e, 'textColor')), z: num(e, 'baseUnit') / 100, st });
        else if (n === 'tbl') out.items.push({ tbl: e });
        else if (n === 'pic') out.items.push({ pic: e });
        else if (/^(rect|ellipse|line)$/.test(n)) out.items.push({ shape: e });
        else if (n === 'ctrl') {
          if (kid(e, 'endNote')) { out.note = true; lost.note = (lost.note || 0) + 1; }
        } else if (/^(container|ole|chart|video|polygon|curve|arc|connectLine|textart)$/.test(n)) lost.shape = (lost.shape || 0) + 1;
      }
    }
    return out;
  }
  const readParas = (list, H, lost) => kids(list, 'p').map((p) => readPara(p, H, lost));
  const plain = (p) => p.items.map((i) => (i.t != null ? i.t : i.eq != null ? '\uFFFC' : '')).join('');

  /* 문단들 → 저장용 문자열. base와 같은 모양은 적지 않는다 */
  function toRich(paras, base) {
    const clean = (s) => window.Rich.hide(s).replace(/[\u200B\uE000\uE001]/g, '').replace(/\t/g, '  ');
    const lines = [];
    for (const p of paras) {
      const its = p.items.filter((i) => i.t != null || i.eq);
      const solo = p.align === 'CENTER' && its.filter((i) => i.eq).length === 1 && its.every((i) => i.eq || !i.t.trim());
      let s = '';
      for (const i of its) {
        const st = i.st, a = [];
        if (i.eq) {
          if (i.z && Math.abs(i.z - base.z) > 0.3) a.push('z' + Math.round(i.z * 10) / 10);
          if (i.c && i.c !== base.c && i.c !== '#000000' && i.c !== '#1a1a1a') a.push('c' + i.c);
          s += `⟪${solo ? 'd' : 'i'}${a.length ? ';' + a.join(';') : ''}:${i.eq}⟫`;
          continue;
        }
        if (solo) continue;
        if (!!st.b !== !!base.b) a.push('b' + (st.b ? 1 : 0));
        for (const k of ['i', 'u', 's']) if (st[k]) a.push(k + '1');
        if (st.c && st.c !== base.c && st.c !== '#000000' && st.c !== '#1a1a1a') a.push('c' + st.c);
        if (st.h && st.h !== '#ffffff') a.push('h' + st.h);
        if (st.z && Math.abs(st.z - base.z) > 0.3) a.push('z' + Math.min(100, Math.max(4, Math.round(st.z * 10) / 10)));
        if (st.f && st.f !== base.f) a.push('f' + st.f);
        s += clean(i.t).split('\n').map((t) => (t && a.length && (t.trim() || st.u || st.h) ? `⟦${a.join(';')}⟧${t}⟦/⟧` : t)).join('\n');
      }
      const al = { CENTER: 'c', RIGHT: 'r' }[p.align];
      lines.push((al && !solo && s.trim() ? `⟦=${al}⟧` : '') + s.replace(/[ ]+$/, ''));
    }
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    while (lines.length && !lines[0].trim()) lines.shift();
    return lines.join('\n');
  }
  // 문단 앞 n글자를 뗀 사본
  function chop(p, n) {
    const items = [];
    for (const i of p.items) {
      if (n > 0 && i.t != null) { const k = Math.min(n, i.t.length); n -= k; if (i.t.length > k) items.push({ ...i, t: i.t.slice(k) }); } else items.push(i);
    }
    return { ...p, items };
  }
  // ①~⑤를 기준으로 나눈다. 앞은 버리지 않고 rest로 돌려준다
  function cutChoices(p, choices) {
    const rest = { ...p, items: [] };
    let cur = null;
    for (const i of p.items) {
      if (i.t == null) { (cur || rest).items.push(i); continue; }
      for (const part of i.t.split(/([①②③④⑤])/)) {
        const k = part ? MARKS.indexOf(part) : -1;
        if (part.length === 1 && k >= 0) { cur = { ...p, align: 'LEFT', items: [] }; choices[k] = cur; } else if (part) (cur || rest).items.push({ ...i, t: part });
      }
    }
    for (const c of choices) if (c) {
      const t = c.items.filter((i) => i.t != null);
      if (t[0] && t[0] === c.items[0]) t[0].t = t[0].t.trimStart();
      if (t.length && t[t.length - 1] === c.items[c.items.length - 1]) t[t.length - 1].t = t[t.length - 1].t.trimEnd();
    }
    return rest;
  }

  async function read(buf, book0) {
    const z = await unzip(buf);
    const own = await z.text('MathMaker/book.json');
    if (own) return { raw: JSON.parse(own), exact: true };
    const hpfText = await z.text('Contents/content.hpf');
    if (!hpfText) throw new Error('한글 문서가 아님');
    const hpf = parse(hpfText);
    const items = new Map(all(hpf, 'item').map((i) => [at(i, 'id'), at(i, 'href')]));
    const H = readHead(parse(await z.text(items.get('header') || 'Contents/header.xml')));
    const secs = [];
    for (const r of all(hpf, 'itemref')) {
      const href = items.get(at(r, 'idref')) || '';
      if (/section\d+\.xml$/i.test(href)) secs.push(parse(await z.text(href)));
    }
    if (!secs.length) throw new Error('본문이 없음');
    let meta = null;
    const desc = all(hpf, 'meta').find((m) => at(m, 'name') === 'description')?.textContent || '';
    if (desc.startsWith('MathMaker {')) { try { meta = JSON.parse(desc.slice(10)); } catch (e) { /* 일반 문서로 읽는다 */ } }

    const lost = {};
    // 본문에서 가장 많이 쓴 모양을 기본 모양으로 본다
    const use = new Map();
    for (const s of secs) for (const r of all(s, 'run')) {
      const n = kids(r, 't').reduce((t, e) => t + e.textContent.length, 0);
      use.set(at(r, 'charPrIDRef'), (use.get(at(r, 'charPrIDRef')) || 0) + n);
    }
    const top = [...use].sort((a, b) => b[1] - a[1])[0];
    const main = (top && H.chars.get(top[0])) || { z: 10, f: 'serif' };
    const base = meta ? { z: meta.spec.fontSize, f: 'serif', c: '#1a1a1a' } : { z: main.z, f: main.f, c: main.c };

    const images = {}, names = new Map();
    async function image(pic) {
      const id = at(all(pic, 'img')[0], 'binaryItemIDRef'), href = items.get(id);
      if (names.has(id)) return names.get(id);
      let key = '';
      const ext = /\.(png|jpe?g|gif|bmp|webp)$/i.exec(href || '')?.[1].toLowerCase();
      const data = ext && await z.bytes(href);
      if (data) {
        const src = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(new Blob([data], { type: 'image/' + ext.replace('jpg', 'jpeg') })); });
        const im = new Image(); im.src = src;
        try { await im.decode(); key = 'h' + names.size; images[key] = { src, w: im.naturalWidth, h: im.naturalHeight }; } catch (e) { /* 읽을 수 없는 그림 */ }
      }
      if (!key) lost.pic = (lost.pic || 0) + 1;
      names.set(id, key);
      return key;
    }
    const cellsOf = (tbl) => kids(tbl, 'tr').flatMap((r) => kids(r, 'tc')).map((c) => ({ r: num(kid(c, 'cellAddr'), 'rowAddr'), c: num(kid(c, 'cellAddr'), 'colAddr'), fill: H.fills.get(at(c, 'borderFillIDRef'))?.fill || '', line: H.fills.get(at(c, 'borderFillIDRef'))?.line, paras: readParas(kid(c, 'subList'), H, lost) }));
    const floating = (e) => at(kid(e, 'pos'), 'treatAsChar') === '0';

    const pages = [];
    let page = null, B = null, zone = ''; // B: 지금 채우는 블록, zone: 보기 상자 뒤인지
    const newPage = (stage, chapter, m) => { page = { stage, chapter, perCol: m ? m[2] : 4, auto: m ? !!m[1] : true, blocks: [], objects: [] }; pages.push(page); B = null; };
    const open = (b) => { page.blocks.push(b); B = b; zone = ''; return b; };
    const add = (b, k, p) => { (b._ ||= {})[k] ||= []; b._[k].push(p); };

    async function object(e, kind, dy) {
      const pos = kid(e, 'pos'), sz = kid(e, 'sz'), paper = floating(e) && at(pos, 'vertRelTo') === 'PAPER' && at(pos, 'horzRelTo') === 'PAPER';
      const ls = kid(e, 'lineShape');
      const o = { kind, x: paper ? toMm(num(pos, 'horzOffset')) : 60, y: paper ? toMm(num(pos, 'vertOffset')) : 60 + (dy || 0), w: toMm(num(sz, 'width')), h: toMm(num(sz, 'height')) };
      if (kind === 'image') { o.img = await image(e); o.stroke = ''; return o.img && o; }
      if (kind === 'table') {
        const cs = cellsOf(e), rows = Math.max(1, num(e, 'rowCnt')), cols = Math.max(1, num(e, 'colCnt'));
        o.cells = Array.from({ length: rows }, () => Array(cols).fill(''));
        for (const c of cs) if (o.cells[c.r]) o.cells[c.r][c.c] = toRich(c.paras.map((p) => ({ ...p, align: p.align === 'CENTER' ? 'LEFT' : p.align })), base);
        o.fill = cs[0]?.fill || '';
        const b = cs[0]?.line;
        o.stroke = b ? color(at(b, 'color')) || '#333333' : ''; o.line = b ? parseFloat(at(b, 'width')) : 0;
        return o;
      }
      const on = ls && at(ls, 'style', 'SOLID') !== 'NONE' && num(ls, 'width') > 0;
      o.stroke = on ? color(at(ls, 'color')) || '#333333' : ''; o.line = on ? Math.max(0.1, toMm(num(ls, 'width'))) : 0;
      o.fill = color(at(all(kid(e, 'fillBrush') || e, 'winBrush')[0], 'faceColor'));
      if (kind === 'line') o.flip = (num(kid(e, 'startPt'), 'y') > num(kid(e, 'endPt'), 'y')) !== (num(kid(e, 'startPt'), 'x') > num(kid(e, 'endPt'), 'x'));
      const list = kid(e, 'drawText', 'subList');
      if (list) { o.kind = 'text'; o.text = toRich(readParas(list, H, lost), base); }
      return o;
    }

    async function table(e) {
      const cs = cellsOf(e), rows = num(e, 'rowCnt'), cols = num(e, 'colCnt');
      const first = cs[0]?.paras[0] ? plain(cs[0].paras[0]).trim() : '';
      if (rows === 1 && cols === 2 && (meta || /^유형/.test(first)) && cs[0].fill) {
        const st = { z: base.z * 1.05, b: true, f: 'gothic' };
        open({ type: 'heading', label: toRich(cs[0].paras.map((p) => ({ ...p, align: 'LEFT' })), { ...st, z: base.z * 0.95, c: '#ffffff' }), title: toRich(cs[1].paras, st), tip: '', showTip: false });
        return;
      }
      if (rows === 1 && cols === 1) {
        const c = cs[0];
        if (B?.type === 'heading' && !B.tip && c.fill) { B.tip = toRich(c.paras, { z: base.z * 0.88, f: 'serif', c: '#333333' }); B.showTip = true; B = null; return; }
        // 보기라고 적힌 상자는 보기 상자, 아니면 (가)(나) 조건 상자
        const named = /^\s*[<〈＜[【]?\s*보\s*기\s*[>〉＞\]】]?\s*$/.test(first);
        if (B?.type === 'problem' && !c.fill && !(named ? B.showBox : B.showCond)) {
          if (named) { B.showBox = true; B.box = toRich(c.paras.slice(1), base); zone = 'box'; }
          else { B.showCond = true; B.cond = toRich(c.paras, base); zone = 'cond'; }
          return;
        }
        if (c.fill || meta) {
          if (meta && page.stage === 'concept' && c.paras[0]) { // 0단계의 개념 번호는 저절로 붙으므로 뗀다
            const nth = /^\d\d  /.exec(plain(c.paras[0]));
            if (nth) c.paras[0] = chop(c.paras[0], nth[0].length);
          }
          const [t, ...rest] = c.paras, titled = t && t.items.some((i) => i.st?.b) && rest.length;
          open({ type: 'concept', title: titled ? toRich([t], { z: base.z * 1.1, b: true, f: 'gothic', c: t.items.find((i) => i.st)?.st.c }) : '', text: toRich(titled ? rest : c.paras, base) });
          B = null;
          return;
        }
        for (const p of c.paras) await para(p);
        return;
      }
      const o = await object(e, 'table', page.objects.length * 8);
      page.objects.push(o);
      if (!floating(e)) lost.moved = (lost.moved || 0) + 1;
    }

    async function para(p) {
      const flow = [];
      for (const i of p.items) {
        const e = i.tbl || i.pic || i.shape;
        if (!e) { flow.push(i); continue; }
        if (i.tbl && !floating(e)) await table(e);
        else if (i.pic && !floating(e) && B?.type === 'problem' && !B.img) {
          B.img = await image(e);
          B.imgWidth = Math.min(100, Math.max(10, Math.round(num(kid(e, 'sz'), 'width') / colW * 100)));
        } else {
          const o = await object(e, i.tbl ? 'table' : i.pic ? 'image' : e.localName, page.objects.length * 8);
          if (o) { page.objects.push(o); if (!floating(e)) lost.moved = (lost.moved || 0) + 1; }
        }
      }
      const q = { ...p, items: flow }, t = plain(q);
      const done = () => { if (B && meta && !page.auto) B.space = p.next; };
      if (!t.trim() && !p.note && !(p.auto && p.items.length)) {
        if (B && (B.type === 'problem' || B.type === 'text') && !p.items.length && !meta) add(B, 'text', q);
        done();
        return;
      }
      let m;
      if (meta && (m = /^\s*\d{4}(?=\s|$)\s*(대표문제|중요|서술형)?\s*(?:\t\s*(하|중|상))?\s*$/.exec(t))) open({ type: 'problem', text: '', tag: m[1] || '', level: m[2] || '' });
      else if ((m = /^\s*\[\s*\d+\s*[~～∼〜-]\s*\d+\s*\]\s*/.exec(t)) || (meta && (m = /^\s*\[\d{4}\]\s*/.exec(t)))) {
        open({ type: 'group', text: toRich([chop(q, m[0].length)], { ...base, b: true }) });
      } else if (p.isText) { if (B?.type !== 'text') open({ type: 'text' }); add(B, 'text', q); }
      else if (!meta && (p.note || p.auto || (m = /^\s*(?:문제\s*)?\d{1,4}\s*[.)．]\s*(?!\d)/.exec(t)) || (m = /^\s*0\d{2,3}(?=\s|$)\s*/.exec(t)))) {
        open({ type: 'problem' });
        const body = m ? chop(q, m[0].length) : q;
        await rest(body);
      } else await rest(q);
      done();
    }
    async function rest(q) {
      if (B?.type === 'problem') {
        const t = plain(q), sol = /^\s*[[【<〈]\s*해\s*설\s*[\]】>〉]\s*/.exec(t);
        if (sol) { zone = 'sol'; B.showSol = true; q = chop(q, sol[0].length); }
        if (zone === 'sol') { add(B, 'sol', q); return; }
        if (/^\s*[①②③④⑤]/.test(t) || (B._?.choices && /[①②③④⑤]/.test(t)) || /①[^]*②[^]*③/.test(t)) {
          B._ ||= {}; B._.choices ||= [];
          const r = cutChoices(q, B._.choices);
          if (plain(r).trim()) add(B, 'text', r);
        } else add(B, zone === 'cond' ? 'after' : 'text', q);
        return;
      }
      if (B?.type === 'group' && meta) { B.text += '\n' + toRich([q], { ...base, b: true }); return; }
      if (B?.type !== 'text') open({ type: 'text' });
      add(B, 'text', q);
    }

    let colW = 24000;
    for (const [si, s] of secs.entries()) {
      const pp = all(s, 'pagePr')[0], mg = kid(pp, 'margin'), cp = all(s, 'colPr')[0];
      if (pp) {
        const w = at(pp, 'landscape') === 'NARROWLY' ? num(pp, 'height') : num(pp, 'width');
        const n = Math.max(1, num(cp, 'colCount'));
        colW = (w - num(mg, 'left') - num(mg, 'right') - (n - 1) * num(cp, 'sameGap')) / n || colW;
      }
      const m = meta?.pages[si];
      const head = all(s, 'header').map((x) => kid(x, 'subList')).filter(Boolean).flatMap((x) => readParas(x, H, {})).map(plain).join('');
      const chapter = head.replace(/\d\s*단계/, '').replace(/\t/g, '').trim();
      if (meta) newPage(m ? m[0] : 'blank', chapter, m);
      else if (!page) newPage('B', '', null);
      for (const p of readParas(s, H, lost)) {
        if (!meta && p.page && page.blocks.length) { newPage('B', '', null); }
        const n0 = page.blocks.length;
        await para(p);
        if (meta && !page.auto && p.col && page.blocks[n0]) page.blocks[n0].brk = true;
      }
    }
    // 모아 둔 문단을 글로
    for (const p of pages) for (const b of p.blocks) {
      if (b._?.text) b.text = toRich(b._.text, base);
      if (b._?.after) b.after = toRich(b._.after, base);
      if (b._?.sol) b.sol = toRich(b._.sol, meta ? { ...base, z: base.z * 6.5 / 9.5 } : base);
      if (b._?.choices) b.choices = Array.from({ length: 5 }, (_, i) => (b._.choices[i] ? toRich([b._.choices[i]], base) : ''));
      delete b._;
      // 단 끝의 간격은 저장할 때 0으로 비우므로 기본 간격으로 되돌린다
      if (b.space != null) b.space = b.space ? Math.round((toMm(b.space) - window.Render.baseGap(b, meta.spec)) * 10) / 10 : 0;
    }
    const title = all(hpf, 'title')[0]?.textContent.trim();
    const raw = { version: 2, title: title || '', images, pages: pages.filter((p) => meta || p.blocks.length || p.objects.length) };
    Object.assign(raw, meta ? { spec: meta.spec, startNo: meta.startNo, startPage: meta.startPage } : { spec: book0.spec });
    if (!raw.pages.length) raw.pages = [{ stage: 'B', blocks: [] }];
    return { raw, meta: !!meta, lost };
  }

  window.HwpxIn = { read };
})();
