// ============================================================
// views.js：編集者・出版社の「一覧」と「詳細」画面
// （検索・並べ替え・絞り込みもここ）
// ============================================================
(function () {
  'use strict';
  const EB = (window.EB = window.EB || {});
  const esc = EB.esc, icon = EB.icon, norm = EB.norm;
  const store = EB.store;
  const col = new Intl.Collator('ja');
  const PAGE = 300; // 一覧に一度に出す最大件数（それ以上は「さらに表示」）

  // 画面の状態（検索・並べ替え・絞り込み）はメモリに保持。別画面へ行って戻っても残ります。
  EB.viewState = {
    ev: { q: '', sort: 'created_desc', rating: 'all', publisher: '', tags: [], limit: PAGE },
    pv: { q: '', sort: 'created_desc', rating: 'all', tags: [], limit: PAGE }
  };
  const VS = EB.viewState;

  const SORTS = [
    ['created_desc', '登録日が新しい順'], ['created_asc', '登録日が古い順'],
    ['name_asc', '名前（五十音順）'],
    ['rating_desc', '評価が高い順'], ['rating_asc', '評価が低い順'],
    ['updated_desc', '最終更新が新しい順'], ['updated_asc', '最終更新が古い順'],
    ['count_desc', 'やり取りが多い順'], ['count_asc', 'やり取りが少ない順']
  ];
  const RATINGS = [['all', 'すべて'], ['5', '★5'], ['4up', '★4以上'], ['3down', '★3以下'], ['none', '未評価']];
  const ratingLabel = function (k) { return (RATINGS.find(function (r) { return r[0] === k; }) || [])[1] || ''; };

  const ratingOk = function (r, f) {
    switch (f) {
      case '5': return r === 5;
      case '4up': return r != null && r >= 4;
      case '3down': return r != null && r <= 3;
      case 'none': return r == null;
      default: return true;
    }
  };

  // ---------- 検索 ----------
  const hay = { ver: -1, ed: new Map(), pub: new Map() };
  const resetHay = function () { if (hay.ver !== EB.ver) { hay.ver = EB.ver; hay.ed.clear(); hay.pub.clear(); } };
  const F = function (k, label, text) { text = text == null ? '' : String(text); return { k: k, label: label, text: text, n: norm(text) }; };

  function editorFields(e) {
    resetHay();
    if (hay.ed.has(e.id)) return hay.ed.get(e.id);
    const pub = e.publisher_id && EB.idx.pubById.get(e.publisher_id);
    const f = [
      F('main', '', e.name), F('main', '', pub ? pub.name : ''),
      F('main', '', EB.tagsOfEditor(e.id).map(function (t) { return t.name; }).join(' ')),
      F('sub', 'メモ', e.memo), F('sub', '連絡先', [e.contact, e.email, e.urls].filter(Boolean).join(' '))
    ];
    (EB.idx.interByEditor.get(e.id) || []).forEach(function (it) { f.push(F('sub', '履歴 ' + (it.interacted_on || ''), it.body)); });
    hay.ed.set(e.id, f);
    return f;
  }
  function publisherFields(p) {
    resetHay();
    if (hay.pub.has(p.id)) return hay.pub.get(p.id);
    const f = [
      F('main', '', p.name), F('main', '', EB.tagsOfPublisher(p.id).map(function (t) { return t.name; }).join(' ')),
      F('sub', 'メモ', p.memo), F('sub', 'URL', p.url)
    ];
    hay.pub.set(p.id, f);
    return f;
  }
  function snippet(f, term) {
    const idx = Math.max(0, f.n.indexOf(term));
    const s = Math.max(0, idx - 12);
    const txt = f.text.slice(s, s + 64).replace(/\s+/g, ' ');
    return f.label + '：' + (s > 0 ? '…' : '') + txt + (f.text.length > s + 64 ? '…' : '');
  }
  // 検索語はスペース区切りで「すべて含む」(AND)
  function matchItem(fields, terms) {
    let hint = '';
    for (let i = 0; i < terms.length; i++) {
      const t = terms[i];
      let found = null;
      for (let j = 0; j < fields.length; j++) { if (fields[j].n.indexOf(t) > -1) { found = fields[j]; break; } }
      if (!found) return null;
      if (found.k === 'sub' && !hint) hint = snippet(found, t);
    }
    return { hint: hint };
  }
  const splitTerms = function (q) { return norm(q).split(/\s+/).filter(Boolean); };

  // ---------- 一覧データの組み立て（絞り込み → 検索 → 並べ替え） ----------
  function buildItems(kind) {
    const isEd = kind === 'editor';
    const v = isEd ? VS.ev : VS.pv;
    const terms = splitTerms(v.q);
    // 消えたタグ／出版社が条件に残っていたら外す
    v.tags = v.tags.filter(function (id) { return EB.idx.tagById.has(id); });
    if (isEd && v.publisher && v.publisher !== '__none' && !EB.idx.pubById.has(v.publisher)) v.publisher = '';
    const src = isEd ? store.editors : store.publishers;
    const tagMap = isEd ? EB.idx.tagIdsByEditor : EB.idx.tagIdsByPublisher;
    const items = [];
    src.forEach(function (x) {
      if (!ratingOk(x.rating, v.rating)) return;
      if (isEd && v.publisher) {
        if (v.publisher === '__none') { if (x.publisher_id) return; } else if (x.publisher_id !== v.publisher) return;
      }
      if (v.tags.length) {
        const set = tagMap.get(x.id);
        if (!set || !v.tags.every(function (t) { return set.has(t); })) return;
      }
      let hint = '';
      if (terms.length) {
        const m = matchItem(isEd ? editorFields(x) : publisherFields(x), terms);
        if (!m) return;
        hint = m.hint;
      }
      items.push({
        raw: x, hint: hint, name: x.name, rating: x.rating,
        created: Date.parse(x.created_at) || 0,
        updated: (isEd ? EB.idx.activityByEditor : EB.idx.activityByPublisher).get(x.id) || 0,
        count: isEd ? (EB.idx.interByEditor.get(x.id) || []).length : (EB.idx.interCountByPublisher.get(x.id) || 0)
      });
    });
    const rate = function (dir) {
      return function (a, b) {
        if (a.rating == null && b.rating == null) return 0;
        if (a.rating == null) return 1; // 未評価はどちらの順でも最後
        if (b.rating == null) return -1;
        return dir * (a.rating - b.rating);
      };
    };
    const by = {
      created_desc: function (a, b) { return b.created - a.created; },
      created_asc: function (a, b) { return a.created - b.created; },
      name_asc: function (a, b) { return col.compare(a.name, b.name); },
      rating_desc: rate(-1), rating_asc: rate(1),
      updated_desc: function (a, b) { return b.updated - a.updated; },
      updated_asc: function (a, b) { return a.updated - b.updated; },
      count_desc: function (a, b) { return b.count - a.count; },
      count_asc: function (a, b) { return a.count - b.count; }
    }[v.sort] || function () { return 0; };
    items.sort(function (a, b) { return by(a, b) || col.compare(a.name, b.name) || b.created - a.created; });
    return items;
  }

  // ---------- 行の表示 ----------
  function editorRow(it) {
    const e = it.raw;
    const pub = e.publisher_id && EB.idx.pubById.get(e.publisher_id);
    return '<a class="row" href="#/editor/' + esc(e.id) + '" data-flip="' + esc(e.id) + '">' +
      '<span class="row-main"><span class="row-name">' + esc(e.name) + '</span>' +
      (pub ? '<span class="row-sub">' + esc(pub.name) + '</span>' : '') +
      (it.hint ? '<span class="row-hint">' + esc(it.hint) + '</span>' : '') + '</span>' +
      '<span class="row-end">' + EB.starsHTML(e.rating, { size: 'sm' }) + '</span>' + icon('chevron', 'chev') + '</a>';
  }
  function publisherRow(it) {
    const p = it.raw;
    const n = (EB.idx.editorsByPublisher.get(p.id) || []).length;
    return '<a class="row" href="#/publisher/' + esc(p.id) + '" data-flip="' + esc(p.id) + '">' +
      '<span class="row-main"><span class="row-name">' + esc(p.name) + '</span>' +
      '<span class="row-sub">編集者 ' + n + '人</span>' +
      (it.hint ? '<span class="row-hint">' + esc(it.hint) + '</span>' : '') + '</span>' +
      '<span class="row-end">' + EB.starsHTML(p.rating, { size: 'sm' }) + '</span>' + icon('chevron', 'chev') + '</a>';
  }

  // ---------- 一覧画面（編集者／出版社 共通の作り） ----------
  function listView(view, kind) {
    const isEd = kind === 'editor';
    const v = isEd ? VS.ev : VS.pv;
    const label = isEd ? '編集者' : '出版社';
    view.innerHTML =
      '<section class="page">' +
      '<h1 class="page-title">' + label + '</h1>' +
      '<div class="searchbar">' + icon('search') +
      '<input id="q" type="search" enterkeyhint="search" autocomplete="off" placeholder="' + (isEd ? '名前・出版社・メモ・履歴・タグで検索' : '名前・メモ・タグで検索') + '" value="' + esc(v.q) + '">' +
      '<button type="button" class="icon-btn sm clear" id="qclear" aria-label="検索をクリア"' + (v.q ? '' : ' hidden') + '>' + icon('close') + '</button></div>' +
      '<div class="stats"><span>編集者 <b>' + store.editors.length + '</b></span><span>出版社 <b>' + store.publishers.length + '</b></span><span class="shown" id="shown"></span></div>' +
      '<div class="toolbar">' +
      '<div class="select-wrap"><select id="sort" aria-label="並べ替え">' +
      SORTS.map(function (s) { return '<option value="' + s[0] + '"' + (s[0] === v.sort ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') +
      '</select></div>' +
      '<button type="button" class="btn ghost" id="filterBtn">' + icon('filter') + '絞り込み<span class="badge" id="badge" hidden></span></button></div>' +
      '<div class="chips-row" id="chips"></div>' +
      '<div id="xlink"></div>' +
      '<div class="list" id="list"></div>' +
      '<div class="more-wrap" id="more"></div>' +
      '</section>';

    const $ = function (s) { return view.querySelector(s); };
    const listEl = $('#list');

    function activeChips() {
      const c = [];
      if (v.q.trim()) c.push({ t: '検索：' + v.q.trim(), clear: function () { v.q = ''; $('#q').value = ''; } });
      if (v.rating !== 'all') c.push({ t: '評価：' + ratingLabel(v.rating), clear: function () { v.rating = 'all'; } });
      if (isEd && v.publisher) {
        const pn = v.publisher === '__none' ? '未設定' : (EB.idx.pubById.get(v.publisher) || {}).name;
        c.push({ t: '出版社：' + pn, clear: function () { v.publisher = ''; } });
      }
      v.tags.forEach(function (id) {
        const t = EB.idx.tagById.get(id);
        if (t) c.push({ t: 'タグ：' + t.name, clear: function () { v.tags = v.tags.filter(function (x) { return x !== id; }); } });
      });
      return c;
    }

    function render(animate) {
      const items = buildItems(kind);
      const chips = activeChips();
      const total = isEd ? store.editors.length : store.publishers.length;
      const shown = items.slice(0, v.limit);
      const body = function () {
        if (!total) {
          listEl.innerHTML = '<div class="empty"><p class="empty-title">まだ' + label + 'が登録されていません</p>' +
            '<p class="empty-sub">右下の「＋」から、最初の1件を追加しましょう。名前だけで登録できます。</p></div>';
        } else if (!items.length) {
          listEl.innerHTML = '<div class="empty"><p class="empty-title">条件に合う' + label + 'がいません</p>' +
            '<p class="empty-sub">検索や絞り込みの条件を変えてみてください。</p><button type="button" class="btn" data-act="reset">条件をすべて解除</button></div>';
        } else {
          listEl.innerHTML = shown.map(isEd ? editorRow : publisherRow).join('');
        }
      };
      if (animate) EB.flip(listEl, body); else body();

      $('#more').innerHTML = items.length > shown.length
        ? '<button type="button" class="btn" data-act="more">さらに表示（残り ' + (items.length - shown.length) + '件）</button>' : '';
      $('#shown').textContent = chips.length ? items.length + '件を表示中' : '';
      const nFilter = chips.length - (v.q.trim() ? 1 : 0);
      const badge = $('#badge');
      badge.hidden = !nFilter;
      badge.textContent = nFilter;
      $('#qclear').hidden = !v.q;
      $('#chips').innerHTML = chips.length
        ? chips.map(function (c, i) { return '<button type="button" class="chip active" data-chip="' + i + '"><span>' + esc(c.t) + '</span>' + icon('close', 'xs') + '</button>'; }).join('') +
          (chips.length > 1 ? '<button type="button" class="link-btn" data-act="reset">すべて解除</button>' : '')
        : '';
      $('#chips').chipList = chips;

      // 編集者画面：出版社にも一致するものがあればリンクを出す
      const xl = $('#xlink');
      xl.innerHTML = '';
      if (isEd && v.q.trim()) {
        const terms = splitTerms(v.q);
        const n = store.publishers.filter(function (p) { return matchItem(publisherFields(p), terms); }).length;
        if (n) xl.innerHTML = '<button type="button" class="link-btn" data-act="to-pubs">出版社にも ' + n + '件 一致しています →</button>';
      }
    }
    view._render = render;

    const resetAll = function () {
      v.q = ''; v.rating = 'all'; v.tags = []; v.limit = PAGE;
      if (isEd) v.publisher = '';
      $('#q').value = '';
      render(true);
    };

    $('#q').addEventListener('input', EB.debounce(function () { v.q = $('#q').value; v.limit = PAGE; render(true); }, 150));
    $('#qclear').addEventListener('click', function () { v.q = ''; $('#q').value = ''; v.limit = PAGE; render(true); $('#q').focus(); });
    $('#sort').addEventListener('change', function () { v.sort = $('#sort').value; render(true); });
    $('#filterBtn').addEventListener('click', function () { openFilterSheet(kind, function () { v.limit = PAGE; render(true); }, function () { return buildItems(kind).length; }); });
    view.addEventListener('click', function (ev) {
      const chip = ev.target.closest('[data-chip]');
      if (chip) { $('#chips').chipList[Number(chip.dataset.chip)].clear(); v.limit = PAGE; render(true); return; }
      const act = ev.target.closest('[data-act]');
      if (!act) return;
      if (act.dataset.act === 'reset') resetAll();
      if (act.dataset.act === 'more') { v.limit += PAGE; render(false); }
      if (act.dataset.act === 'to-pubs') { VS.pv.q = v.q; VS.pv.rating = 'all'; VS.pv.tags = []; location.hash = '#/publishers'; }
    });
    render(false);
  }

  // ---------- 絞り込みシート ----------
  function openFilterSheet(kind, onChange, countFn) {
    const isEd = kind === 'editor';
    const v = isEd ? VS.ev : VS.pv;
    const pubs = store.publishers.slice().sort(function (a, b) { return col.compare(a.name, b.name); });
    const tags = store.tags.slice().sort(function (a, b) { return col.compare(a.name, b.name); });
    const html =
      '<div class="sheet">' +
      '<div class="sheet-sec"><h3>評価</h3><div class="pills" data-rating>' +
      RATINGS.map(function (r) { return '<button type="button" class="chip pill" data-r="' + r[0] + '">' + r[1] + '</button>'; }).join('') + '</div></div>' +
      (isEd ? '<div class="sheet-sec"><h3>出版社</h3><div class="select-wrap full"><select data-pub><option value="">すべて</option><option value="__none">出版社未設定</option>' +
        pubs.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>'; }).join('') + '</select></div></div>' : '') +
      '<div class="sheet-sec"><h3>タグ <small>選んだタグをすべて含むものを表示</small></h3>' +
      (tags.length ? '<div class="pills" data-tags>' + tags.map(function (t) { return '<button type="button" class="chip pill" data-t="' + esc(t.id) + '">' + esc(t.name) + '</button>'; }).join('') + '</div>'
        : '<p class="muted small">まだタグがありません。</p>') + '</div>' +
      '<div class="modal-actions"><button type="button" class="btn" data-clear>条件をクリア</button><button type="button" class="btn primary" data-close data-count></button></div></div>';
    EB.modal({
      title: '絞り込み', html: html, autofocus: false,
      onMount: function (ctl) {
        const el = ctl.el;
        const paint = function () {
          el.querySelectorAll('[data-r]').forEach(function (b) { b.classList.toggle('active', b.dataset.r === v.rating); });
          el.querySelectorAll('[data-t]').forEach(function (b) { b.classList.toggle('active', v.tags.indexOf(b.dataset.t) > -1); });
          const s = el.querySelector('[data-pub]');
          if (s) s.value = v.publisher || '';
          el.querySelector('[data-count]').textContent = countFn() + '件を表示';
        };
        el.addEventListener('click', function (ev) {
          const r = ev.target.closest('[data-r]');
          const t = ev.target.closest('[data-t]');
          if (r) { v.rating = r.dataset.r; onChange(); paint(); }
          if (t) {
            const i = v.tags.indexOf(t.dataset.t);
            if (i > -1) v.tags.splice(i, 1); else v.tags.push(t.dataset.t);
            onChange(); paint();
          }
          if (ev.target.closest('[data-clear]')) {
            v.rating = 'all'; v.tags = []; if (isEd) v.publisher = '';
            onChange(); paint();
          }
        });
        const s = el.querySelector('[data-pub]');
        if (s) s.addEventListener('change', function () { v.publisher = s.value; onChange(); paint(); });
        paint();
      }
    });
  }

  // ============================================================
  // 編集者の詳細
  // ============================================================
  function contactRows(e) {
    const rows = [];
    if (e.contact) rows.push(['phone', '連絡先', esc(e.contact)]);
    if (e.email) rows.push(['mail', 'メール', '<a href="mailto:' + esc(e.email) + '">' + esc(e.email) + '</a>']);
    if (e.urls) rows.push(['link', 'SNS・URL', EB.linkify(e.urls)]);
    return rows.map(function (r) {
      return '<div class="info-row">' + icon(r[0]) + '<div><div class="info-lbl">' + r[1] + '</div><div class="info-val">' + r[2] + '</div></div></div>';
    }).join('');
  }

  function tagChipsHTML(tags) {
    return tags.length ? '<div class="chips">' + tags.map(function (t) { return '<span class="chip">' + esc(t.name) + '</span>'; }).join('') + '</div>' : '';
  }

  function editorDetail(view, id, helpers) {
    const e = EB.idx.edById.get(id);
    if (!e) {
      view.innerHTML = '<section class="page"><div class="empty"><p class="empty-title">この編集者は見つかりませんでした</p>' +
        '<p class="empty-sub">削除されたか、別の端末で変更された可能性があります。</p><a class="btn" href="#/">一覧にもどる</a></div></section>';
      return;
    }
    const pub = e.publisher_id && EB.idx.pubById.get(e.publisher_id);
    view.innerHTML =
      '<section class="page detail">' +
      '<div class="detail-bar"><button type="button" class="icon-btn" data-back aria-label="もどる">' + icon('back') + '</button>' +
      '<div class="detail-actions"><button type="button" class="btn sm" data-act="edit">' + icon('edit', 'xs') + '編集</button>' +
      '<button type="button" class="btn sm danger-ghost" data-act="delete">' + icon('trash', 'xs') + '削除</button></div></div>' +
      '<h1 class="detail-name">' + esc(e.name) + '</h1>' +
      (pub ? '<a class="pub-link" href="#/publisher/' + esc(pub.id) + '">' + icon('book', 'xs') + esc(pub.name) + '</a>' : '<span class="muted small">出版社 未設定</span>') +
      '<div class="detail-stars" data-stars>' + EB.starsHTML(e.rating, { interactive: true, size: 'lg' }) + '</div>' +
      tagChipsHTML(EB.tagsOfEditor(e.id)) +
      '<div class="info">' + contactRows(e) + '</div>' +
      (e.memo ? '<div class="memo">' + EB.linkify(e.memo) + '</div>' : '') +
      '<h2 class="sec-title">やり取り <span class="count" id="logCount"></span></h2>' +
      '<form class="composer" id="composer" novalidate>' +
      '<textarea name="body" rows="3" placeholder="やり取りを記録（メールやDMの文章をそのまま貼り付けOK）"></textarea>' +
      '<div class="composer-img" id="composerImg" hidden></div>' +
      '<div class="composer-bar"><input type="date" name="date" value="' + EB.todayStr() + '" aria-label="日付">' +
      '<button type="button" class="btn ghost sm" id="pickImg">' + icon('image', 'xs') + '画像</button>' +
      '<input type="file" id="fileInput" accept="image/*" hidden>' +
      '<button type="submit" class="btn primary sm push">記録する</button></div></form>' +
      '<div class="timeline" id="timeline"></div>' +
      '</section>';

    const $ = function (s) { return view.querySelector(s); };

    // ★評価（その場で保存）
    const starsEl = $('[data-stars]');
    let rating = e.rating;
    EB.bindStars(starsEl, function () { return rating; }, async function (next) {
      const before = rating;
      rating = next;
      const res = await EB.save(function () { return EB.api.saveEditor(e.id, { rating: next }); });
      if (!res.ok) { rating = before; EB.paintStars(starsEl, before); }
    });

    // 履歴リスト
    function drawTimeline(flashId) {
      const list = EB.idx.interByEditor.get(e.id) || [];
      $('#logCount').textContent = list.length ? list.length + '件' : '';
      const el = $('#timeline');
      if (!list.length) { el.innerHTML = '<p class="empty-sub center">まだ記録はありません。上の入力欄から追加できます。</p>'; return; }
      el.innerHTML = list.map(function (it) {
        const long = it.body.length > 420 || it.body.split('\n').length > 9;
        return '<article class="log' + (it.id === flashId ? ' flash' : '') + '" data-id="' + esc(it.id) + '">' +
          '<div class="log-head"><time>' + esc(EB.fmtDate(it.interacted_on)) + '</time><span class="log-actions">' +
          '<button type="button" class="icon-btn sm" data-act="edit-log" aria-label="編集">' + icon('edit') + '</button>' +
          '<button type="button" class="icon-btn sm" data-act="del-log" aria-label="削除">' + icon('trash') + '</button></span></div>' +
          (it.body ? '<div class="log-body' + (long ? ' clamp' : '') + '">' + EB.linkify(it.body) + '</div>' : '') +
          (long ? '<button type="button" class="link-btn" data-act="expand">続きを読む</button>' : '') +
          (it.image_path ? '<button type="button" class="log-img" data-act="open-img" data-path="' + esc(it.image_path) + '"><img alt="添付画像" data-path="' + esc(it.image_path) + '"></button>' : '') +
          '</article>';
      }).join('');
      const paths = Array.from(new Set(list.map(function (x) { return x.image_path; }).filter(Boolean)));
      if (paths.length) {
        EB.api.signedUrls(paths).then(function (cache) {
          el.querySelectorAll('img[data-path]').forEach(function (img) {
            const c = cache.get(img.dataset.path);
            if (c) img.src = c.url; else img.closest('.log-img').remove();
            img.addEventListener('error', function () { const b = img.closest('.log-img'); if (b) b.remove(); });
          });
        }).catch(function () { el.querySelectorAll('.log-img').forEach(function (b) { b.remove(); }); });
      }
    }
    drawTimeline();

    // 履歴の追加（画像つき）
    let blob = null;
    let previewUrl = null;
    const imgBox = $('#composerImg');
    const file = $('#fileInput');
    const drawPreview = function () {
      if (!blob) { imgBox.hidden = true; imgBox.innerHTML = ''; return; }
      imgBox.hidden = false;
      imgBox.innerHTML = '<img class="thumb" alt="追加する画像" src="' + previewUrl + '"><button type="button" class="icon-btn sm" data-act="drop-img" aria-label="画像をやめる">' + icon('close') + '</button>';
    };
    $('#pickImg').addEventListener('click', function () { file.click(); });
    file.addEventListener('change', async function () {
      const f = file.files[0];
      file.value = '';
      if (!f) return;
      try {
        blob = await EB.resizeImage(f);
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(blob);
        drawPreview();
      } catch (err) { EB.toast(EB.friendlyError(err), 'err', 4000); }
    });
    imgBox.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-act=drop-img]')) { blob = null; drawPreview(); }
    });
    const composer = $('#composer');
    composer.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      const body = composer.elements.body.value;
      if (!body.trim() && !blob) { composer.elements.body.focus(); return; }
      const btn = composer.querySelector('button[type=submit]');
      btn.disabled = true;
      const res = await EB.save(function () {
        return EB.api.addInteraction({
          editor_id: e.id, interacted_on: composer.elements.date.value || EB.todayStr(), body: body, blob: blob
        });
      });
      btn.disabled = false;
      if (res.ok) {
        composer.elements.body.value = '';
        composer.elements.date.value = EB.todayStr();
        blob = null; drawPreview();
        drawTimeline(res.value.id);
      }
    });

    // クリック処理（編集・削除・画像・続きを読む）
    view.addEventListener('click', async function (ev) {
      const act = ev.target.closest('[data-act]');
      if (!act) return;
      const a = act.dataset.act;
      const logEl = act.closest('.log');
      if (a === 'edit') EB.openEditorForm(e, { onSaved: helpers.refresh });
      if (a === 'delete') {
        const n = (EB.idx.interByEditor.get(e.id) || []).length;
        const ok = await EB.confirm({
          title: '編集者を削除', danger: true, okLabel: '削除する',
          message: '「' + e.name + '」を削除しますか？' + (n ? '\nやり取り履歴（' + n + '件）も一緒に消えます。' : '') + '\n元に戻せません。\n（設定からバックアップを取っておくと安心です）'
        });
        if (!ok) return;
        const res = await EB.save(function () { return EB.api.deleteEditor(e.id); }, { done: '削除しました' });
        if (res.ok) location.replace('#/');
      }
      if (a === 'edit-log') {
        const it = store.interactions.find(function (x) { return x.id === logEl.dataset.id; });
        if (it) EB.openInteractionForm(it, { onSaved: function (row) { drawTimeline(row.id); } });
      }
      if (a === 'del-log') {
        const ok = await EB.confirm({ title: 'やり取りを削除', danger: true, okLabel: '削除する', message: 'このやり取りを削除しますか？\n元に戻せません。' });
        if (!ok) return;
        const res = await EB.save(function () { return EB.api.deleteInteraction(logEl.dataset.id); }, { done: '削除しました' });
        if (res.ok) drawTimeline();
      }
      if (a === 'expand') {
        const body = logEl.querySelector('.log-body');
        const open = body.classList.toggle('clamp') === false;
        act.textContent = open ? '閉じる' : '続きを読む';
      }
      if (a === 'open-img') {
        const img = act.querySelector('img');
        if (img && img.src) EB.openLightbox(img.src);
      }
    });
  }

  // ============================================================
  // 出版社の詳細
  // ============================================================
  function publisherDetail(view, id, helpers) {
    const p = EB.idx.pubById.get(id);
    if (!p) {
      view.innerHTML = '<section class="page"><div class="empty"><p class="empty-title">この出版社は見つかりませんでした</p>' +
        '<p class="empty-sub">削除されたか、別の端末で変更された可能性があります。</p><a class="btn" href="#/publishers">出版社の一覧にもどる</a></div></section>';
      return;
    }
    const eds = (EB.idx.editorsByPublisher.get(p.id) || []).slice().sort(function (a, b) { return col.compare(a.name, b.name); });
    view.innerHTML =
      '<section class="page detail">' +
      '<div class="detail-bar"><button type="button" class="icon-btn" data-back aria-label="もどる">' + icon('back') + '</button>' +
      '<div class="detail-actions"><button type="button" class="btn sm" data-act="edit">' + icon('edit', 'xs') + '編集</button>' +
      '<button type="button" class="btn sm danger-ghost" data-act="delete">' + icon('trash', 'xs') + '削除</button></div></div>' +
      '<h1 class="detail-name">' + esc(p.name) + '</h1>' +
      (p.url ? '<div class="info"><div class="info-row">' + icon('link') + '<div><div class="info-lbl">URL</div><div class="info-val">' + EB.linkify(p.url) + '</div></div></div></div>' : '') +
      '<div class="detail-stars" data-stars>' + EB.starsHTML(p.rating, { interactive: true, size: 'lg' }) + '</div>' +
      tagChipsHTML(EB.tagsOfPublisher(p.id)) +
      (p.memo ? '<div class="memo">' + EB.linkify(p.memo) + '</div>' : '') +
      '<h2 class="sec-title">この出版社の編集者 <span class="count">' + (eds.length ? eds.length + '人' : '') + '</span></h2>' +
      '<div class="list">' + (eds.length ? eds.map(function (e) { return editorRow({ raw: e, hint: '' }); }).join('')
        : '<p class="empty-sub center">まだ編集者がいません。</p>') + '</div>' +
      '<div class="center"><button type="button" class="btn" data-act="add-editor">' + icon('plus', 'xs') + 'この出版社に編集者を追加</button></div>' +
      '</section>';

    const starsEl = view.querySelector('[data-stars]');
    let rating = p.rating;
    EB.bindStars(starsEl, function () { return rating; }, async function (next) {
      const before = rating;
      rating = next;
      const res = await EB.save(function () { return EB.api.savePublisher(p.id, { rating: next }); });
      if (!res.ok) { rating = before; EB.paintStars(starsEl, before); }
    });
    view.addEventListener('click', async function (ev) {
      const act = ev.target.closest('[data-act]');
      if (!act) return;
      if (act.dataset.act === 'edit') EB.openPublisherForm(p, { onSaved: helpers.refresh });
      if (act.dataset.act === 'add-editor') EB.openEditorForm(null, { publisherId: p.id, onSaved: helpers.refresh });
      if (act.dataset.act === 'delete') {
        const ok = await EB.confirm({
          title: '出版社を削除', danger: true, okLabel: '削除する',
          message: '「' + p.name + '」を削除しますか？\n' + (eds.length ? 'この出版社の編集者（' + eds.length + '人）は削除されず、出版社が「未設定」になります。\n' : '') + '元に戻せません。'
        });
        if (!ok) return;
        const res = await EB.save(function () { return EB.api.deletePublisher(p.id); }, { done: '削除しました' });
        if (res.ok) location.replace('#/publishers');
      }
    });
  }

  EB.views = {
    editors: function (view) { listView(view, 'editor'); },
    publishers: function (view) { listView(view, 'publisher'); },
    editorDetail: editorDetail,
    publisherDetail: publisherDetail
  };
})();
