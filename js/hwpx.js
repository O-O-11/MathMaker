/* 문제집 → 한글 문서(.hwpx). 쪽마다 구역을 하나씩 두고 2단 본문, 머리말, 꼬리말을 만든다.
   본 제품은 한글과컴퓨터의 한글 문서 파일(.hwp) 공개 문서를 참고하여 개발하였습니다. */
(function () {
  'use strict';
  const Rich = window.Rich;
  const { ACCENT } = window.Model;
  const PX = 7200 / 96; // 화면 1px = 75 HWPUNIT, 1pt = 100
  const mm = (v) => Math.round(v * 7200 / 25.4);
  const NS = 'xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf/" xmlns:hwpunitchar="http://www.hancom.co.kr/hwpml/2016/HwpUnitChar"';
  const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>';
  const esc = (s) => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u200B\uE000\uE001\uFFFE\uFFFF]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // 지면의 글꼴 이름 → 한글에 늘 있는 글꼴
  const FACES = { serif: '함초롬바탕', gothic: '맑은 고딕', batang: '바탕', dotum: '돋움', gungsuh: '궁서' };
  const FKEYS = Object.keys(FACES);
  const LANGS = ['HANGUL', 'LATIN', 'HANJA', 'JAPANESE', 'OTHER', 'SYMBOL', 'USER'];
  const each = (v) => LANGS.map((l) => `${l.toLowerCase()}="${v}"`).join(' ');

  const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const mix = (c, p) => '#' + rgb(c).map((v) => Math.round(v * p + 255 * (1 - p)).toString(16).padStart(2, '0')).join('').toUpperCase();
  const hex = (c) => {
    const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c);
    return m ? '#' + m.slice(1, 4).map((n) => (+n).toString(16).padStart(2, '0')).join('') : c;
  };
  // 선 굵기는 정해진 값만 쓸 수 있다
  const WIDTHS = [0.1, 0.12, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 1, 1.5, 2, 3, 4, 5];
  const pen = (w) => WIDTHS.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a)).toFixed(w >= 0.85 ? 1 : 2).replace(/(\.\d)0$/, '$1') + ' mm';

  /* ---------- 압축하지 않는 zip ---------- */
  const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  function zip(files) {
    const out = [], dir = [];
    let at = 0, dirSize = 0;
    for (const [name, body] of files) {
      const nm = new TextEncoder().encode(name);
      const data = typeof body === 'string' ? new TextEncoder().encode(body) : body;
      let crc = 0xFFFFFFFF;
      for (const b of data) crc = CRC[(crc ^ b) & 255] ^ (crc >>> 8);
      crc = (crc ^ 0xFFFFFFFF) >>> 0;
      const head = (central) => {
        const v = new DataView(new ArrayBuffer(central ? 46 : 30));
        let i = 0;
        const u16 = (n) => { v.setUint16(i, n, true); i += 2; }, u32 = (n) => { v.setUint32(i, n, true); i += 4; };
        u32(central ? 0x02014B50 : 0x04034B50);
        if (central) u16(20);
        u16(20); u16(0x0800); u16(0); u16(0); u16(0x21); // UTF-8 이름, 압축 없음, 1980-01-01
        u32(crc); u32(data.length); u32(data.length); u16(nm.length); u16(0);
        if (central) { u16(0); u16(0); u16(0); u32(0); u32(at); }
        return new Uint8Array(v.buffer);
      };
      const c = head(true), l = head(false);
      dir.push(c, nm); dirSize += c.length + nm.length;
      out.push(l, nm, data); at += l.length + nm.length + data.length;
    }
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054B50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, dirSize, true); e.setUint32(16, at, true);
    return new Blob([...out, ...dir, new Uint8Array(e.buffer)], { type: 'application/hwp+zip' });
  }

  /* 같은 모양은 한 번만 등록하고 번호로 가리킨다 */
  class Pool {
    constructor(make, first) { this.make = make; this.ids = new Map(); this.xml = []; this.first = first || 0; }
    id(o) {
      const k = JSON.stringify(o);
      if (!this.ids.has(k)) { this.ids.set(k, this.xml.length + this.first); this.xml.push(this.make(o, this.xml.length + this.first)); }
      return this.ids.get(k);
    }
  }

  function borderXml(o, id) {
    const side = (n) => { const b = o[n]; return `<hh:${n}Border type="${b ? 'SOLID' : 'NONE'}" width="${b ? pen(b[0]) : '0.1 mm'}" color="${b ? b[1] : '#000000'}"/>`; };
    return `<hh:borderFill id="${id}" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0"><hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>${['left', 'right', 'top', 'bottom'].map(side).join('')}<hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/>${o.fill ? `<hc:fillBrush><hc:winBrush faceColor="${o.fill}" hatchColor="#999999" alpha="0"/></hc:fillBrush>` : ''}</hh:borderFill>`;
  }
  const box = (w, c, fill) => ({ left: [w, c], right: [w, c], top: [w, c], bottom: [w, c], fill });

  // hp:default 쪽은 예전 단위라 값이 두 배다
  const both = (f) => `<hp:switch><hp:case hp:required-namespace="http://www.hancom.co.kr/hwpml/2016/HwpUnitChar">${f(1)}</hp:case><hp:default>${f(2)}</hp:default></hp:switch>`;

  class Doc {
    constructor(book) {
      this.book = book;
      this.borders = new Pool(borderXml, 1);
      this.borders.id({});
      this.tabs = new Pool((t, id) => (t.length
        ? `<hh:tabPr id="${id}" autoTabLeft="0" autoTabRight="0">${t.map(([pos, type]) => both((k) => `<hh:tabItem pos="${pos * k}" type="${type}" leader="NONE" unit="HWPUNIT"/>`)).join('')}</hh:tabPr>`
        : `<hh:tabPr id="${id}" autoTabLeft="0" autoTabRight="0"/>`));
      this.tabs.id([]);
      this.chars = new Pool((s, id) => `<hh:charPr id="${id}" height="${Math.round(s.z * 100)}" textColor="${s.c}" shadeColor="${s.h || 'none'}" useFontSpace="1" useKerning="0" symMark="NONE" borderFillIDRef="${this.borders.id(s.box || {})}"><hh:fontRef ${each(FKEYS.indexOf(s.f))}/><hh:ratio ${each(100)}/><hh:spacing ${each(0)}/><hh:relSz ${each(100)}/><hh:offset ${each(0)}/>${s.i ? '<hh:italic/>' : ''}${s.b ? '<hh:bold/>' : ''}<hh:underline type="${s.u ? 'BOTTOM' : 'NONE'}" shape="SOLID" color="${s.c}"/><hh:strikeout shape="${s.s ? 'SOLID' : 'NONE'}" color="${s.c}"/><hh:outline type="NONE"/><hh:shadow type="NONE" color="#C0C0C0" offsetX="10" offsetY="10"/></hh:charPr>`);
      this.paras = new Pool((p, id) => `<hh:paraPr id="${id}" tabPrIDRef="${this.tabs.id(p.tabs || [])}" condense="0" fontLineHeight="0" snapToGrid="0" suppressLineNumbers="0" checked="0"><hh:align horizontal="${p.align || 'LEFT'}" vertical="BASELINE"/><hh:heading type="NONE" idRef="0" level="0"/><hh:breakSetting breakLatinWord="KEEP_WORD" breakNonLatinWord="BREAK_WORD" widowOrphan="0" keepWithNext="0" keepLines="0" pageBreakBefore="0" lineWrap="BREAK"/><hh:autoSpacing eAsianEng="0" eAsianNum="0"/>${both((k) => `<hh:margin><hc:intent value="${(p.intent || 0) * k}" unit="HWPUNIT"/><hc:left value="${(p.left || 0) * k}" unit="HWPUNIT"/><hc:right value="0" unit="HWPUNIT"/><hc:prev value="${(p.prev || 0) * k}" unit="HWPUNIT"/><hc:next value="${(p.next || 0) * k}" unit="HWPUNIT"/></hh:margin><hh:lineSpacing type="PERCENT" value="${p.ls}" unit="HWPUNIT"/>`)}<hh:border borderFillIDRef="${this.borders.id(p.border || {})}" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="${p.pad || 0}" connect="0" ignoreMargin="0"/></hh:paraPr>`);
      this.base = { f: 'serif', z: book.spec.fontSize, c: '#1a1a1a' };
      this.ls = Math.round(book.spec.lineHeight * 100);
      this.chars.id(this.base);
      this.paras.id({ ls: this.ls });
      this.bin = new Map(); // 그림 id → { name, type, data }
      this.nextId = 1000; this.z = 0;
    }

    /* 글 조각. 문단은 { runs: [xml], fmt: {…} } */
    run(st, inner) { return `<hp:run charPrIDRef="${this.chars.id(st)}">${inner}</hp:run>`; }
    text(st, s) { return s ? this.run(st, `<hp:t>${esc(s)}</hp:t>`) : ''; }
    tab(st) { return this.run(st, '<hp:t><hp:tab width="0" leader="0" type="1"/></hp:t>'); }
    para(runs, fmt, col, style) {
      return `<hp:p id="0" paraPrIDRef="${this.paras.id({ ls: this.ls, ...fmt })}" styleIDRef="${style || 0}" pageBreak="0" columnBreak="${col ? 1 : 0}" merged="0">${runs || this.run(this.base, '')}</hp:p>`;
    }
    paras2xml(list) { return list.map((p) => this.para(p.runs, p.fmt, p.col, p.style)).join(''); }

    pos(at) {
      return at
        ? `<hp:pos treatAsChar="0" affectLSpacing="0" flowWithText="0" allowOverlap="1" holdAnchorAndSO="0" vertRelTo="PAPER" horzRelTo="PAPER" vertAlign="TOP" horzAlign="LEFT" vertOffset="${mm(at.y) >>> 0}" horzOffset="${mm(at.x) >>> 0}"/>`
        : '<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>';
    }
    attrs(kind, at) { return `id="${this.nextId++}" zOrder="${this.z++}" numberingType="${kind}" textWrap="${at ? 'IN_FRONT_OF_TEXT' : 'TOP_AND_BOTTOM'}" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None"`; }
    size(w, ht) { return `<hp:sz width="${w}" widthRelTo="ABSOLUTE" height="${ht}" heightRelTo="ABSOLUTE" protect="0"/>`; }

    equation(el, st) {
      let script = el.dataset.hwp;
      if (script == null) { try { script = window.HwpEq.fromTex(el.dataset.tex); } catch (e) { /* 아래에서 글자로 */ } }
      if (script == null) return this.text(st, `$${el.dataset.tex}$`);
      const z = parseFloat(el.style.fontSize) || st.z;
      const r = el.querySelector('.katex-html')?.getBoundingClientRect(); // 한글이 열면서 다시 재므로 어림값이면 된다
      const w = Math.max(100, Math.round((r?.width || 20) * PX)), ht = Math.max(Math.round(z * 100), Math.round((r?.height || 0) * PX));
      return this.run(st, `<hp:equation ${this.attrs('EQUATION')} version="Equation Version 60" baseLine="${ht > z * 150 ? 66 : 85}" textColor="${el.style.color ? hex(el.style.color) : st.c}" baseUnit="${Math.round(z * 100)}" lineMode="CHAR" font="HancomEQN">${this.size(w, ht)}${this.pos()}<hp:outMargin left="56" right="56" top="0" bottom="0"/><hp:shapeComment>수식입니다.</hp:shapeComment><hp:script>${esc(script)}</hp:script></hp:equation>`);
    }

    /* 서식 있는 글 → 문단 목록 */
    rich(src, base, fmt) {
      const st0 = { ...this.base, ...base };
      const root = document.createElement('div');
      root.style.fontSize = st0.z + 'pt';
      if (Rich.isEmpty(src)) return [];
      Rich.fill(root, src);
      this.host.replaceChildren(root); // 수식 크기를 재려면 화면에 붙어 있어야 한다
      const out = [];
      for (const p of root.children) {
        const al = { center: 'CENTER', right: 'RIGHT', justify: 'JUSTIFY', left: 'LEFT' }[p.style.textAlign];
        const f = al ? { ...fmt, align: al } : { ...fmt };
        let runs = '';
        const cut = (g) => {
          if (!runs) return;
          // 탭 자리는 화면과 같이 본문 글자 두 개 너비마다
          const tabs = runs.includes('<hp:tab ') ? { tabs: Array.from({ length: 20 }, (_, i) => [Math.round((i + 1) * this.base.z * 200), 'LEFT']) } : null;
          out.push({ runs, fmt: { ...(g || f), ...tabs } });
          runs = '';
        };
        const n0 = out.length;
        const walk = (node, st) => {
          for (const c of node.childNodes) {
            if (c.nodeType === 3) c.data.replace(/\u200B/g, '').split('\t').forEach((t, i) => { runs += (i ? this.tab(st) : '') + this.text(st, t); });
            else if (c.classList.contains('math')) {
              const q = this.equation(c, st);
              if (c.classList.contains('math-display')) { cut(); runs = q; cut({ ...f, align: 'CENTER' }); } else runs += q;
            } else if (c.tagName === 'SPAN') {
              const s = c.style, d = s.textDecorationLine;
              const n = { ...st };
              if (s.fontWeight) n.b = +s.fontWeight >= 600 ? 1 : 0;
              if (s.fontStyle === 'italic') n.i = 1;
              if (d.includes('underline')) n.u = 1;
              if (d.includes('line-through')) n.s = 1;
              if (s.color) n.c = hex(s.color);
              if (s.backgroundColor) n.h = hex(s.backgroundColor);
              if (s.fontSize) n.z = parseFloat(s.fontSize);
              if (s.fontFamily) n.f = Rich.fontKey(s.fontFamily) || n.f;
              walk(c, n);
            }
          }
        };
        walk(p, st0);
        cut();
        if (out.length === n0) out.push({ runs: this.run(st0, ''), fmt: f });
      }
      return out;
    }

    // 비어 있어도 쓸 자리를 한 줄 남긴다
    lines(src) { const out = this.rich(src); return out.length ? out : [{ runs: '' }]; }

    // 상자 안의 글. ㄱ. (가) 로 시작하는 문단은 내어쓰기
    boxLines(src) {
      return this.lines(src).map((p) => {
        const t = p.runs.replace(/<[^>]+>/g, ''), m = window.Render.HANG.find(([, re]) => re.test(t));
        const w = m && Math.round(m[2] * this.base.z * 100);
        return m ? { ...p, fmt: { ...p.fmt, left: w, intent: -w } } : p;
      });
    }

    /* 표. rows: [[{ paras, w, fill }]] */
    table(rows, o) {
      const ws = rows[0].map((c) => c.w), W = ws.reduce((a, b) => a + b, 0);
      const pad = o.pad || [0, 0];
      const margin = `left="${mm(pad[1])}" right="${mm(pad[1])}" top="${mm(pad[0])}" bottom="${mm(pad[0])}"`;
      const body = rows.map((r, ri) => `<hp:tr>${r.map((c, ci) => `<hp:tc name="" header="0" hasMargin="1" protect="0" editable="0" dirty="0" borderFillIDRef="${this.borders.id(c.border || o.border)}">${this.sub(c.paras, 'CENTER')}<hp:cellAddr colAddr="${ci}" rowAddr="${ri}"/><hp:cellSpan colSpan="1" rowSpan="1"/><hp:cellSz width="${c.w}" height="${o.h}"/><hp:cellMargin ${margin}/></hp:tc>`).join('')}</hp:tr>`).join('');
      return this.run(this.base, `<hp:tbl ${this.attrs('TABLE', o.at)} pageBreak="CELL" repeatHeader="0" rowCnt="${rows.length}" colCnt="${ws.length}" cellSpacing="0" borderFillIDRef="${this.borders.id(o.border)}" noAdjust="0">${this.size(W, o.h * rows.length)}${this.pos(o.at)}<hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin ${margin}/>${body}</hp:tbl>`);
    }
    sub(paras, va, w, ht) {
      return `<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="${va}" linkListIDRef="0" linkListNextIDRef="0" textWidth="${w || 0}" textHeight="${ht || 0}" hasTextRef="0" hasNumRef="0">${this.paras2xml(paras.length ? paras : [{ runs: '' }])}</hp:subList>`;
    }

    shape(w, ht) {
      return `<hp:offset x="0" y="0"/><hp:orgSz width="${w}" height="${ht}"/><hp:curSz width="${w}" height="${ht}"/><hp:flip horizontal="0" vertical="0"/><hp:rotationInfo angle="0" centerX="${w >> 1}" centerY="${ht >> 1}" rotateimage="1"/><hp:renderingInfo>${['trans', 'sca', 'rot'].map((n) => `<hc:${n}Matrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/>`).join('')}</hp:renderingInfo>`;
    }
    picture(img, w, ht, at) {
      const name = this.image(img);
      if (!name) return '';
      return this.run(this.base, `<hp:pic ${this.attrs('PICTURE', at)} href="" groupLevel="0" instid="${this.nextId++}" reverse="0">${this.shape(w, ht)}<hc:img binaryItemIDRef="${name}" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/><hp:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="${w}" y="0"/><hc:pt2 x="${w}" y="${ht}"/><hc:pt3 x="0" y="${ht}"/></hp:imgRect><hp:imgClip left="0" right="0" top="0" bottom="0"/><hp:inMargin left="0" right="0" top="0" bottom="0"/><hp:imgDim dimwidth="0" dimheight="0"/><hp:effects/>${this.size(w, ht)}${this.pos(at)}<hp:outMargin left="0" right="0" top="0" bottom="0"/></hp:pic>`);
    }
    image(id) { return this.bin.get(id)?.name; }

    object(o, el) {
      const w = mm(o.w), ht = o.kind === 'text' || o.kind === 'table' ? Math.max(mm(o.h), Math.round((el?.offsetHeight || 0) * PX)) : mm(o.h);
      if (o.kind === 'image') return this.picture(o.img, w, ht, o);
      const on = o.stroke && o.line;
      if (o.kind === 'table') {
        const b = on ? box(o.line, o.stroke, o.fill) : { fill: o.fill };
        const cw = Math.floor(w / o.cells[0].length);
        return this.table(o.cells.map((r) => r.map((c) => ({ w: cw, paras: this.rich(c, null, { align: 'CENTER' }) }))), { border: b, pad: [0.8, 1.2], h: Math.round(ht / o.cells.length), at: o });
      }
      const line = `<hp:lineShape color="${o.stroke || '#000000'}" width="${on ? mm(o.line) : 0}" style="${on ? 'SOLID' : 'NONE'}" endCap="FLAT" headStyle="NORMAL" tailStyle="NORMAL" headfill="1" tailfill="1" headSz="MEDIUM_MEDIUM" tailSz="MEDIUM_MEDIUM" outlineStyle="NORMAL" alpha="0"/>`;
      const fill = o.fill ? `<hc:fillBrush><hc:winBrush faceColor="${o.fill}" hatchColor="#000000" alpha="0"/></hc:fillBrush>` : '';
      const shadow = '<hp:shadow type="NONE" color="#B2B2B2" offsetX="0" offsetY="0" alpha="0"/>';
      const tail = this.size(w, ht) + this.pos(o) + '<hp:outMargin left="0" right="0" top="0" bottom="0"/>';
      const open = (tag, more) => `<hp:${tag} ${this.attrs('PICTURE', o)} href="" groupLevel="0" instid="${this.nextId++}" ${more}>${this.shape(w, ht)}${line}`;
      const pt = (n, x, y) => `<hc:${n} x="${x}" y="${y}"/>`;
      if (o.kind === 'line') return this.run(this.base, open('line', 'isReverseHV="0"') + shadow + pt('startPt', 0, o.flip ? ht : 0) + pt('endPt', w, o.flip ? 0 : ht) + tail + '</hp:line>');
      if (o.kind === 'ellipse') {
        const x = w >> 1, y = ht >> 1;
        return this.run(this.base, open('ellipse', 'intervalDirty="0" hasArcPr="0" arcType="NORMAL"') + fill + shadow + pt('center', x, y) + pt('ax1', w, y) + pt('ax2', x, 0) + ['start1', 'end1', 'start2', 'end2'].map((n) => pt(n, 0, 0)).join('') + tail + '</hp:ellipse>');
      }
      const paras = o.kind === 'text' ? this.rich(o.text) : null;
      const m = [mm(1.5), mm(2)];
      const inner = paras ? `<hp:drawText lastWidth="${w}" name="" editable="0">${this.sub(paras, 'TOP')}<hp:textMargin left="${m[1]}" right="${m[1]}" top="${m[0]}" bottom="${m[0]}"/></hp:drawText>` : '';
      return this.run(this.base, open('rect', 'ratio="0"') + fill + shadow + inner + pt('pt0', 0, 0) + pt('pt1', w, 0) + pt('pt2', w, ht) + pt('pt3', 0, ht) + tail + '</hp:rect>');
    }

    /* 블록 하나 → 문단 목록 */
    block(b, el, W, accent) {
      const z = this.base.z, ui = (o) => ({ ...this.base, f: 'gothic', ...o });
      if (b.type === 'heading') {
        const zl = z * 0.95, label = Rich.plain(b.label);
        const lw = Math.min(W >> 1, Math.round([...label].reduce((s, c) => s + (c > '\u2E80' ? 1 : c === ' ' ? 0.35 : 0.6), 0) * zl * 100) + mm(5.4));
        const cell = { ls: 100 }, edge = box(0.3, accent);
        const row = [{ w: W - lw, paras: this.rich(b.title, ui({ z: z * 1.05, b: 1 }), cell) }];
        if (label.trim()) row.unshift({ w: lw, border: { ...edge, fill: accent }, paras: this.rich(b.label, ui({ z: zl, b: 1, c: '#ffffff' }), { ...cell, align: 'CENTER' }) });
        else row[0].w = W;
        const out = [{ runs: this.table([row], { border: edge, pad: [1, 2.2], h: Math.round(z * 1.05 * 135) + mm(2) }), fmt: { ls: 100 } }];
        if (b.showTip && !Rich.isEmpty(b.tip)) {
          const fill = accent === ACCENT ? '#C3EBD0' : mix(accent, 0.18);
          out.push({ runs: this.table([[{ w: W, paras: this.rich(b.tip, { z: z * 0.88, c: '#333333' }, { ls: 155 }) }]], { border: { fill }, pad: [1.4, 2.5], h: Math.round(z * 0.88 * 100) + mm(2.8) }), fmt: { ls: 100, prev: mm(1.2) } });
        }
        return out;
      }
      if (b.type === 'group') {
        const out = this.rich(b.text, { b: 1 });
        const range = this.labels.get(b.id);
        if (range) {
          const t = this.text({ ...this.base, b: 1, c: accent }, range + ' ');
          if (out.length) out[0].runs = t + out[0].runs; else out.push({ runs: t });
        }
        return out;
      }
      if (b.type === 'concept') {
        const st = ui({ z: z * 1.1, b: 1, c: accent }), title = this.rich(b.title, st, { next: mm(1) });
        const nth = this.labels.get(b.id); // 0단계의 개념 번호
        if (nth && title.length) title[0].runs = this.text(st, nth + '  ') + title[0].runs;
        const paras = [...title, ...this.lines(b.text)];
        if (nth) return [{ runs: this.table([[{ w: W, paras }]], { border: box(0.25, mix(accent, 0.45), mix(accent, 0.05)), pad: [3, 3.5], h: mm(6) + Math.round(z * this.ls) }), fmt: { ls: 100 } }];
        return [{ runs: this.table([[{ w: W, paras }]], { border: { left: [1, accent], fill: mix(accent, 0.07) }, pad: [3, 3.5], h: mm(6) + Math.round(z * this.ls) }), fmt: { ls: 100 } }];
      }
      if (b.type === 'text') return this.rich(b.text).map((p) => ({ ...p, style: 1 })); // 다시 불러올 때 앞 문제와 구분하는 표시

      const no = this.labels.get(b.id);
      let head = this.text(ui({ z: z * 1.2, b: 1, c: accent }), no);
      if (b.tag) head += this.text(ui({ z: z * 0.75 }), '  ') + this.text(ui({ z: z * 0.75, b: 1, c: '#ffffff', h: accent }), ` ${b.tag} `);
      if (b.level) head += this.tab(this.base) + this.text(ui({ z: z * 0.75, c: '#666666', box: box(0.2, '#AAAAAA') }), ` ${b.level} `);
      const out = [{ runs: head, fmt: { ls: 130, next: mm(0.8), tabs: b.level ? [[W, 'RIGHT']] : [] } }, ...this.lines(b.text)];
      const im = b.img && this.book.images[b.img];
      if (im) {
        const w = Math.round(W * b.imgWidth / 100);
        out.push({ runs: this.picture(b.img, w, Math.round(w * im.h / im.w)), fmt: { align: 'CENTER', ls: 100, prev: mm(2) } });
      }
      const frame = (paras) => out.push({ runs: this.table([[{ w: W, paras }]], { border: box(0.2, '#1a1a1a'), pad: [1.4, 3], h: mm(3) + Math.round(z * this.ls) }), fmt: { ls: 100, prev: mm(2) } });
      if (b.showCond) {
        frame(this.boxLines(b.cond));
        out.push(...this.rich(b.after).map((p, i) => (i ? p : { ...p, fmt: { ...p.fmt, prev: mm(2) } })));
      }
      if (b.showBox) {
        frame([{ runs: this.text(this.base, '<보 기>'), fmt: { align: 'CENTER' } }, ...this.boxLines(b.box)]);
      }
      if (b.choices) {
        const stops = (el?.querySelector('.pb-choices')?.dataset.tabs || '').split(' ').filter(Boolean).map(Number);
        const n = stops.length + 1;
        const hang = Math.round(z * 100) + mm(1.2);
        for (let i = 0; i < 5; i += n) {
          let runs = '';
          for (let k = i; k < Math.min(5, i + n); k++) {
            if (k > i) runs += this.tab(this.base);
            runs += this.text(this.base, '①②③④⑤'[k] + ' ') + this.rich(b.choices[k]).map((p) => p.runs).join('');
          }
          const tabs = stops.map((x) => [Math.round(W * x), 'LEFT']);
          out.push({ runs, fmt: { tabs, prev: mm(i ? 1 : 2), ...(n === 1 ? { left: hang, intent: -hang } : {}) } });
        }
      }
      if (b.showSol) {
        const st = { z: z * 6.5 / 9.5 }, list = this.rich(b.sol, st);
        if (!list.length) list.push({ runs: '' });
        list[0] = { runs: this.text(ui({ ...st, b: 1, c: accent }), '[해설] ') + list[0].runs, fmt: { ...list[0].fmt, prev: mm(3) } };
        out.push(...list);
      }
      return out;
    }

    section(page, i, r) {
      const S = this.book.spec, odd = (this.book.startPage + i) % 2 === 1;
      const accent = S.accents[page.stage];
      const left = odd ? S.inner : S.outer, right = odd ? S.outer : S.inner;
      const full = mm(S.width - left - right), gap = mm(S.colGap), W = Math.floor((full - gap) / 2) - 30; // 한글의 단 너비보다 조금이라도 넓은 표는 다음 줄로 밀린다
      // 화면 밖에 붙여 글상자처럼 내용에 따라 자라는 개체의 높이를 잰다
      const live = r.el.cloneNode(true);
      this.host.replaceChildren(live);
      const boxes = new Map([...live.querySelectorAll('.obj')].map((e) => [e.dataset.id, { offsetHeight: e.offsetHeight }]));

      /* 한글에서는 수식이 든 줄과 표가 조금 더 높다. 그만큼 단의 아래 여유가 모자라면 블록 간격을 줄여 넘치지 않게 한다 */
      const shrink = [...live.querySelectorAll('.pg-col')].map((c) => {
        const kids = [...c.children];
        if (kids.length < 2) return 1;
        const gaps = kids.slice(0, -1).reduce((t, e) => t + (parseFloat(e.style.marginBottom) || 0), 0);
        const more = kids.reduce((t, e) => {
          const lines = e.querySelector('.math') ? Math.ceil(e.offsetHeight / (S.fontSize * S.lineHeight / 0.75)) : 0;
          return t + lines * S.fontSize * 0.3 / 0.75 + e.querySelectorAll('.pb-box, .pb-cond').length * 24 + 2;
        }, 0);
        const room = c.getBoundingClientRect().bottom - kids[kids.length - 1].getBoundingClientRect().bottom;
        return gaps ? Math.max(0, Math.min(1, 1 - (more - room) / gaps)) : 1;
      });

      // 문제 번호와 지시문의 번호 범위. 지면에 넘쳐 그려지지 않은 블록에도 붙인다
      const four = (n) => String(n).padStart(4, '0');
      let no = r.nextNo - page.blocks.filter((b) => b.type === 'problem').length;
      this.labels = new Map();
      let nth = 0;
      page.blocks.forEach((b, k) => {
        if (b.type === 'concept' && page.stage === 'concept') this.labels.set(b.id, String(++nth).padStart(2, '0'));
        else if (b.type === 'problem') this.labels.set(b.id, four(no++));
        else if (b.type === 'group') {
          let n = 0;
          while (page.blocks[k + 1 + n]?.type === 'problem') n++;
          if (n) this.labels.set(b.id, n === 1 ? `[${four(no)}]` : `[${four(no)} ~ ${four(no + n - 1)}]`);
        }
      });

      const body = [];
      const add = (id, first, k = 1) => {
        const b = page.blocks.find((x) => x.id === id);
        const el = r.el.querySelector(`.blk[data-id="${id}"]`);
        const list = this.block(b, el, W, accent);
        if (!list.length) list.push({ runs: '' });
        const last = list[list.length - 1];
        last.fmt = { ...last.fmt, next: Math.max(0, el ? Math.round((parseFloat(el.style.marginBottom) || 0) * PX * k) : mm(window.Render.baseGap(b, S) + b.space)) };
        if (first) list[0].col = true;
        body.push(...list);
      };
      [...r.el.querySelectorAll('.pg-col')].forEach((c, ci) => {
        [...c.children].forEach((e, k) => add(e.dataset.id, ci && !k, shrink[ci]));
        // 단 끝의 간격은 필요 없다. 남겨 두면 다음 단으로 밀릴 수 있다
        if (c.children.length) body[body.length - 1].fmt.next = 0;
      });
      r.overflow.forEach((id) => add(id)); // 지면에 넘친 블록도 빠뜨리지 않고 뒤에 잇는다
      if (!body.length) body.push({ runs: '' });

      const stage = r.el.querySelector('.pg-stage'), num = stage?.querySelector('b')?.textContent;
      const ui = (o) => ({ ...this.base, f: 'gothic', ...o });
      const zero = page.stage === 'concept'; // 0단계는 머리말에 색을 채운다
      const badge = num ? this.text(ui({ z: 17, b: 1, c: zero ? '#ffffff' : accent }), num) + this.text(ui({ z: 5 }), ' ') + this.text(ui({ z: 10, b: 1, c: zero ? '#ffffff' : accent }), '단계') : '';
      const chap = this.text(ui(zero ? { z: 13, b: 1, c: '#ffffff' } : { z: 9, c: '#555555' }), page.chapter);
      const sides = (outer, inner) => (odd ? inner + this.tab(ui({ z: 9 })) + outer : outer + this.tab(ui({ z: 9 })) + inner);
      const line = { ls: 100, tabs: [[full, 'RIGHT']] };
      const pad = Math.round((mm(10) - (badge ? 1700 : 900)) / 2); // 9mm에서 시작하는 10mm 띠의 가운데에 글, 아래에 선
      const blank = page.stage === 'blank';
      const headP = [{ runs: blank ? sides(chap, '') : sides(badge, chap), fmt: { ...line, border: zero ? { fill: accent } : { bottom: [0.5, accent] }, pad } }];
      const pageNo = this.run(ui({ z: 10, b: 1, c: '#222222' }), '<hp:ctrl><hp:autoNum num="1" numType="PAGE"><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar="" supscript="0"/></hp:autoNum></hp:ctrl>');
      const name = this.text(ui({ z: 7.5, c: '#777777' }), page.chapter), sp = this.text(ui({ z: 7.5 }), '   ');
      const footP = [{ runs: odd ? name + sp + pageNo : pageNo + sp + name, fmt: { ls: 100, align: odd ? 'RIGHT' : 'LEFT' } }];
      const hf = (tag, paras, va, h) => `<hp:ctrl><hp:${tag} id="${tag === 'header' ? 1 : 2}" applyPageType="BOTH">${this.sub(paras, va, full, h)}</hp:${tag}></hp:ctrl>`;

      const wide = S.width > S.height, HM = mm(9) + pad, FM = mm(7);
      const note = (tag, len, place) => `<hp:${tag}><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="${len}" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="283" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="${place}" beneathText="0"/></hp:${tag}>`;
      const sec = `<hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="${gap}" tabStop="8000" tabStopVal="4000" tabStopUnit="HWPUNIT" outlineShapeIDRef="1" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0"><hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/><hp:startNum pageStartsOn="BOTH" page="${i ? 0 : this.book.startPage}" pic="0" tbl="0" equation="0"/><hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/><hp:lineNumberShape restartType="0" countBy="0" distance="0" startNumber="0"/><hp:pagePr landscape="${wide ? 'NARROWLY' : 'WIDELY'}" width="${mm(wide ? S.height : S.width)}" height="${mm(wide ? S.width : S.height)}" gutterType="LEFT_ONLY"><hp:margin header="${mm(S.top) - HM}" footer="${mm(S.bottom) - FM}" gutter="0" left="${mm(left)}" right="${mm(right)}" top="${HM}" bottom="${FM}"/></hp:pagePr>${note('footNotePr', -1, 'EACH_COLUMN')}${note('endNotePr', 14692344, 'END_OF_DOCUMENT')}${['BOTH', 'EVEN', 'ODD'].map((t) => `<hp:pageBorderFill type="${t}" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill>`).join('')}</hp:secPr><hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="2" sameSz="1" sameGap="${gap}"><hp:colLine type="SOLID" width="0.2 mm" color="#C9CED4"/></hp:colPr></hp:ctrl>${hf('header', headP, 'TOP', mm(S.top) - HM)}${hf('footer', footP, 'BOTTOM', mm(S.bottom) - FM)}`;
      const objs = page.objects.map((o) => this.object(o, boxes.get(o.id))).join('');
      body[0].runs = this.run(this.base, sec) + objs + body[0].runs;
      return `${XML}<hs:sec ${NS}>${this.paras2xml(body)}</hs:sec>`;
    }

    head(n) {
      const list = (tag, item, pool) => `<hh:${tag} itemCnt="${pool.xml.length}">${pool.xml.join('')}</hh:${tag}>`;
      const fonts = LANGS.map((l) => `<hh:fontface lang="${l}" fontCnt="${FKEYS.length}">${FKEYS.map((k, i) => `<hh:font id="${i}" face="${FACES[k]}" type="TTF" isEmbedded="0"/>`).join('')}</hh:fontface>`).join('');
      const nums = Array.from({ length: 7 }, (_, i) => `<hh:paraHead start="1" level="${i + 1}" align="LEFT" useInstWidth="1" autoIndent="1" widthAdjust="0" textOffsetType="PERCENT" textOffset="50" numFormat="DIGIT" charPrIDRef="4294967295" checkable="0">^${i + 1}.</hh:paraHead>`).join('');
      return `${XML}<hh:head ${NS} version="1.5" secCnt="${n}"><hh:beginNum page="${this.book.startPage}" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/><hh:refList><hh:fontfaces itemCnt="7">${fonts}</hh:fontfaces>${list('borderFills', 'borderFill', this.borders)}${list('charProperties', 'charPr', this.chars)}${list('tabProperties', 'tabPr', this.tabs)}<hh:numberings itemCnt="1"><hh:numbering id="1" start="0">${nums}</hh:numbering></hh:numberings>${list('paraProperties', 'paraPr', this.paras)}<hh:styles itemCnt="2"><hh:style id="0" type="PARA" name="바탕글" engName="Normal" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/><hh:style id="1" type="PARA" name="본문 글" engName="MathMaker Text" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="1" langID="1042" lockForm="0"/></hh:styles></hh:refList><hh:compatibleDocument targetProgram="HWP201X"><hh:layoutCompatibility/></hh:compatibleDocument><hh:docOption><hh:linkinfo path="" pageInherit="0" footnoteInherit="0"/></hh:docOption></hh:head>`;
    }
  }

  // 한글이 읽는 형식은 그대로, 나머지(webp, svg 등)는 png로 바꾼다
  async function toBinary(im) {
    const m = /^data:image\/(png|jpe?g|gif|bmp)[;,]/i.exec(im.src);
    let src = im.src, ext = m ? m[1].toLowerCase().replace('jpeg', 'jpg') : 'png';
    if (!m) {
      const pic = new Image();
      pic.src = im.src;
      await pic.decode();
      const c = document.createElement('canvas');
      const k = /svg/.test(im.src.slice(0, 20)) ? Math.max(1, 1600 / im.w) : 1; // 선 그림은 인쇄해도 또렷하게 크게 그린다
      c.width = Math.round(im.w * k); c.height = Math.round(im.h * k);
      c.getContext('2d').drawImage(pic, 0, 0, c.width, c.height);
      src = c.toDataURL('image/png');
    }
    return { ext, data: new Uint8Array(await (await fetch(src)).arrayBuffer()) };
  }

  /* results: 쪽마다의 조판 결과(renderPage), host: 크기를 재는 화면 밖 자리, source: 다시 불러올 때 쓸 문제집 원본.
     한글에서 고쳐 저장하면 원본은 빠지고 문서 정보의 설명(meta)만 남는다. 읽는 쪽은 hwpxin.js */
  async function build(book, results, host, source) {
    const doc = new Doc(book);
    doc.host = host;
    const used = new Set(book.pages.flatMap((p) => [...p.blocks, ...p.objects].map((b) => b.img)));
    for (const [id, im] of Object.entries(book.images)) {
      if (used.has(id)) doc.bin.set(id, { name: 'image' + (doc.bin.size + 1), ...await toBinary(im) });
    }
    await document.fonts.ready;
    const secs = book.pages.map((p, i) => doc.section(p, i, results[i]));
    host.replaceChildren();
    const meta = 'MathMaker ' + JSON.stringify({ spec: book.spec, startNo: book.startNo, startPage: book.startPage, pages: book.pages.map((p) => [p.stage, p.auto ? 1 : 0, p.perCol]) });
    const bins = [...doc.bin.values()];
    const item = (id, href, type, more) => `<opf:item id="${id}" href="${href}" media-type="${type}"${more || ''}/>`;
    const mime = (e) => 'image/' + (e === 'jpg' ? 'jpeg' : e);
    const hpf = `${XML}<opf:package ${NS} version="" unique-identifier="" id=""><opf:metadata><opf:title>${esc(book.title)}</opf:title><opf:language>ko</opf:language><opf:meta name="description" content="text">${esc(meta)}</opf:meta></opf:metadata><opf:manifest>${item('header', 'Contents/header.xml', 'application/xml')}${bins.map((b) => item(b.name, `BinData/${b.name}.${b.ext}`, mime(b.ext), ' isEmbeded="1"')).join('')}${secs.map((_, i) => item('section' + i, `Contents/section${i}.xml`, 'application/xml')).join('')}${item('settings', 'settings.xml', 'application/xml')}</opf:manifest><opf:spine><opf:itemref idref="header" linear="yes"/>${secs.map((_, i) => `<opf:itemref idref="section${i}" linear="yes"/>`).join('')}</opf:spine></opf:package>`;
    return zip([
      ['mimetype', 'application/hwp+zip'],
      ['version.xml', `${XML}<hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="1" buildNumber="0" os="1" xmlVersion="1.5" application="MathMaker" appVersion="1"/>`],
      ['Contents/header.xml', doc.head(secs.length)],
      ...bins.map((b) => [`BinData/${b.name}.${b.ext}`, b.data]),
      ...secs.map((s, i) => [`Contents/section${i}.xml`, s]),
      ['settings.xml', `${XML}<ha:HWPApplicationSetting xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app"><ha:CaretPosition listIDRef="0" paraIDRef="0" pos="0"/></ha:HWPApplicationSetting>`],
      ['Contents/content.hpf', hpf],
      ['META-INF/container.xml', `${XML}<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/></ocf:rootfiles></ocf:container>`],
      ['META-INF/manifest.xml', `${XML}<odf:manifest xmlns:odf="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>`],
      ['MathMaker/book.json', JSON.stringify(source)],
    ]);
  }

  window.Hwpx = { build };
})();
