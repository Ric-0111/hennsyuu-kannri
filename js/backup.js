// ============================================================
// backup.js：JSON バックアップ・復元、CSV 書き出し
// ============================================================
(function () {
  'use strict';
  const EB = (window.EB = window.EB || {});
  const store = EB.store;
  const T = EB.TABLES;

  const stamp = function () {
    const d = new Date();
    const p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  };
  const fail = function (m) { const e = new Error(m); e.userMessage = m; return e; };

  EB.backup = {
    // ---------- JSON 書き出し ----------
    exportJSON: async function () {
      await EB.loadAll(); // 最新の状態を取り直してから書き出す
      const data = {
        app: 'editor-book',
        version: 1,
        exported_at: new Date().toISOString(),
        user_id: EB.user.id,
        note: '画像ファイルそのものは含まれません（履歴の本文・日付などは含まれます）。',
        tables: {
          publishers: store.publishers,
          editors: store.editors,
          tags: store.tags,
          editor_tags: store.editorTags,
          publisher_tags: store.publisherTags,
          interactions: store.interactions
        }
      };
      EB.download('editor-book-backup-' + stamp() + '.json', 'application/json', JSON.stringify(data, null, 2));
      try { localStorage.setItem('eb-last-backup', new Date().toISOString()); } catch (e) { /* 保存できなくても問題なし */ }
      return {
        editors: store.editors.length, publishers: store.publishers.length, interactions: store.interactions.length
      };
    },

    // ---------- JSON を読み取って中身をチェック ----------
    parseFile: async function (file) {
      let obj;
      try { obj = JSON.parse(await file.text()); } catch (e) { throw fail('このファイルは読み取れませんでした。バックアップ用の JSON ファイルを選んでください。'); }
      if (!obj || obj.app !== 'editor-book' || !obj.tables) throw fail('このアプリのバックアップファイルではないようです。');
      const t = obj.tables;
      ['publishers', 'editors', 'tags', 'editor_tags', 'publisher_tags', 'interactions'].forEach(function (k) {
        if (!Array.isArray(t[k])) throw fail('バックアップファイルの形式が正しくありません（' + k + '）。');
      });
      return obj;
    },

    // ---------- 復元（既存データは消さず、足りないものを「追加」だけする） ----------
    // ・同じアカウントのバックアップ：すでにあるデータは飛ばして、無いものだけ戻す
    // ・別アカウントのバックアップ：すべて新しいIDで追加する
    restore: async function (obj) {
      const me = EB.user.id;
      const same = obj.user_id === me;
      const t = obj.tables;
      const uuid = function () { return crypto.randomUUID(); };
      const str = function (v) { return v == null ? null : String(v); };
      const rate = function (v) { v = Number(v); return v >= 1 && v <= 5 ? Math.round(v) : null; };
      const ts = function (v) { return v && !isNaN(Date.parse(v)) ? v : new Date().toISOString(); };
      const have = {
        pub: new Set(store.publishers.map(function (x) { return x.id; })),
        ed: new Set(store.editors.map(function (x) { return x.id; })),
        int: new Set(store.interactions.map(function (x) { return x.id; }))
      };
      const added = { publishers: 0, editors: 0, interactions: 0, tags: 0 };

      // タグ：名前が同じなら既存タグに統合
      const tagMap = new Map();
      const tagByName = new Map(store.tags.map(function (x) { return [EB.norm(x.name), x]; }));
      const tagIds = new Set(store.tags.map(function (x) { return x.id; }));
      const newTags = [];
      t.tags.forEach(function (x) {
        const name = String(x.name || '').trim().slice(0, 40);
        if (!name) return;
        const k = EB.norm(name);
        const ex = tagByName.get(k);
        if (ex) { tagMap.set(x.id, ex.id); return; }
        const id = same && !tagIds.has(x.id) ? x.id : uuid();
        const row = { id: id, user_id: me, name: name, created_at: ts(x.created_at) };
        newTags.push(row);
        tagMap.set(x.id, id);
        tagByName.set(k, row);
        tagIds.add(id);
      });

      // 出版社
      const pubMap = new Map();
      const newPubs = [];
      t.publishers.forEach(function (x) {
        if (!x.name || !String(x.name).trim()) return;
        if (same && have.pub.has(x.id)) { pubMap.set(x.id, x.id); return; }
        const id = same ? x.id : uuid();
        pubMap.set(x.id, id);
        newPubs.push({
          id: id, user_id: me, name: String(x.name).trim(), rating: rate(x.rating), url: str(x.url), memo: str(x.memo),
          created_at: ts(x.created_at), updated_at: ts(x.updated_at)
        });
      });

      // 編集者
      const edMap = new Map();
      const newEds = [];
      t.editors.forEach(function (x) {
        if (!x.name || !String(x.name).trim()) return;
        if (same && have.ed.has(x.id)) { edMap.set(x.id, x.id); return; }
        const id = same ? x.id : uuid();
        edMap.set(x.id, id);
        newEds.push({
          id: id, user_id: me, name: String(x.name).trim(), publisher_id: pubMap.get(x.publisher_id) || null,
          contact: str(x.contact), email: str(x.email), urls: str(x.urls), rating: rate(x.rating), memo: str(x.memo),
          created_at: ts(x.created_at), updated_at: ts(x.updated_at)
        });
      });

      // やり取り履歴
      const newInts = [];
      t.interactions.forEach(function (x) {
        const editor_id = edMap.get(x.editor_id);
        if (!editor_id) return;
        if (same && have.int.has(x.id)) return;
        newInts.push({
          id: same ? x.id : uuid(), user_id: me, editor_id: editor_id,
          interacted_on: /^\d{4}-\d{2}-\d{2}$/.test(x.interacted_on) ? x.interacted_on : EB.todayStr(),
          body: x.body == null ? '' : String(x.body),
          image_path: same ? str(x.image_path) : null,
          created_at: ts(x.created_at), updated_at: ts(x.updated_at)
        });
      });

      // タグとの紐付け
      const edLinkHave = new Set(store.editorTags.map(function (x) { return x.editor_id + '|' + x.tag_id; }));
      const pubLinkHave = new Set(store.publisherTags.map(function (x) { return x.publisher_id + '|' + x.tag_id; }));
      const newEdLinks = [];
      const newPubLinks = [];
      t.editor_tags.forEach(function (x) {
        const e = edMap.get(x.editor_id), g = tagMap.get(x.tag_id);
        if (!e || !g) return;
        const k = e + '|' + g;
        if (edLinkHave.has(k)) return;
        edLinkHave.add(k);
        newEdLinks.push({ user_id: me, editor_id: e, tag_id: g });
      });
      t.publisher_tags.forEach(function (x) {
        const p = pubMap.get(x.publisher_id), g = tagMap.get(x.tag_id);
        if (!p || !g) return;
        const k = p + '|' + g;
        if (pubLinkHave.has(k)) return;
        pubLinkHave.add(k);
        newPubLinks.push({ user_id: me, publisher_id: p, tag_id: g });
      });

      // 親 → 子の順に追加（途中で失敗しても、既存データは一切変わりません）
      await EB.api.bulkInsert(T.tag, newTags);
      await EB.api.bulkInsert(T.pub, newPubs);
      await EB.api.bulkInsert(T.ed, newEds);
      await EB.api.bulkInsert(T.int, newInts);
      await EB.api.bulkInsert(T.edTag, newEdLinks);
      await EB.api.bulkInsert(T.pubTag, newPubLinks);
      await EB.loadAll();
      added.tags = newTags.length; added.publishers = newPubs.length;
      added.editors = newEds.length; added.interactions = newInts.length;
      return added;
    },

    // ---------- CSV ----------
    csvCell: function (v) {
      let s = v == null ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // Excel で数式として実行されないように
      return '"' + s.replace(/"/g, '""') + '"';
    },
    toCSV: function (header, rows) {
      const cell = EB.backup.csvCell;
      return [header].concat(rows).map(function (r) { return r.map(cell).join(','); }).join('\r\n') + '\r\n';
    },
    exportEditorsCSV: function () {
      const rows = store.editors.slice().sort(function (a, b) { return a.created_at < b.created_at ? -1 : 1; }).map(function (e) {
        const pub = e.publisher_id && EB.idx.pubById.get(e.publisher_id);
        return [
          e.name, pub ? pub.name : '', e.contact, e.email, e.urls, e.rating || '',
          EB.tagsOfEditor(e.id).map(function (g) { return g.name; }).join(' / '), e.memo,
          EB.fmtYMD(e.created_at), EB.fmtYMD(e.updated_at), (EB.idx.interByEditor.get(e.id) || []).length
        ];
      });
      const csv = EB.backup.toCSV(['名前', '出版社', '連絡先', 'メール', 'SNS・URL', '評価', 'タグ', 'メモ', '登録日', '更新日', 'やり取り件数'], rows);
      EB.download('editors-' + stamp() + '.csv', 'text/csv;charset=utf-8', csv, true);
      return rows.length;
    },
    exportPublishersCSV: function () {
      const rows = store.publishers.slice().sort(function (a, b) { return a.created_at < b.created_at ? -1 : 1; }).map(function (p) {
        return [
          p.name, p.url, p.rating || '',
          EB.tagsOfPublisher(p.id).map(function (g) { return g.name; }).join(' / '), p.memo,
          (EB.idx.editorsByPublisher.get(p.id) || []).length, EB.fmtYMD(p.created_at), EB.fmtYMD(p.updated_at)
        ];
      });
      const csv = EB.backup.toCSV(['出版社名', 'URL', '評価', 'タグ', 'メモ', '編集者数', '登録日', '更新日'], rows);
      EB.download('publishers-' + stamp() + '.csv', 'text/csv;charset=utf-8', csv, true);
      return rows.length;
    }
  };
})();
