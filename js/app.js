// ============================================================
// app.js：アプリ全体の司令塔
//   ・起動／ログイン／新規登録／パスワード再設定
//   ・画面の切り替え（ルーター）
//   ・タグ画面・設定画面
// ============================================================
(function () {
  'use strict';
  const EB = window.EB;
  const esc = EB.esc, icon = EB.icon;
  const store = EB.store;
  const app = document.getElementById('app');
  const col = new Intl.Collator('ja');

  const state = {
    user: null, recovery: false, booted: false, entering: false,
    stack: [], cur: null, scroll: {}, fab: null
  };

  // ============================================================
  // 起動
  // ============================================================
  function boot() {
    if (!EB.configured) return renderNeedConfig();
    if (!window.supabase) return renderFatal('Supabase の部品を読み込めませんでした。ネットワークを確認して、ページを再読み込みしてください。');
    // パスワード再設定メールのリンクから来たかどうか（supabase が URL を消す前に確認）
    state.recovery = /type=recovery/.test(location.hash);
    EB.initClient();
    EB.sb.auth.onAuthStateChange(function (event, session) {
      // コールバックの中で直接 Supabase を呼ぶと固まることがあるので、一拍おいて処理
      setTimeout(function () { onAuth(event, session); }, 0);
    });
    EB.sb.auth.getSession().then(function (r) {
      if (!state.booted && !state.entering && !state.recovery) {
        const s = r.data && r.data.session;
        onAuth(s ? 'SIGNED_IN' : 'SIGNED_OUT', s);
      }
    });
    document.addEventListener('visibilitychange', onVisible);
  }

  async function onAuth(event, session) {
    if (event === 'PASSWORD_RECOVERY') { state.recovery = true; renderRecovery(); return; }
    if (state.recovery) { if (!document.querySelector('.auth')) renderRecovery(); return; }
    if (event === 'SIGNED_OUT' || !session) {
      state.user = null; EB.user = null;
      EB.clearStore();
      state.stack = []; state.cur = null; state.scroll = {}; state.booted = true;
      if (location.hash) history.replaceState(null, '', location.pathname + location.search); // 次にログインする人が設定画面から始まらないように
      Object.assign(EB.viewState.ev, { q: '', sort: 'created_desc', rating: 'all', publisher: '', tags: [] });
      Object.assign(EB.viewState.pv, { q: '', sort: 'created_desc', rating: 'all', tags: [] });
      renderAuth('login');
      return;
    }
    if (state.user && state.user.id === session.user.id) { state.user = session.user; EB.user = session.user; return; } // トークン更新など
    state.user = session.user; EB.user = session.user;
    await enterApp();
  }

  async function enterApp() {
    if (state.entering) return;
    state.entering = true;
    try {
      app.innerHTML = '<div class="boot">データを読み込み中…</div>';
      await EB.loadAll();
      renderShell();
      state.booted = true;
      renderRoute(false);
    } catch (e) {
      console.error(e);
      app.innerHTML =
        '<div class="auth"><div class="auth-card"><h1>読み込めませんでした</h1><p class="form-msg err">' + esc(EB.friendlyError(e)) + '</p>' +
        '<button class="btn primary block" id="retry">もう一度読み込む</button><button class="link-btn" id="logout2">ログアウト</button></div></div>';
      document.getElementById('retry').onclick = function () { state.entering = false; enterApp(); };
      document.getElementById('logout2').onclick = function () { EB.api.signOut(); };
    } finally {
      state.entering = false;
    }
  }

  // しばらく別のタブにいたあと戻ったら、最新データを読み直す（PC↔スマホの反映用）
  let hiddenAt = 0;
  function onVisible() {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (!state.user || state.recovery || !hiddenAt || Date.now() - hiddenAt < 60000) return;
    hiddenAt = 0;
    if (EB.modalStack.length) return;
    const typing = Array.prototype.some.call(document.querySelectorAll('#view textarea, #view input[type=text]'), function (el) { return el.value && el.value.trim() && !el.closest('.searchbar'); });
    if (typing) return;
    EB.loadAll().then(function () { renderRoute(true); }).catch(function (e) { console.warn(e); });
  }

  // ============================================================
  // ログイン画面など
  // ============================================================
  function renderFatal(msg) {
    app.innerHTML = '<div class="auth"><div class="auth-card"><h1>うまく起動できません</h1><p class="form-msg err">' + esc(msg) + '</p></div></div>';
  }

  function renderNeedConfig() {
    app.innerHTML =
      '<div class="auth"><div class="auth-card wide">' + '<div class="auth-logo">' + EB.LOGO + '</div><h1>最初の設定が必要です</h1>' +
      '<p class="auth-lead"><code>js/config.js</code> を開いて、Supabase の情報を貼り付けてください。</p>' +
      '<ol class="steps"><li>Supabase の管理画面を開く</li><li><b>Project Settings → API</b>（または Connect）を開く</li>' +
      '<li><b>Project URL</b> と <b>anon public キー</b>（publishable キー）をコピー</li>' +
      '<li><code>js/config.js</code> の2か所に貼り付けて保存</li><li>このページを再読み込み</li></ol>' +
      '<p class="muted small">※ service_role キー（secret キー）は絶対に貼らないでください。</p></div></div>';
  }

  const pwField = function (name, label, autocomplete) {
    return '<label class="field"><span class="lbl">' + label + '</span><span class="pw"><input name="' + name + '" type="password" autocomplete="' + autocomplete + '" required>' +
      '<button type="button" class="pw-toggle" data-pw aria-label="パスワードを表示">表示</button></span></label>';
  };
  function bindPwToggle(root) {
    root.addEventListener('click', function (ev) {
      const b = ev.target.closest('[data-pw]');
      if (!b) return;
      const input = b.parentElement.querySelector('input');
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      b.textContent = show ? '隠す' : '表示';
    });
  }
  const setMsg = function (el, text, kind) { el.textContent = text; el.className = 'form-msg ' + (kind || ''); el.hidden = !text; };

  function renderAuth(mode) {
    const signup = mode === 'signup';
    if (mode === 'reset') return renderReset();
    app.innerHTML =
      '<div class="auth"><div class="auth-card">' +
      '<div class="auth-logo">' + EB.LOGO + '</div><h1>編集者・出版社帳</h1>' +
      '<p class="auth-lead">編集者さんとのやり取りを、さっと記録・かんたん検索</p>' +
      '<div class="seg" role="tablist"><button type="button" data-mode="login" class="' + (signup ? '' : 'on') + '">ログイン</button>' +
      '<button type="button" data-mode="signup" class="' + (signup ? 'on' : '') + '">新規登録</button></div>' +
      '<form id="authForm" novalidate>' +
      '<label class="field"><span class="lbl">メールアドレス</span><input name="email" type="text" inputmode="email" autocomplete="email" autocapitalize="off" required></label>' +
      pwField('password', 'パスワード' + (signup ? '（8文字以上）' : ''), signup ? 'new-password' : 'current-password') +
      '<p class="form-msg" id="msg" role="alert" hidden></p>' +
      '<button class="btn primary block" type="submit">' + (signup ? 'アカウントを作る' : 'ログイン') + '</button></form>' +
      '<button type="button" class="link-btn" data-mode="reset">パスワードを忘れた方</button>' +
      '</div></div>';
    const form = document.getElementById('authForm');
    const msg = document.getElementById('msg');
    app.querySelectorAll('[data-mode]').forEach(function (b) { b.addEventListener('click', function () { renderAuth(b.dataset.mode); }); });
    bindPwToggle(form);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      const email = form.elements.email.value.trim();
      const password = form.elements.password.value;
      if (!email || !password) { setMsg(msg, 'メールアドレスとパスワードを入力してください。', 'err'); return; }
      if (signup && password.length < 8) { setMsg(msg, 'パスワードは8文字以上にしてください。', 'err'); return; }
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true;
      setMsg(msg, '');
      try {
        if (signup) {
          const data = await EB.api.signUp(email, password);
          if (!data.session) {
            setMsg(msg, '確認メールを送りました。メール内のリンクを開いてから、ログインしてください。（届かないときは迷惑メールフォルダも確認してください）', 'ok');
            btn.disabled = false;
          }
        } else {
          await EB.api.signIn(email, password); // 成功すると onAuth が画面を切り替えます
        }
      } catch (e) {
        setMsg(msg, EB.friendlyError(e), 'err');
        btn.disabled = false;
      }
    });
  }

  function renderReset() {
    app.innerHTML =
      '<div class="auth"><div class="auth-card"><div class="auth-logo">' + EB.LOGO + '</div><h1>パスワードの再設定</h1>' +
      '<p class="auth-lead">登録したメールアドレスに、再設定用のリンクを送ります。</p>' +
      '<form id="resetForm" novalidate><label class="field"><span class="lbl">メールアドレス</span><input name="email" type="text" inputmode="email" autocomplete="email" autocapitalize="off"></label>' +
      '<p class="form-msg" id="msg" role="alert" hidden></p>' +
      '<button class="btn primary block" type="submit">メールを送る</button></form>' +
      '<button type="button" class="link-btn" data-back-login>ログイン画面にもどる</button></div></div>';
    const form = document.getElementById('resetForm');
    const msg = document.getElementById('msg');
    app.querySelector('[data-back-login]').onclick = function () { renderAuth('login'); };
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      const email = form.elements.email.value.trim();
      if (!email) { setMsg(msg, 'メールアドレスを入力してください。', 'err'); return; }
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true;
      try {
        await EB.api.resetPassword(email);
        setMsg(msg, '再設定用のメールを送りました。届かないときは迷惑メールフォルダも確認してください。', 'ok');
      } catch (e) { setMsg(msg, EB.friendlyError(e), 'err'); }
      btn.disabled = false;
    });
  }

  // メールのリンクから来たときの「新しいパスワードを決める」画面
  function renderRecovery() {
    app.innerHTML =
      '<div class="auth"><div class="auth-card"><div class="auth-logo">' + EB.LOGO + '</div><h1>新しいパスワード</h1>' +
      '<p class="auth-lead">新しいパスワードを決めてください（8文字以上）。</p>' +
      '<form id="recForm" novalidate>' + pwField('p1', '新しいパスワード', 'new-password') + pwField('p2', 'もう一度入力', 'new-password') +
      '<p class="form-msg" id="msg" role="alert" hidden></p><button class="btn primary block" type="submit">変更する</button></form></div></div>';
    const form = document.getElementById('recForm');
    const msg = document.getElementById('msg');
    bindPwToggle(form);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      const p1 = form.elements.p1.value, p2 = form.elements.p2.value;
      if (p1.length < 8) { setMsg(msg, 'パスワードは8文字以上にしてください。', 'err'); return; }
      if (p1 !== p2) { setMsg(msg, '2つのパスワードが一致しません。', 'err'); return; }
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true;
      try {
        await EB.api.updatePassword(p1);
        state.recovery = false;
        history.replaceState(null, '', location.pathname);
        EB.toast('パスワードを変更しました', 'ok');
        const r = await EB.sb.auth.getSession();
        if (r.data.session) { state.user = null; await onAuth('SIGNED_IN', r.data.session); } else renderAuth('login');
      } catch (e) { setMsg(msg, EB.friendlyError(e), 'err'); btn.disabled = false; }
    });
  }

  // ============================================================
  // 画面の枠（ヘッダー・タブ・追加ボタン）
  // ============================================================
  const TABS = [['/', 'users', '編集者'], ['/publishers', 'book', '出版社'], ['/tags', 'tag', 'タグ']];
  let shellBound = false;

  function renderShell() {
    const tabs = TABS.map(function (t) {
      return '<a class="tab" data-path="' + t[0] + '" href="#' + t[0] + '">' + icon(t[1]) + '<span>' + t[2] + '</span></a>';
    }).join('');
    app.innerHTML =
      '<div class="shell">' +
      '<header class="topbar"><div class="topbar-in">' +
      '<a class="brand" href="#/">' + EB.LOGO + '<span>編集者帳</span></a>' +
      '<nav class="tabs desktop-only" aria-label="メイン">' + tabs + '</nav>' +
      '<a class="icon-btn account" data-path="/settings" href="#/settings" aria-label="設定・アカウント">' + icon('user') + '</a>' +
      '</div></header>' +
      '<main id="view" class="view" tabindex="-1"></main>' +
      '<nav class="tabbar" aria-label="メイン">' + tabs + '</nav>' +
      '<button type="button" class="fab" id="fab" hidden></button>' +
      '</div>';
    document.getElementById('fab').addEventListener('click', function () { if (state.fab) state.fab.run(); });
    app.querySelectorAll('.tab').forEach(function (a) {
      a.addEventListener('click', function () {
        delete state.scroll[a.dataset.path];
        if (state.cur === a.dataset.path) window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
    if (!shellBound) {
      shellBound = true;
      window.addEventListener('hashchange', function () { renderRoute(false); });
      document.addEventListener('click', function (ev) {
        if (!ev.target.closest('[data-back]')) return;
        if (state.stack.length > 1) history.back(); else location.hash = '#' + backDefault(state.cur);
      });
    }
  }

  const backDefault = function (p) { return /^\/publisher\//.test(p || '') ? '/publishers' : '/'; };
  const isListPath = function (p) { return p === '/' || p === '/publishers'; };
  const currentPath = function () { return location.hash.indexOf('#/') === 0 ? location.hash.slice(1) : '/'; };

  function flashRow(id) {
    setTimeout(function () {
      const el = document.querySelector('[data-flip="' + id + '"]');
      if (!el) return;
      el.classList.add('flash');
      const r = el.getBoundingClientRect();
      if (r.top < 80 || r.bottom > window.innerHeight - 80) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 30);
  }

  // ============================================================
  // ルーター：URL（#/...）に合わせて画面を描く
  // ============================================================
  function renderRoute(isRefresh) {
    if (!state.user || state.recovery) return;
    const old = document.getElementById('view');
    if (!old) return;
    const path = currentPath();
    const y = window.scrollY;
    if (!isRefresh) {
      if (state.cur && isListPath(state.cur)) state.scroll[state.cur] = y;
      const st = state.stack;
      if (st.length >= 2 && st[st.length - 2] === path) st.pop();
      else if (st[st.length - 1] !== path) st.push(path);
      state.cur = path;
    }
    // 画面ごとに新しい入れ物を作る（前の画面のクリック処理を持ち越さないため）
    const view = document.createElement('main');
    view.id = 'view';
    view.className = 'view';
    view.tabIndex = -1;
    old.replaceWith(view);

    const helpers = {
      refresh: function (row, isNew) { renderRoute(true); if (isNew && row) flashRow(row.id); }
    };
    let m;
    let fab = null;
    if (path === '/') {
      EB.views.editors(view);
      fab = { label: '編集者を追加', run: function () { EB.openEditorForm(null, { onSaved: helpers.refresh }); } };
    } else if (path === '/publishers') {
      EB.views.publishers(view);
      fab = { label: '出版社を追加', run: function () { EB.openPublisherForm(null, { onSaved: helpers.refresh }); } };
    } else if (path === '/tags') {
      viewTags(view);
      fab = { label: 'タグを追加', run: function () { EB.openTagForm(null, { onSaved: function () { renderRoute(true); } }); } };
    } else if ((m = /^\/editor\/([0-9a-fA-F-]+)$/.exec(path))) {
      EB.views.editorDetail(view, m[1], helpers);
    } else if ((m = /^\/publisher\/([0-9a-fA-F-]+)$/.exec(path))) {
      EB.views.publisherDetail(view, m[1], helpers);
    } else if (path === '/settings') {
      viewSettings(view);
    } else {
      location.replace('#/');
      return;
    }

    state.fab = fab;
    const fabEl = document.getElementById('fab');
    fabEl.hidden = !fab;
    if (fab) fabEl.innerHTML = icon('plus') + '<span class="fab-label">' + esc(fab.label) + '</span>';
    fabEl.setAttribute('aria-label', fab ? fab.label : '');

    const tabPath = /^\/editor\//.test(path) ? '/' : /^\/publisher\//.test(path) ? '/publishers' : path;
    app.querySelectorAll('[data-path]').forEach(function (a) { a.classList.toggle('active', a.dataset.path === tabPath); });

    if (isRefresh) {
      window.scrollTo(0, y);
    } else {
      view.classList.add('view-enter');
      window.scrollTo(0, (isListPath(path) && state.scroll[path]) || 0);
      delete state.scroll[path];
    }
  }

  // ============================================================
  // タグ画面
  // ============================================================
  function viewTags(view) {
    const usage = { ed: new Map(), pub: new Map() };
    store.editorTags.forEach(function (x) { usage.ed.set(x.tag_id, (usage.ed.get(x.tag_id) || 0) + 1); });
    store.publisherTags.forEach(function (x) { usage.pub.set(x.tag_id, (usage.pub.get(x.tag_id) || 0) + 1); });
    const tags = store.tags.slice().sort(function (a, b) { return col.compare(a.name, b.name); });
    view.innerHTML =
      '<section class="page"><h1 class="page-title">タグ</h1>' +
      '<p class="lead">タップすると、そのタグの編集者を一覧で表示します。</p>' +
      '<div class="list">' + (tags.length ? tags.map(function (t) {
        return '<div class="row tag-row" data-id="' + esc(t.id) + '" data-flip="' + esc(t.id) + '">' +
          '<button type="button" class="row-main tag-main" data-act="filter">' + icon('tag', 'tag-ic') +
          '<span class="row-name">' + esc(t.name) + '</span>' +
          '<span class="row-sub">編集者 ' + (usage.ed.get(t.id) || 0) + '　出版社 ' + (usage.pub.get(t.id) || 0) + '</span></button>' +
          '<span class="tag-actions"><button type="button" class="icon-btn sm" data-act="rename" aria-label="名前を変更">' + icon('edit') + '</button>' +
          '<button type="button" class="icon-btn sm" data-act="delete" aria-label="削除">' + icon('trash') + '</button></span></div>';
      }).join('') : '<div class="empty"><p class="empty-title">まだタグがありません</p><p class="empty-sub">編集者や出版社の登録画面でタグを付けると、ここに並びます。右下の「＋」からも作れます。</p></div>') + '</div></section>';
    view.addEventListener('click', async function (ev) {
      const b = ev.target.closest('[data-act]');
      if (!b) return;
      const row = b.closest('.tag-row');
      const tag = EB.idx.tagById.get(row.dataset.id);
      if (!tag) return;
      if (b.dataset.act === 'filter') {
        const v = EB.viewState.ev;
        v.q = ''; v.rating = 'all'; v.publisher = ''; v.tags = [tag.id];
        location.hash = '#/';
      }
      if (b.dataset.act === 'rename') EB.openTagForm(tag, { onSaved: function () { renderRoute(true); } });
      if (b.dataset.act === 'delete') {
        const n = (usage.ed.get(tag.id) || 0) + (usage.pub.get(tag.id) || 0);
        const ok = await EB.confirm({
          title: 'タグを削除', danger: true, okLabel: '削除する',
          message: 'タグ「' + tag.name + '」を削除しますか？\n' + (n ? n + '件の編集者・出版社から外れます（編集者・出版社そのものは消えません）。\n' : '') + '元に戻せません。'
        });
        if (!ok) return;
        const res = await EB.save(function () { return EB.api.deleteTag(tag.id); }, { done: '削除しました' });
        if (res.ok) renderRoute(true);
      }
    });
  }

  // ============================================================
  // 設定・アカウント画面
  // ============================================================
  function viewSettings(view) {
    let last = null;
    try { last = localStorage.getItem('eb-last-backup'); } catch (e) { /* なし */ }
    view.innerHTML =
      '<section class="page narrow"><h1 class="page-title">設定・アカウント</h1>' +
      '<div class="card"><h3>アカウント</h3><p class="muted">' + esc(state.user.email || '') + '</p>' +
      '<button type="button" class="btn" data-act="logout">' + icon('logout', 'xs') + 'ログアウト</button></div>' +
      '<div class="card"><h3>バックアップ（JSON）</h3>' +
      '<p class="muted small">すべてのデータを1つのファイルに保存します。時々取っておくと安心です。<br>最後のバックアップ：' + (last ? esc(EB.fmtYMD(last)) : 'まだありません') + '</p>' +
      '<div class="btn-row"><button type="button" class="btn primary" data-act="export">' + icon('download', 'xs') + '書き出す</button>' +
      '<button type="button" class="btn" data-act="import">' + icon('upload', 'xs') + 'ファイルから復元</button>' +
      '<input type="file" id="restoreFile" accept=".json,application/json" hidden></div>' +
      '<p class="muted small">復元は「追加」だけを行い、今あるデータは消しません。画像ファイル自体はバックアップに含まれません。</p></div>' +
      '<div class="card"><h3>一覧の書き出し（CSV）</h3><p class="muted small">Excel やスプレッドシートで開けます。</p>' +
      '<div class="btn-row"><button type="button" class="btn" data-act="csv-ed">編集者一覧</button><button type="button" class="btn" data-act="csv-pub">出版社一覧</button></div></div>' +
      '<div class="card"><h3>パスワードの変更</h3><form id="pwForm" novalidate>' + pwField('p1', '新しいパスワード（8文字以上）', 'new-password') +
      '<p class="form-msg" id="msg" role="alert" hidden></p><button class="btn" type="submit">変更する</button></form></div>' +
      '<div class="card"><h3>データの再読み込み</h3><p class="muted small">別の端末で変更したのに反映されないときに押してください。</p>' +
      '<button type="button" class="btn" data-act="reload">' + icon('refresh', 'xs') + '最新の状態に更新</button></div>' +
      '<p class="muted small center">編集者・出版社帳 v1.0</p></section>';

    bindPwToggle(view.querySelector('#pwForm'));
    const fileEl = view.querySelector('#restoreFile');
    view.addEventListener('click', async function (ev) {
      const b = ev.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'logout') {
        const res = await EB.save(function () { return EB.api.signOut(); }, { quiet: true, label: 'ログアウト中…' });
        if (!res.ok) return;
      }
      if (a === 'export') {
        const res = await EB.save(function () { return EB.backup.exportJSON(); }, { label: '書き出し中…', done: 'バックアップを書き出しました' });
        if (res.ok) renderRoute(true);
      }
      if (a === 'import') fileEl.click();
      if (a === 'csv-ed') { const n = EB.backup.exportEditorsCSV(); EB.toast('編集者 ' + n + '人を書き出しました', 'ok'); }
      if (a === 'csv-pub') { const n = EB.backup.exportPublishersCSV(); EB.toast('出版社 ' + n + '件を書き出しました', 'ok'); }
      if (a === 'reload') {
        const res = await EB.save(function () { return EB.loadAll(); }, { label: '更新中…', done: '最新の状態になりました' });
        if (res.ok) renderRoute(true);
      }
    });
    fileEl.addEventListener('change', async function () {
      const f = fileEl.files[0];
      fileEl.value = '';
      if (!f) return;
      let obj;
      try { obj = await EB.backup.parseFile(f); } catch (e) { EB.toast(EB.friendlyError(e), 'err', 5000); return; }
      const t = obj.tables;
      const same = obj.user_id === EB.user.id;
      const ok = await EB.confirm({
        title: 'バックアップから復元',
        okLabel: '追加して復元する',
        message: 'このファイルの内容：\n編集者 ' + t.editors.length + '人／出版社 ' + t.publishers.length + '件／やり取り ' + t.interactions.length + '件／タグ ' + t.tags.length + '個\n\n' +
          (same ? '同じアカウントのバックアップです。今ないデータだけを追加します。' : '別のアカウントのバックアップです。すべて新しく追加します。') + '\n今あるデータは消えません。'
      });
      if (!ok) return;
      const res = await EB.save(function () { return EB.backup.restore(obj); }, { label: '復元中…', quiet: true });
      if (res.ok) {
        const r = res.value;
        EB.toast('復元しました（編集者 ' + r.editors + '・出版社 ' + r.publishers + '・やり取り ' + r.interactions + ' を追加）', 'ok', 5000);
      }
    });
    view.querySelector('#pwForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      const msg = view.querySelector('#msg');
      const p = ev.target.elements.p1.value;
      if (p.length < 8) { setMsg(msg, 'パスワードは8文字以上にしてください。', 'err'); return; }
      setMsg(msg, '');
      const res = await EB.save(function () { return EB.api.updatePassword(p); }, { done: 'パスワードを変更しました' });
      if (res.ok) ev.target.reset();
    });
  }

  boot();
})();
