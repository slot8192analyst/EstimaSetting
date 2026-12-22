/* 機種ページ v4: machine.html?id=xxx → data/machines/xxx/index.json を読み込んで描画
   スキーマ（migrate.py の出力）:
     points[]      ... 注目ポイント（title / phase / prio(旧stars) / lead / items / note / image｜images）
     todo.items[]  ... カウント・メモ項目（lv / text / point / ref / kind 任意 / stars 任意）
                       point = そのカウント・メモをいつ／なぜするかの短い説明（未設定なら非表示）
     memoTemplate  ... メモアプリに貼る用の雛形（コピー専用）
     countApp      ... カウント用Webアプリへのリンク（url が空なら「URL未設定」の枠のみ表示）
     judgeTool     ... 設定判別ツールへのリンク（ヘッダー直下に1行表示。url が空なら「URL未設定」の枠のみ表示）
     guideSite     ... 設定判別情報サイトへのリンク（単数。url が空なら「URL未設定」の枠のみ表示）
     screens[]     ... 設定判別 画面一覧の画像（src / caption。未登録なら登録案内を表示）
   - チェックボックス・localStorage は使わない（記録は外部のカウントアプリ／メモアプリで行う）
   - ★ = 注目度（prio。無ければ旧 stars を読む）
   - 設定差の数値表は扱わない */
(function () {
  'use strict';
  const { esc, getJSON } = U;

  const params = new URLSearchParams(location.search);
  const id = (params.get('id') || '').replace(/[^a-z0-9_-]/gi, '');
  const main = document.getElementById('main');

  /* 機種ディレクトリ基準で画像名だけの指定を解決 */
  const MACHINE_DIR = `data/machines/${id}/`;
  const asset = (p) => {
    const s = String(p ?? '');
    if (!s || s.includes('/') || /^[a-z][a-z0-9+.-]*:/i.test(s)) return s;
    return MACHINE_DIR + s;
  };

  /* **強調** と改行(\n)対応（先にエスケープするので安全）。
     配列を受け取ったら 1要素=1行 で連結する（JSONで縦書きすると改行になる） */
  const flat = (x) => (Array.isArray(x) ? x.join('\n') : String(x ?? ''));
  const rt = (s) => flat(s).replace(/\r?\n/g, '\n')
    .split('\n').map((line) => esc(line).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')).join('<br>');

  /* 汎用テンプレ: memoTemplate が未整備の機種で使う */
  const MEMO_TPL_FALLBACK = {
    title: '実戦メモ（汎用）',
    text: [
      '▼実戦メモ',
      'G数 当選情報 当選契機 結果',
      '例) 110 CZ ゾーン ○ / 220 CZ 🍒 ✖',
      '当選情報: CZ / AT',
      '契機: ゾーン / 🍒 / チャンス目 / リプレイ',
    ].join('\n'),
  };
  function memoTpl(m) {
    const t = m && m.memoTemplate;
    if (!t) return { ...MEMO_TPL_FALLBACK, fallback: true };
    const base = typeof t === 'string' ? { ...MEMO_TPL_FALLBACK, text: t } : { ...MEMO_TPL_FALLBACK, ...t };
    let text;
    if (Array.isArray(base.text)) {
      text = base.text
        .map((s) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, ''))
        .join('\n');
    } else {
      text = String(base.text ?? '').replace(/\n$/, '');
    }
    return { ...base, text };
  }

  /* クリップボードへコピー（http / 古いWebView は execCommand にフォールバック） */
  async function copyText(t) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(t);
        return true;
      }
    } catch (e) { /* フォールバックへ */ }
    const ta = document.createElement('textarea');
    ta.value = t;
    ta.readOnly = false;
    ta.contentEditable = 'true';
    ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:16px';
    document.body.appendChild(ta);
    let ok = false;
    try {
      ta.focus();
      const range = document.createRange();
      range.selectNodeContents(ta);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      ta.setSelectionRange(0, t.length);
      ok = document.execCommand('copy');
    } catch (e) { ok = false; }
    ta.blur();
    ta.remove();
    return ok;
  }

  /* 注目度★（prio を見る。旧データは stars） */
  const prioOf = (p) => Number(p && (p.prio ?? p.stars)) || 0;
  const stars = (n) =>
    `<span class="kst" role="img" aria-label="注目度 ${n}/5"><span class="stv">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span></span>`;

  /* phase は文字列 or 配列 */
  const phases = (p) => (Array.isArray(p && p.phase) ? p.phase : p && p.phase ? [p.phase] : []);

  /* カウント／メモの判定。kind があれば優先、無ければ本文の語で推定 */
  const kindOf = (it) => {
    if (it.kind === 'count' || it.kind === 'memo') return it.kind;
    return /カウント|数える|COUNT/i.test(String(it.text || '')) ? 'count' : 'memo';
  };

  /* 1項目（カウント／メモ）: 1行目=局面バッジ+★、2行目=本文、3行目=ポイント */
  function itemRow(it, refIdx) {
    const lv = it.lv ? `<span class="klv">${esc(it.lv)}</span>` : '';
    const how = it.how ? `<span class="khow">${rt(it.how)}</span>` : '';
    const idx = it.ref ? refIdx.get(it.ref) : undefined;
    const go = idx !== undefined ? `<a class="kref" href="#p${idx}" aria-label="この項目の注目ポイントを見る">見る →</a>` : '';
    const st = typeof it.stars === 'number' && it.stars > 0 ? stars(it.stars) : '';
    const pt = it.point ? `<div class="kpt"><span>POINT</span><p>${rt(it.point)}</p></div>` : '';
    return `<li>
      <div class="ktop">${lv}<span class="ksp"></span>${st}${go}</div>
      <div class="ktx">${rt(it.text)}${how}</div>
      ${pt}
    </li>`;
  }

  function groupBlock(title, en, items, refIdx) {
    if (!items.length) return '';
    return `<div class="kbox">
      <div class="kbox-h"><h2>${esc(en)}</h2><span class="kbox-n">${esc(title)}</span><span class="kbox-c">${items.length}</span></div>
      <ul class="klist">${items.map((it) => itemRow(it, refIdx)).join('')}</ul>
    </div>`;
  }

  /* 実戦メモのテンプレ（コピー専用） */
  const MEMO_FOLD_LINES = 5;
  function memoBox(mt) {
    if (!mt || !mt.text) return '';
    const lines = mt.text.split('\n').length;
    const foldable = lines > MEMO_FOLD_LINES + 1;
    return `<div class="memotpl" id="memotpl">
      <div class="memotpl-h">
        <h2>${esc(mt.title || '実戦メモ')}${mt.fallback ? ' <em class="memotpl-note">汎用</em>' : ''}</h2>
        <button type="button" class="memotpl-c" id="mtCopy" aria-label="実戦メモのテンプレートをコピー">コピー</button>
      </div>
      <div class="memotpl-b${foldable ? ' fold' : ''}" id="mtBody">
        <pre class="memotpl-t" id="mtText">${esc(mt.text)}</pre>
      </div>
      ${foldable ? `<button type="button" class="memotpl-more" id="mtMore" aria-expanded="false" aria-controls="mtBody">もっと見る（全${lines}行）</button>` : ''}
    </div>`;
  }

  /* 注目ポイント1件 */
  function pointBlock(p, i, refs) {
    const no = String(i + 1).padStart(2, '0');
    const ph = phases(p);
    const imgs = [].concat(p.images || [], p.image ? [p.image] : [])
      .map((x) => {
        const o = typeof x === 'string' ? { src: x } : { src: (x && (x.src || x.image)) || '', title: (x && x.title) || '', caption: (x && x.caption) || '' };
        if (typeof x === 'string') return { src: x, title: '', caption: '' };
        const title = o.title || o.caption || '';
        const caption = o.title && o.caption ? o.caption : '';
        return { src: o.src, title, caption };
      })
      .filter((x) => x.src)
      .map((x) => ({ ...x, src: asset(x.src) }));
    const n = prioOf(p);
    const ref = refs.get(p.title) || [];
    return `<section class="blk" id="p${i}" data-i="${i}" data-phase="${esc(ph.join('|'))}">
      <div class="wrap">
        <div class="blk-head"><span class="no">${no}</span><h2>${rt(p.title)}</h2></div>
        <div class="blk-badges">
          ${ph.map((x) => `<span class="badge ph${x === 'AT中' ? ' at' : x === '通常時' ? ' nm' : ''}">${esc(x)}</span>`).join('')}
          ${n > 0 ? `<span class="stars" role="img" aria-label="注目度 ${n}/5"><span class="stl">注目度</span>${stars(n)}</span>` : ''}
        </div>
        ${ref.length ? `<div class="pt-ref"><span>カウント・メモ対象</span>${ref.map((x) => `<b>${x}</b>`).join('')}</div>` : ''}
        ${imgs.map((x) => `<figure class="pt-img">${x.title ? `<figcaption class="pt-title">${rt(x.title)}</figcaption>` : ''}<img src="${esc(x.src)}" alt="${esc(x.title)}" loading="lazy" onerror="this.closest('figure').remove()">${x.caption ? `<span class="pt-cap">${rt(x.caption)}</span>` : ''}<span class="zoom" aria-hidden="true">🔍</span></figure>`).join('')}
        ${p.lead ? `<p class="ld">${rt(p.lead)}</p>` : ''}
        ${p.items && p.items.length ? `<ul class="it">${p.items.map((x) => `<li>${rt(x)}</li>`).join('')}</ul>` : ''}
        ${p.note ? `<p class="nt">${rt(p.note)}</p>` : ''}
      </div>
    </section>`;
  }

  function fail(msg) {
    main.innerHTML = `<div class="wrap"><div class="err">${msg}<br><a href="./" style="border-bottom:1px solid var(--line2)">← 機種一覧へ戻る</a></div></div>`;
  }

  if (!id) { fail('機種が指定されていません。'); return; }

  const jsonCandidates = [`data/machines/${id}/index.json`, `data/machines/${id}/${id}.json`, `data/machines/${id}.json`];
  const loadMachine = async () => {
    for (const url of jsonCandidates) {
      try { return await getJSON(url); } catch (e) { /* 次の候補へ */ }
    }
    throw new Error(jsonCandidates[0] + ' が見つかりません');
  };

  loadMachine().then((m) => {
    document.title = `${m.name} | ESTIMA NOTE`;

    const points = (m.points || m.sections || []).filter(Boolean);
    const todoItems = (m.todo && m.todo.items) || [];
    const counts = todoItems.filter((x) => kindOf(x) === 'count');
    const memos = todoItems.filter((x) => kindOf(x) === 'memo');
    const mt = memoTpl(m);
    const app = m.countApp || null;
    const guide = m.guideSite || null;
    const judge = m.judgeTool || null;
    const screens = (m.screens || [])
      .map((x) => {
        if (typeof x === 'string') return { src: x, title: '', caption: '' };
        const title = (x && (x.title || x.caption)) || '';
        const caption = x && x.title && x.caption ? x.caption : '';
        return { src: (x && (x.src || x.image)) || '', title, caption };
      })
      .filter((x) => x.src)
      .map((x) => ({ ...x, src: asset(x.src) }));

    /* カウントアプリへのリンク（url 未設定なら枠のみ表示） */
    const appUrl = app ? String(app.url || '') : '';
    const appBox = app ? `<div class="kapp${appUrl ? '' : ' na'}"><span>${esc(app.desc || 'この機種のカウントは外部アプリで記録')}</span>${
      appUrl
        ? `<a href="${esc(appUrl)}" target="_blank" rel="noopener noreferrer">${esc(app.label || 'カウントアプリを開く')} →</a>`
        : '<span class="kna">URL未設定</span>'
    }</div>` : '';

    /* 設定判別情報サイトへのリンク（url 未設定なら枠のみ表示） */
    const guideUrl = guide ? String(guide.url || '') : '';
    const guideBox = guide ? `<div class="gsite${guideUrl ? '' : ' na'}"><span>設定判別の詳細</span>${
      guideUrl
        ? `<a href="${esc(guideUrl)}" target="_blank" rel="noopener noreferrer">${esc(guide.label || '設定判別まとめを見る')} ↗</a>`
        : '<span class="kna">URL未設定</span>'
    }</div>` : '';

    /* 判別ツールへのリンク（ヘッダー直下・1行スタイル）。url 未設定なら「URL未設定」の枠のみ */
    const judgeBox = judge
      ? String(judge.url || '')
        ? `<a class="jbar" href="${esc(judge.url)}" target="_blank" rel="noopener noreferrer"><span class="jbar-t">${esc(judge.label || '設定判別ツールを開く')}</span><span class="jbar-a">↗</span></a>`
        : `<div class="jbar na"><span class="jbar-t">判別ツール URL未設定</span></div>`
      : '';

    /* todo.ref（ポイントのタイトル）→ ポイント番号。ref の無い項目も見られるようタイトル一致でも引く */
    const refIdx = new Map();
    points.forEach((p, i) => { if (p.title && !refIdx.has(p.title)) refIdx.set(p.title, i); });
    const refs = new Map();
    todoItems.forEach((it) => {
      const t = it.ref || '';
      if (!t) return;
      const label = String(it.text || '').replace(/\*\*/g, '');
      if (!refs.has(t)) refs.set(t, []);
      refs.get(t).push(esc(label.replace(/^\(可能なら\)/, '').slice(0, 24)));
    });

    const phaseList = [...new Set(points.flatMap(phases))];

    main.innerHTML = `
      <section class="mh">
        ${m.image ? `<div class="mh-bg" aria-hidden="true"><img src="${esc(asset(m.image))}" alt="" onerror="this.closest('.mh-bg').remove()"></div>` : ''}
        <div class="wrap">
          <div class="mh-in">
            <div>
              <div class="mh-badges">${m.type ? `<span class="badge acc">${esc(m.type)}</span>` : ''}${m.maker ? `<span class="badge">${esc(m.maker)}</span>` : ''}</div>
              <h1>${esc(m.name)}</h1>
              <div class="meta">
                ${m.intro ? `<span><b>導入</b>${esc(String(m.intro).replace(/-/g, '.'))}</span>` : ''}
                <span><b>カウント</b>${counts.length}</span>
                <span><b>メモ</b>${memos.length}</span>
                <span><b>注目</b>${points.length}</span>
              </div>
            </div>
          </div>
          ${judgeBox}
        </div>
      </section>

      <section class="sec">
        <div class="wrap">
          <div class="sec-head">
            <span class="no">01</span>
            <h2>JUDGE</h2>
            <span class="jp">設定判別</span>
            <span class="r">${screens.length} IMAGES</span>
          </div>
          ${guideBox}
          ${screens.length
            ? `<div class="scrlist">${screens.map((x) => `<figure class="scr">${x.title ? `<figcaption class="pt-title">${rt(x.title)}</figcaption>` : ''}<img src="${esc(x.src)}" alt="${esc(x.title)}" loading="lazy" onerror="this.closest('figure').remove()">${x.caption ? `<span class="pt-cap">${rt(x.caption)}</span>` : ''}<span class="zoom" aria-hidden="true">🔍</span></figure>`).join('')}</div>`
            : `<div class="kempty">画面一覧の画像は未登録です。data/machines/${esc(id)}/screens/ に画像を置き、index.json の「screens」に { "src": "screens/画像名.webp", "title": "画面のタイトル", "caption": "補足説明" } 形式で登録すると表示されます（画像をタップで拡大できます）。</div>`}
          <p class="srcnote">数値・示唆の詳細は各解析サイトをご確認ください。当サイトは「何をカウント／メモし、何に注目するか」の整理のみを扱います。</p>
        </div>
      </section>

      <section class="sec">
        <div class="wrap">
          <div class="sec-head">
            <span class="no">02</span>
            <h2>POINTS</h2>
            <span class="jp">注目ポイント</span>
            <span class="r">${points.length} ITEMS</span>
          </div>
        </div>
      </section>

      ${points.length ? `
      <div class="stick">
        <div class="phasebar" id="phasebar" role="tablist" aria-label="局面で絞り込み">
          ${['all', ...phaseList].map((p) => `<button type="button" class="pchip${p === 'all' ? ' on' : ''}" data-p="${esc(p)}" role="tab">${p === 'all' ? 'すべて' : esc(p)}</button>`).join('')}
          <span class="pnote">★ = 注目度</span>
        </div>
        <nav class="toc" id="toc" aria-label="注目ポイント目次">
          ${points.map((p, i) => `<a href="#p${i}" data-i="${i}"><i>${String(i + 1).padStart(2, '0')}</i>${esc(p.title || '')}</a>`).join('')}
        </nav>
      </div>
      <div id="points">${points.map((p, i) => pointBlock(p, i, refs)).join('')}</div>
      ` : `<div class="wrap"><div class="kempty">この機種の注目ポイントは未登録です。</div></div>`}

      <section class="sec">
        <div class="wrap">
          <div class="sec-head">
            <span class="no">03</span>
            <h2>COUNT</h2>
            <span class="jp">カウントするもの</span>
            <span class="r">${counts.length} ITEMS</span>
          </div>
          ${groupBlock('カウントするもの', 'COUNT', counts, refIdx) || '<div class="kempty">この機種のカウント項目は未登録です。</div>'}
          ${appBox}
        </div>
      </section>

      <section class="sec">
        <div class="wrap">
          <div class="sec-head">
            <span class="no">04</span>
            <h2>MEMO</h2>
            <span class="jp">メモするもの</span>
            <span class="r">${memos.length} ITEMS</span>
          </div>
          ${groupBlock('メモするもの', 'MEMO', memos, refIdx) || '<div class="kempty">この機種のメモ項目は未登録です。</div>'}
          ${memoBox(mt)}
        </div>
      </section>
    `;

    /* 画像拡大（ライトボックス）。タップで開き、ピンチ/ダブルタップでズーム */
  function makeLightbox() {
    const ov = document.createElement('div');
    ov.className = 'lb';
    ov.innerHTML = '<button type="button" class="lb-x" aria-label="閉じる">✕</button><img class="lb-img" alt="">';
    document.body.appendChild(ov);
    const img = ov.querySelector('.lb-img');
    let scale = 1, dist = 0;
    const apply = () => { img.style.transform = `scale(${scale})`; };
    const open = (src, alt) => { img.src = src; img.alt = alt || ''; scale = 1; apply(); ov.classList.add('on'); };
    const close = () => { ov.classList.remove('on'); img.src = ''; };
    ov.addEventListener('click', (e) => { if (e.target === ov || e.target.classList.contains('lb-x')) close(); });
    img.addEventListener('touchstart', (e) => {
      if (e.touches.length === 2) dist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    }, { passive: true });
    img.addEventListener('touchmove', (e) => {
      if (e.touches.length === 2 && dist > 0) {
        const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        scale = Math.min(5, Math.max(1, scale * (d / dist)));
        dist = d; apply(); e.preventDefault();
      }
    }, { passive: false });
    img.addEventListener('touchend', () => { dist = 0; });
    img.addEventListener('dblclick', () => { scale = scale > 1 ? 1 : 2.5; apply(); });
    return { open };
  }
  const lightbox = makeLightbox();
  main.addEventListener('click', (e) => {
    const im = e.target.closest('.pt-img img, .scr img');
    if (im) lightbox.open(im.src, im.alt);
  });

  /* 局面フィルタ */
    const bar = document.getElementById('phasebar');
    if (bar) {
      let phase = 'all';
      bar.addEventListener('click', (e) => {
        const b = e.target.closest('.pchip');
        if (!b) return;
        phase = b.dataset.p;
        bar.querySelectorAll('.pchip').forEach((x) => x.classList.toggle('on', x === b));
        document.querySelectorAll('#points .blk').forEach((el) => {
          const off = phase !== 'all' && !(el.dataset.phase || '').split('|').includes(phase);
          el.hidden = off;
        });
        document.querySelectorAll('#toc a').forEach((a) => {
          const el = document.getElementById(`p${a.dataset.i}`);
          a.classList.toggle('off', !el || el.hidden);
        });
      });
    }

    /* 目次: スクロール位置でハイライト */
    const toc = document.getElementById('toc');
    if (toc && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver((es) => {
        es.forEach((e) => {
          if (!e.isIntersecting) return;
          toc.querySelectorAll('a').forEach((a) => a.classList.toggle('on', a.dataset.i === e.target.dataset.i));
          const on = toc.querySelector('a.on');
          if (on) toc.scrollTo({ left: on.offsetLeft - 24, behavior: 'smooth' });
        });
      }, { rootMargin: '-35% 0px -60% 0px' });
      document.querySelectorAll('#points .blk').forEach((b) => io.observe(b));
      if (toc) toc.addEventListener('click', (e) => {
        const a = e.target.closest('a');
        if (!a) return;
        e.preventDefault();
        const el = document.getElementById(`p${a.dataset.i}`);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      });
    }

    /* 実戦メモ: コピー */
    const mtBtn = document.getElementById('mtCopy');
    if (mtBtn) {
      const mtText = document.getElementById('mtText');
      let mtTimer;
      mtBtn.addEventListener('click', async () => {
        const ok = await copyText(mt.text);
        clearTimeout(mtTimer);
        mtBtn.classList.toggle('ok', ok);
        mtBtn.classList.toggle('ng', !ok);
        mtBtn.textContent = ok ? 'コピーしました' : '長押しでコピー';
        if (!ok) {
          const range = document.createRange();
          range.selectNodeContents(mtText);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        }
        mtTimer = setTimeout(() => {
          mtBtn.classList.remove('ok', 'ng');
          mtBtn.textContent = 'コピー';
        }, 1800);
      });
    }
    /* 実戦メモ: 折りたたみ */
    const mtMore = document.getElementById('mtMore');
    if (mtMore) {
      const mtBody = document.getElementById('mtBody');
      const nLines = mt.text.split('\n').length;
      mtMore.addEventListener('click', () => {
        const folded = mtBody.classList.toggle('fold');
        mtMore.setAttribute('aria-expanded', String(!folded));
        mtMore.textContent = folded ? `もっと見る（全${nLines}行）` : '閉じる';
        if (folded) document.getElementById('memotpl').scrollIntoView({ block: 'nearest' });
      });
    }
  }).catch((err) => {
    fail(`機種データを読み込めませんでした。<br>${esc(err.message)}`);
  });
})();
