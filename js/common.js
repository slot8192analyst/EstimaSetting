/* 共通ヘルパー */
(function (w) {
  'use strict';

  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* **強調** のみ許可する簡易マークアップ（先にエスケープするので安全） */
  const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

  /* 検索用の正規化: 全角半角統一・小文字化・カタカナ→ひらがな・空白除去 */
  const norm = (s) =>
    String(s ?? '')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
      .replace(/[\s\u3000・\-－ー_]/g, '');

  const tokens = (q) =>
    String(q ?? '')
      .normalize('NFKC')
      .split(/[\s\u3000]+/)
      .map(norm)
      .filter(Boolean);

  /* 元の文字列中で検索語に一致する部分を <mark> で囲む（正規化が長さを変えない範囲で） */
  const highlight = (text, q) => {
    const src = String(text ?? '');
    const ts = String(q ?? '').normalize('NFKC').split(/[\s\u3000]+/).filter(Boolean);
    if (!ts.length) return esc(src);
    const toHira = (s) => s.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
    const hay = toHira(src.normalize('NFKC').toLowerCase());
    if (hay.length !== src.length) return esc(src);
    const flags = new Array(src.length).fill(false);
    ts.forEach((t) => {
      const n = toHira(t.toLowerCase());
      if (!n) return;
      let i = 0;
      while ((i = hay.indexOf(n, i)) !== -1) {
        for (let k = i; k < i + n.length; k++) flags[k] = true;
        i += n.length;
      }
    });
    let out = '', open = false;
    for (let i = 0; i < src.length; i++) {
      if (flags[i] && !open) { out += '<mark>'; open = true; }
      if (!flags[i] && open) { out += '</mark>'; open = false; }
      out += esc(src[i]);
    }
    return open ? out + '</mark>' : out;
  };

  /* JSON のみならず、文字列中に実際の改行が入った「ゆるいJSON」も読めるようにする
     （エディタで Enter 改行したまま保存しても壊れない。文字列内の実改行を \n に置換してからパース） */
  const lenientJSON = (text) => {
    const src = String(text).replace(/^\uFEFF/, '');
    let out = '', inStr = false, esc = false;
    for (const ch of src) {
      if (!inStr) {
        if (ch === '"') inStr = true;
        out += ch;
        continue;
      }
      if (esc) { out += ch; esc = false; continue; }
      if (ch === '\\') { out += ch; esc = true; continue; }
      if (ch === '"') { inStr = false; out += ch; continue; }
      if (ch === '\n') { out += '\\n'; continue; }
      if (ch === '\r') { continue; }
      out += ch;
    }
    return JSON.parse(out);
  };

  const getJSON = async (url) => {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(url + ' (' + r.status + ')');
    const text = await r.text();
    try { return JSON.parse(text); }
    catch (e) { return lenientJSON(text); }
  };

  const fmtDate = (s) => (s ? String(s).replace(/-/g, '.') : '');

  /* 機種サムネの候補パス。machines.json の image が未更新（旧 images/<id>.webp）でも
     新構成（data/machines/<id>/main.webp）でも表示できるよう、順に試す */
  const thumbSources = (m) => {
    const id = String(m && m.id || '');
    const list = [];
    if (m && m.image) list.push(String(m.image));
    if (id) list.push(`data/machines/${id}/main.webp`, `images/${id}.webp`, `data/machines/${id}/${id}.webp`);
    return list.filter((v, i) => v && list.indexOf(v) === i);
  };

  /* 画像の onerror から呼ぶ。残りの候補があれば差し替え、全部だめなら頭文字の
     プレースホルダーに置き換える（インライン属性はグローバル関数しか呼べないので window に公開） */
  const thumbFallback = (img) => {
    const rest = (img.getAttribute('data-srcs') || '').split('|').filter(Boolean);
    if (rest.length) {
      img.setAttribute('data-srcs', rest.slice(1).join('|'));
      img.src = rest[0];
      return;
    }
    const ph = document.createElement('span');
    ph.className = 'ph';
    ph.textContent = img.getAttribute('data-ph') || '?';
    img.replaceWith(ph);
  };
  w.__thumbFallback = thumbFallback;

  /* 画像 or プレースホルダー（頭文字の縁取り文字）*/
  const thumb = (m) => {
    const ph = esc((m.name || '?').replace(/^[A-Za-zＬ]\s+/, '').trim().charAt(0));
    const srcs = thumbSources(m);
    if (srcs.length) {
      return `<img src="${esc(srcs[0])}" alt="" loading="lazy" data-ph="${ph}" data-srcs="${esc(srcs.slice(1).join('|'))}" onerror="__thumbFallback(this)">`;
    }
    return `<span class="ph">${ph}</span>`;
  };

  w.U = { esc, rich, norm, tokens, highlight, getJSON, fmtDate, thumb };
})(window);
