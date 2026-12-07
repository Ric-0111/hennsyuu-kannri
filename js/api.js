// ============================================================
// api.js：Supabase とのやり取り（ログイン／データの読み書き）を全部ここに集めています。
// ============================================================
(function () {
  'use strict';
  const EB = (window.EB = window.EB || {});
  const cfg = window.EB_CONFIG || {};

  // config.js が書き換え済みかどうか
  EB.configured =
    typeof cfg.SUPABASE_URL === 'string' && /^https:\/\/[^/]+$/.test(cfg.SUPABASE_URL) && !/x{6,}/.test(cfg.SUPABASE_URL) &&
    typeof cfg.SUPABASE_ANON_KEY === 'string' && cfg.SUPABASE_ANON_KEY.length > 20 && !/^ここ/.test(cfg.SUPABASE_ANON_KEY);

  const T = {
    pub: 'eb_publishers', ed: 'eb_editors', int: 'eb_interactions',
    tag: 'eb_tags', edTag: 'eb_editor_tags', pubTag: 'eb_publisher_tags'
  };
  EB.TABLES = T;
  const BUCKET = 'eb-images';
  let sb = null;

  // 画面に出すデータは、いったんここ（メモリ）に全部読み込みます。
  // 個人用なので件数が少なく、検索・並べ替えが一瞬で動くためです。
  const store = (EB.store = { editors: [], publishers: [], tags: [], editorTags: [], publisherTags: [], interactions: [] });
  EB.idx = {};
  EB.ver = 0;
  EB.user = null;

  EB.initClient = function () {
    sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'eb-auth' }
    });
    EB.sb = sb;
    return sb;
  };

  const check = function (res) { if (res.error) throw res.error; return res.data; };
  const byDateDesc = function (a, b) {
    if (a.interacted_on !== b.interacted_on) return a.interacted_on < b.interacted_on ? 1 : -1;
    return a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0;
  };

  // ---------- 検索・集計用の索引を作り直す ----------
  EB.derive = function () {
    const i = (EB.idx = {});
    EB.ver++;
    i.tagById = new Map(store.tags.map(function (t) { return [t.id, t]; }));
    i.pubById = new Map(store.publishers.map(function (p) { return [p.id, p]; }));
    i.edById = new Map(store.editors.map(function (e) { return [e.id, e]; }));
    i.tagIdsByEditor = new Map();
    i.tagIdsByPublisher = new Map();
    store.editorTags.forEach(function (x) {
      if (!i.tagIdsByEditor.has(x.editor_id)) i.tagIdsByEditor.set(x.editor_id, new Set());
      i.tagIdsByEditor.get(x.editor_id).add(x.tag_id);
    });
    store.publisherTags.forEach(function (x) {
      if (!i.tagIdsByPublisher.has(x.publisher_id)) i.tagIdsByPublisher.set(x.publisher_id, new Set());
      i.tagIdsByPublisher.get(x.publisher_id).add(x.tag_id);
    });
    i.interByEditor = new Map();
    store.interactions.forEach(function (x) {
      if (!i.interByEditor.has(x.editor_id)) i.interByEditor.set(x.editor_id, []);
      i.interByEditor.get(x.editor_id).push(x);
    });
    i.interByEditor.forEach(function (arr) { arr.sort(byDateDesc); });
    i.editorsByPublisher = new Map();
    store.editors.forEach(function (e) {
      if (!e.publisher_id) return;
      if (!i.editorsByPublisher.has(e.publisher_id)) i.editorsByPublisher.set(e.publisher_id, []);
      i.editorsByPublisher.get(e.publisher_id).push(e);
    });
    // 最終更新：本人の更新 or やり取りの追加・編集のうち新しい方
    i.activityByEditor = new Map();
    store.editors.forEach(function (e) {
      let m = Date.parse(e.updated_at) || 0;
      (i.interByEditor.get(e.id) || []).forEach(function (x) {
        const t = Date.parse(x.updated_at) || 0;
        if (t > m) m = t;
      });
      i.activityByEditor.set(e.id, m);
    });
    i.activityByPublisher = new Map();
    i.interCountByPublisher = new Map();
    store.publishers.forEach(function (p) {
      let m = Date.parse(p.updated_at) || 0;
      let c = 0;
      (i.editorsByPublisher.get(p.id) || []).forEach(function (e) {
        const t = i.activityByEditor.get(e.id) || 0;
        if (t > m) m = t;
        c += (i.interByEditor.get(e.id) || []).length;
      });
      i.activityByPublisher.set(p.id, m);
      i.interCountByPublisher.set(p.id, c);
    });
  };
  EB.tagsOf = function (idSet) {
    const out = [];
    (idSet || []).forEach(function (id) { const t = EB.idx.tagById.get(id); if (t) out.push(t); });
    const col = new Intl.Collator('ja');
    return out.sort(function (a, b) { return col.compare(a.name, b.name); });
  };
  EB.tagsOfEditor = function (id) { return EB.tagsOf(EB.idx.tagIdsByEditor.get(id)); };
  EB.tagsOfPublisher = function (id) { return EB.tagsOf(EB.idx.tagIdsByPublisher.get(id)); };

  // Supabase は1回で最大1000行までしか返さないので、ページに分けて全部取る
  async function fetchAll(table, orderCols) {
    const out = [];
    const size = 1000;
    for (let from = 0; ; from += size) {
      let q = sb.from(table).select('*');
      orderCols.forEach(function (c) { q = q.order(c); });
      const rows = check(await q.range(from, from + size - 1));
      out.push.apply(out, rows);
      if (rows.length < size) break;
    }
    return out;
  }

  EB.loadAll = async function () {
    const r = await Promise.all([
      fetchAll(T.pub, ['created_at', 'id']),
      fetchAll(T.ed, ['created_at', 'id']),
      fetchAll(T.int, ['created_at', 'id']),
      fetchAll(T.tag, ['created_at', 'id']),
      fetchAll(T.edTag, ['editor_id', 'tag_id']),
      fetchAll(T.pubTag, ['publisher_id', 'tag_id'])
    ]);
    store.publishers = r[0]; store.editors = r[1]; store.interactions = r[2];
    store.tags = r[3]; store.editorTags = r[4]; store.publisherTags = r[5];
    EB.derive();
    EB.lastLoad = Date.now();
  };
  EB.clearStore = function () {
    Object.keys(store).forEach(function (k) { store[k] = []; });
    EB.derive();
  };

  const replaceIn = function (arr, row) {
    const i = arr.findIndex(function (x) { return x.id === row.id; });
    if (i > -1) arr[i] = row; else arr.push(row);
  };

  // ---------- タグ ----------
  async function ensureTags(names, retried) {
    const out = [];
    const seen = new Set();
    const toCreate = [];
    names.forEach(function (raw) {
      const name = String(raw).trim().slice(0, 40);
      if (!name) return;
      const k = EB.norm(name);
      if (seen.has(k)) return;
      seen.add(k);
      const ex = store.tags.find(function (t) { return EB.norm(t.name) === k; });
      if (ex) out.push(ex); else toCreate.push(name);
    });
    if (toCreate.length) {
      const res = await sb.from(T.tag).insert(toCreate.map(function (name) { return { name: name }; })).select();
      if (res.error) {
        // 別の端末で同じ名前のタグが先にできていた場合：読み直してもう一度
        if (res.error.code === '23505' && !retried) {
          store.tags = await fetchAll(T.tag, ['created_at', 'id']);
          EB.derive();
          return ensureTags(names, true);
        }
        throw res.error;
      }
      res.data.forEach(function (row) { store.tags.push(row); out.push(row); });
      EB.derive();
    }
    return out;
  }

  async function setLinks(kind, ownerId, names) {
    const isEd = kind === 'editor';
    const table = isEd ? T.edTag : T.pubTag;
    const ownerCol = isEd ? 'editor_id' : 'publisher_id';
    const list = isEd ? store.editorTags : store.publisherTags;
    const tags = await ensureTags(names);
    const want = new Set(tags.map(function (t) { return t.id; }));
    const have = new Set(list.filter(function (x) { return x[ownerCol] === ownerId; }).map(function (x) { return x.tag_id; }));
    const add = Array.from(want).filter(function (id) { return !have.has(id); });
    const del = Array.from(have).filter(function (id) { return !want.has(id); });
    if (add.length) {
      const rows = check(await sb.from(table).insert(add.map(function (tag_id) {
        const r = { tag_id: tag_id }; r[ownerCol] = ownerId; return r;
      })).select());
      rows.forEach(function (r) { list.push(r); });
    }
    if (del.length) {
      check(await sb.from(table).delete().eq(ownerCol, ownerId).in('tag_id', del));
      const keep = list.filter(function (x) { return !(x[ownerCol] === ownerId && del.indexOf(x.tag_id) > -1); });
      list.length = 0;
      keep.forEach(function (x) { list.push(x); });
    }
    EB.derive();
  }

  // ---------- 画像 ----------
  const urlCache = new Map();
  function newPath() {
    return EB.user.id + '/' + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(16).slice(2)) + '.jpg';
  }
  async function removeFiles(paths) {
    paths = paths.filter(Boolean);
    if (!paths.length) return;
    try { await sb.storage.from(BUCKET).remove(paths); } catch (e) { console.warn('画像の削除に失敗', e); }
    paths.forEach(function (p) { urlCache.delete(p); });
  }

  // ============================================================
  // 公開する関数
  // ============================================================
  EB.api = {
    // ---------- ログイン関連 ----------
    redirectUrl: function () { return location.origin + location.pathname; },
    signIn: async function (email, password) {
      check(await sb.auth.signInWithPassword({ email: email, password: password }));
    },
    signUp: async function (email, password) {
      const data = check(await sb.auth.signUp({ email: email, password: password, options: { emailRedirectTo: EB.api.redirectUrl() } }));
      // すでに登録済みのメールだと、エラーではなく「identities が空」で返ってくる
      if (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        const e = new Error('User already registered');
        throw e;
      }
      return data;
    },
    signOut: async function () { check(await sb.auth.signOut()); },
    resetPassword: async function (email) {
      check(await sb.auth.resetPasswordForEmail(email, { redirectTo: EB.api.redirectUrl() }));
    },
    updatePassword: async function (password) {
      check(await sb.auth.updateUser({ password: password }));
    },

    // ---------- 出版社 ----------
    savePublisher: async function (id, fields) {
      const row = id
        ? check(await sb.from(T.pub).update(fields).eq('id', id).select().single())
        : check(await sb.from(T.pub).insert(fields).select().single());
      replaceIn(store.publishers, row);
      EB.derive();
      return row;
    },
    ensurePublisher: async function (name) {
      const k = EB.norm(name.trim());
      const ex = store.publishers.find(function (p) { return EB.norm(p.name) === k; });
      if (ex) return ex;
      return EB.api.savePublisher(null, { name: name.trim() });
    },
    setPublisherTags: function (id, names) { return setLinks('publisher', id, names); },
    deletePublisher: async function (id) {
      check(await sb.from(T.pub).delete().eq('id', id));
      store.publishers = store.publishers.filter(function (p) { return p.id !== id; });
      store.publisherTags = store.publisherTags.filter(function (x) { return x.publisher_id !== id; });
      store.editors.forEach(function (e) { if (e.publisher_id === id) e.publisher_id = null; }); // 編集者は残る
      EB.derive();
    },

    // ---------- 編集者 ----------
    saveEditor: async function (id, fields) {
      const row = id
        ? check(await sb.from(T.ed).update(fields).eq('id', id).select().single())
        : check(await sb.from(T.ed).insert(fields).select().single());
      replaceIn(store.editors, row);
      EB.derive();
      return row;
    },
    setEditorTags: function (id, names) { return setLinks('editor', id, names); },
    deleteEditor: async function (id) {
      const images = store.interactions.filter(function (x) { return x.editor_id === id; }).map(function (x) { return x.image_path; });
      check(await sb.from(T.ed).delete().eq('id', id));
      store.editors = store.editors.filter(function (e) { return e.id !== id; });
      store.editorTags = store.editorTags.filter(function (x) { return x.editor_id !== id; });
      store.interactions = store.interactions.filter(function (x) { return x.editor_id !== id; });
      EB.derive();
      removeFiles(images);
    },

    // ---------- やり取り履歴 ----------
    addInteraction: async function (o) {
      let path = null;
      if (o.blob) {
        path = newPath();
        const up = await sb.storage.from(BUCKET).upload(path, o.blob, { contentType: 'image/jpeg', upsert: false, cacheControl: '3600' });
        if (up.error) throw up.error;
      }
      try {
        const row = check(await sb.from(T.int).insert({
          editor_id: o.editor_id, interacted_on: o.interacted_on, body: o.body, image_path: path
        }).select().single());
        store.interactions.push(row);
        EB.derive();
        return row;
      } catch (e) {
        if (path) removeFiles([path]);
        throw e;
      }
    },
    updateInteraction: async function (id, o) {
      const cur = store.interactions.find(function (x) { return x.id === id; });
      let path = cur ? cur.image_path : null;
      const oldPath = path;
      if (o.removeImage) path = null;
      if (o.blob) {
        path = newPath();
        const up = await sb.storage.from(BUCKET).upload(path, o.blob, { contentType: 'image/jpeg', upsert: false, cacheControl: '3600' });
        if (up.error) throw up.error;
      }
      try {
        const row = check(await sb.from(T.int).update({
          interacted_on: o.interacted_on, body: o.body, image_path: path
        }).eq('id', id).select().single());
        replaceIn(store.interactions, row);
        EB.derive();
        if (oldPath && oldPath !== path) removeFiles([oldPath]);
        return row;
      } catch (e) {
        if (o.blob && path) removeFiles([path]);
        throw e;
      }
    },
    deleteInteraction: async function (id) {
      const cur = store.interactions.find(function (x) { return x.id === id; });
      check(await sb.from(T.int).delete().eq('id', id));
      store.interactions = store.interactions.filter(function (x) { return x.id !== id; });
      EB.derive();
      if (cur && cur.image_path) removeFiles([cur.image_path]);
    },
    // 画像の表示用URL（非公開の保存場所なので、1時間だけ有効な URL を発行）
    signedUrls: async function (paths) {
      const now = Date.now();
      const need = paths.filter(function (p) { const c = urlCache.get(p); return !c || c.exp < now + 60000; });
      if (need.length) {
        const res = await sb.storage.from(BUCKET).createSignedUrls(need, 3600);
        if (res.error) throw res.error;
        res.data.forEach(function (d) { if (d.signedUrl) urlCache.set(d.path, { url: d.signedUrl, exp: now + 3600 * 1000 }); });
      }
      return urlCache;
    },

    // ---------- タグ ----------
    ensureTags: ensureTags,
    createTag: async function (name) {
      const list = await ensureTags([name]);
      return list[0];
    },
    renameTag: async function (id, name) {
      name = name.trim().slice(0, 40);
      const k = EB.norm(name);
      if (store.tags.some(function (t) { return t.id !== id && EB.norm(t.name) === k; })) {
        const e = new Error('dup'); e.code = '23505'; throw e;
      }
      const row = check(await sb.from(T.tag).update({ name: name }).eq('id', id).select().single());
      replaceIn(store.tags, row);
      EB.derive();
      return row;
    },
    deleteTag: async function (id) {
      check(await sb.from(T.tag).delete().eq('id', id));
      store.tags = store.tags.filter(function (t) { return t.id !== id; });
      store.editorTags = store.editorTags.filter(function (x) { return x.tag_id !== id; });
      store.publisherTags = store.publisherTags.filter(function (x) { return x.tag_id !== id; });
      EB.derive();
    },

    // ---------- 復元用：まとめて追加 ----------
    bulkInsert: async function (table, rows) {
      for (let i = 0; i < rows.length; i += 200) {
        check(await sb.from(table).insert(rows.slice(i, i + 200)));
      }
    }
  };
})();
