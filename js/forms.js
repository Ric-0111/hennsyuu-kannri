// ============================================================
// forms.js：入力フォーム（編集者・出版社・やり取り）とタグ入力部品
// ============================================================
(function () {
  'use strict';
  const EB = (window.EB = window.EB || {});
  const esc = EB.esc, icon = EB.icon, norm = EB.norm;
  const store = EB.store;
  const nz = function (v) { v = String(v == null ? '' : v).trim(); return v ? v : null; };

  // ---------- タグ入力（入力して Enter／候補をタップ） ----------
  EB.tagInput = function (root, initial) {
    const names = [];
    const usage = new Map();
    store.editorTags.concat(store.publisherTags).forEach(function (x) { usage.set(x.tag_id, (usage.get(x.tag_id) || 0) + 1); });
    const col = new Intl.Collator('ja');
    const all = store.tags.slice().sort(function (a, b) {
      return (usage.get(b.id) || 0) - (usage.get(a.id) || 0) || col.compare(a.name, b.name);
    });

    root.innerHTML =
      '<div class="tagbox"><span class="tag-chips"></span>' +
      '<input class="tag-field" type="text" placeholder="タグを入力して Enter" maxlength="40" enterkeyhint="done" autocomplete="off"></div>' +
      '<div class="suggest" aria-label="タグの候補"></div>';
    const chips = root.querySelector('.tag-chips');
    const field = root.querySelector('.tag-field');
    const suggest = root.querySelector('.suggest');

    function renderSuggest() {
      const q = norm(field.value.trim());
      const chosen = new Set(names.map(norm));
      const list = all.filter(function (t) {
        return !chosen.has(norm(t.name)) && (!q || norm(t.name).indexOf(q) > -1);
      }).slice(0, 14);
      suggest.innerHTML = list.map(function (t) {
        return '<button type="button" class="chip suggest-chip" data-name="' + esc(t.name) + '">' + icon('plus', 'xs') + esc(t.name) + '</button>';
      }).join('');
    }
    function addChip(name) {
      const el = document.createElement('span');
      el.className = 'chip tag-chip chip-in';
      el.dataset.k = norm(name);
      el.innerHTML = '<span>' + esc(name) + '</span><button type="button" aria-label="' + esc(name) + ' を外す">' + icon('close', 'xs') + '</button>';
      chips.appendChild(el);
    }
    function add(raw) {
      const name = String(raw).trim().slice(0, 40);
      if (!name) return;
      if (names.some(function (n) { return norm(n) === norm(name); })) return;
      names.push(name);
      addChip(name);
      renderSuggest();
    }
    (initial || []).forEach(add);
    field.value = '';
    renderSuggest();

    chips.addEventListener('click', function (ev) {
      const btn = ev.target.closest('button');
      if (!btn) return;
      const el = btn.closest('.tag-chip');
      const k = el.dataset.k;
      const i = names.findIndex(function (n) { return norm(n) === k; });
      if (i > -1) names.splice(i, 1);
      el.classList.add('leaving');
      setTimeout(function () { el.remove(); }, 170);
      renderSuggest();
    });
    suggest.addEventListener('click', function (ev) {
      const b = ev.target.closest('[data-name]');
      if (b) { add(b.dataset.name); field.focus({ preventScroll: true }); }
    });
    field.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') {
        if (ev.isComposing || ev.keyCode === 229) return; // 日本語変換の確定Enterは無視
        ev.preventDefault();
        add(field.value);
        field.value = '';
        renderSuggest();
      } else if (ev.key === 'Backspace' && !field.value && names.length) {
        const last = chips.lastElementChild;
        if (last) last.querySelector('button').click();
      }
    });
    field.addEventListener('input', function (ev) {
      if (!ev.isComposing && /[,、，]/.test(field.value)) {
        const parts = field.value.split(/[,、，]/);
        const rest = parts.pop();
        parts.forEach(add);
        field.value = rest;
      }
      renderSuggest();
    });
    field.addEventListener('blur', function () {
      if (field.value.trim()) { add(field.value); field.value = ''; renderSuggest(); }
    });
    return {
      getNames: function () {
        if (field.value.trim()) { add(field.value); field.value = ''; }
        return names.slice();
      }
    };
  };

  // 星の入力部品（フォーム用）
  function starField(root, initial) {
    let value = initial || null;
    root.innerHTML = EB.starsHTML(value, { interactive: true, size: 'lg' }) + '<span class="star-hint">もう一度押すと未評価に戻ります</span>';
    EB.bindStars(root, function () { return value; }, function (v) { value = v; });
    return { get: function () { return value; } };
  }

  // ---------- 編集者フォーム ----------
  EB.openEditorForm = function (editor, opts) {
    opts = opts || {};
    const isNew = !editor;
    const e = editor || { name: '', publisher_id: opts.publisherId || null, contact: '', email: '', urls: '', rating: null, memo: '' };
    const col = new Intl.Collator('ja');
    const pubs = store.publishers.slice().sort(function (a, b) { return col.compare(a.name, b.name); });
    const hasExtra = !!(e.contact || e.email || e.urls);
    const html =
      '<form class="form" novalidate>' +
      '<label class="field"><span class="lbl">名前 <em class="req">必須</em></span>' +
      '<input name="name" type="text" maxlength="100" autocomplete="off" value="' + esc(e.name) + '" placeholder="例：山田 太郎"><span class="err" hidden>名前を入力してください</span></label>' +
      '<div class="field"><span class="lbl">出版社・編集部</span>' +
      '<div class="select-wrap full"><select name="publisher"><option value="">（未設定）</option>' +
      pubs.map(function (p) { return '<option value="' + esc(p.id) + '"' + (p.id === e.publisher_id ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') +
      '<option value="__new__">＋ 新しい出版社を追加…</option></select></div>' +
      '<input name="newPub" class="reveal" type="text" maxlength="100" placeholder="新しい出版社名" autocomplete="off" hidden></div>' +
      '<div class="field"><span class="lbl">評価</span><div class="star-field" data-stars></div></div>' +
      '<div class="field"><span class="lbl">タグ</span><div data-tags></div></div>' +
      '<details class="more"' + (hasExtra ? ' open' : '') + '><summary>' + icon('chevron', 'xs') + '連絡先・メール・URL</summary>' +
      '<label class="field"><span class="lbl">連絡先</span><input name="contact" type="text" maxlength="200" autocomplete="off" placeholder="電話番号など" value="' + esc(e.contact) + '"></label>' +
      '<label class="field"><span class="lbl">メールアドレス</span><input name="email" type="text" inputmode="email" maxlength="200" autocomplete="off" value="' + esc(e.email) + '"></label>' +
      '<label class="field"><span class="lbl">SNS・関連URL</span><textarea name="urls" rows="2" maxlength="1000" placeholder="1行に1つ">' + esc(e.urls) + '</textarea></label>' +
      '</details>' +
      '<label class="field"><span class="lbl">メモ</span><textarea name="memo" rows="4" placeholder="自由に書けます">' + esc(e.memo) + '</textarea></label>' +
      '<div class="modal-actions"><button type="button" class="btn" data-close>キャンセル</button><button type="submit" class="btn primary">保存</button></div>' +
      '</form>';

    EB.modal({
      title: isNew ? '編集者を追加' : '編集者を編集',
      html: html,
      persistent: true,
      onMount: function (ctl) {
        const form = ctl.el.querySelector('form');
        const stars = starField(ctl.el.querySelector('[data-stars]'), e.rating);
        const tags = EB.tagInput(ctl.el.querySelector('[data-tags]'), isNew ? [] : EB.tagsOfEditor(e.id).map(function (t) { return t.name; }));
        const sel = form.elements.publisher;
        const newPub = form.elements.newPub;
        sel.addEventListener('change', function () {
          newPub.hidden = sel.value !== '__new__';
          if (!newPub.hidden) newPub.focus();
        });
        form.addEventListener('submit', async function (ev) {
          ev.preventDefault();
          const name = form.elements.name.value.trim();
          const errEl = form.querySelector('.err');
          errEl.hidden = !!name;
          if (!name) { form.elements.name.focus(); return; }
          const btn = form.querySelector('button[type=submit]');
          btn.disabled = true;
          const res = await EB.save(async function () {
            let publisher_id = sel.value || null;
            if (sel.value === '__new__') {
              const pn = newPub.value.trim();
              publisher_id = pn ? (await EB.api.ensurePublisher(pn)).id : null;
            }
            const row = await EB.api.saveEditor(isNew ? null : e.id, {
              name: name, publisher_id: publisher_id,
              contact: nz(form.elements.contact.value), email: nz(form.elements.email.value),
              urls: nz(form.elements.urls.value), rating: stars.get(), memo: nz(form.elements.memo.value)
            });
            await EB.api.setEditorTags(row.id, tags.getNames());
            return row;
          });
          if (res.ok) { ctl.close(); if (opts.onSaved) opts.onSaved(res.value, isNew); }
          else btn.disabled = false;
        });
      }
    });
  };

  // ---------- 出版社フォーム ----------
  EB.openPublisherForm = function (pub, opts) {
    opts = opts || {};
    const isNew = !pub;
    const p = pub || { name: '', url: '', rating: null, memo: '' };
    const html =
      '<form class="form" novalidate>' +
      '<label class="field"><span class="lbl">出版社名 <em class="req">必須</em></span>' +
      '<input name="name" type="text" maxlength="100" autocomplete="off" value="' + esc(p.name) + '" placeholder="例：〇〇社 週刊△△編集部"><span class="err" hidden>出版社名を入力してください</span></label>' +
      '<div class="field"><span class="lbl">評価</span><div class="star-field" data-stars></div></div>' +
      '<div class="field"><span class="lbl">タグ</span><div data-tags></div></div>' +
      '<label class="field"><span class="lbl">公式サイトなどのURL</span><input name="url" type="text" inputmode="url" maxlength="500" autocomplete="off" placeholder="https://" value="' + esc(p.url) + '"></label>' +
      '<label class="field"><span class="lbl">メモ</span><textarea name="memo" rows="4" placeholder="自由に書けます">' + esc(p.memo) + '</textarea></label>' +
      '<div class="modal-actions"><button type="button" class="btn" data-close>キャンセル</button><button type="submit" class="btn primary">保存</button></div>' +
      '</form>';
    EB.modal({
      title: isNew ? '出版社を追加' : '出版社を編集',
      html: html,
      persistent: true,
      onMount: function (ctl) {
        const form = ctl.el.querySelector('form');
        const stars = starField(ctl.el.querySelector('[data-stars]'), p.rating);
        const tags = EB.tagInput(ctl.el.querySelector('[data-tags]'), isNew ? [] : EB.tagsOfPublisher(p.id).map(function (t) { return t.name; }));
        form.addEventListener('submit', async function (ev) {
          ev.preventDefault();
          const name = form.elements.name.value.trim();
          form.querySelector('.err').hidden = !!name;
          if (!name) { form.elements.name.focus(); return; }
          const btn = form.querySelector('button[type=submit]');
          btn.disabled = true;
          const res = await EB.save(async function () {
            const row = await EB.api.savePublisher(isNew ? null : p.id, {
              name: name, url: nz(form.elements.url.value), rating: stars.get(), memo: nz(form.elements.memo.value)
            });
            await EB.api.setPublisherTags(row.id, tags.getNames());
            return row;
          });
          if (res.ok) { ctl.close(); if (opts.onSaved) opts.onSaved(res.value, isNew); }
          else btn.disabled = false;
        });
      }
    });
  };

  // ---------- やり取り履歴の編集 ----------
  EB.openInteractionForm = function (it, opts) {
    opts = opts || {};
    const html =
      '<form class="form" novalidate>' +
      '<label class="field"><span class="lbl">日付</span><input name="date" type="date" value="' + esc(it.interacted_on) + '"></label>' +
      '<label class="field"><span class="lbl">内容</span><textarea name="body" rows="10" placeholder="メールやDMの文章をそのまま貼り付けられます">' + esc(it.body) + '</textarea></label>' +
      '<div class="field"><span class="lbl">画像</span><div class="img-edit" data-img></div></div>' +
      '<p class="err" data-err hidden>内容か画像のどちらかを入れてください</p>' +
      '<div class="modal-actions"><button type="button" class="btn" data-close>キャンセル</button><button type="submit" class="btn primary">保存</button></div>' +
      '</form>';
    EB.modal({
      title: 'やり取りを編集',
      html: html,
      persistent: true,
      autofocus: false,
      onMount: function (ctl) {
        const form = ctl.el.querySelector('form');
        const imgBox = ctl.el.querySelector('[data-img]');
        let removeImage = false;
        let newBlob = null;
        let previewUrl = null;
        const file = document.createElement('input');
        file.type = 'file'; file.accept = 'image/*'; file.hidden = true;
        imgBox.appendChild(file);
        const view = document.createElement('div');
        imgBox.appendChild(view);

        function draw() {
          let h = '';
          if (newBlob) {
            h += '<img class="thumb" alt="追加する画像" src="' + previewUrl + '">';
            h += '<button type="button" class="btn sm" data-act="drop-new">この画像をやめる</button>';
          } else if (it.image_path && !removeImage) {
            h += '<img class="thumb" alt="現在の画像" data-path="' + esc(it.image_path) + '">';
            h += '<button type="button" class="btn sm" data-act="remove-old">画像を外す</button>';
          }
          h += '<button type="button" class="btn sm" data-act="pick">' + icon('image', 'xs') + (newBlob || (it.image_path && !removeImage) ? '別の画像にする' : '画像を追加') + '</button>';
          view.innerHTML = h;
          const img = view.querySelector('img[data-path]');
          if (img) {
            EB.api.signedUrls([it.image_path]).then(function (cache) {
              const c = cache.get(it.image_path);
              if (c) img.src = c.url; else img.remove();
            }).catch(function () { img.remove(); });
            img.addEventListener('error', function () { img.remove(); });
          }
        }
        draw();
        view.addEventListener('click', function (ev) {
          const b = ev.target.closest('[data-act]');
          if (!b) return;
          if (b.dataset.act === 'pick') file.click();
          if (b.dataset.act === 'remove-old') { removeImage = true; draw(); }
          if (b.dataset.act === 'drop-new') { newBlob = null; if (previewUrl) URL.revokeObjectURL(previewUrl); draw(); }
        });
        file.addEventListener('change', async function () {
          const f = file.files[0];
          file.value = '';
          if (!f) return;
          try {
            newBlob = await EB.resizeImage(f);
            if (previewUrl) URL.revokeObjectURL(previewUrl);
            previewUrl = URL.createObjectURL(newBlob);
            draw();
          } catch (e) { EB.toast(EB.friendlyError(e), 'err', 4000); }
        });

        form.addEventListener('submit', async function (ev) {
          ev.preventDefault();
          const body = form.elements.body.value;
          const hasImage = newBlob || (it.image_path && !removeImage);
          const err = ctl.el.querySelector('[data-err]');
          err.hidden = !!(body.trim() || hasImage);
          if (err.hidden === false) return;
          const btn = form.querySelector('button[type=submit]');
          btn.disabled = true;
          const res = await EB.save(function () {
            return EB.api.updateInteraction(it.id, {
              interacted_on: form.elements.date.value || EB.todayStr(), body: body,
              blob: newBlob, removeImage: removeImage
            });
          });
          if (previewUrl) URL.revokeObjectURL(previewUrl);
          if (res.ok) { ctl.close(); if (opts.onSaved) opts.onSaved(res.value); }
          else btn.disabled = false;
        });
      }
    });
  };

  // ---------- 画像を大きく表示 ----------
  EB.openLightbox = function (url) {
    EB.modal({
      title: '画像',
      className: 'lightbox',
      autofocus: false,
      html: '<img class="lightbox-img" alt="添付画像" src="' + esc(url) + '">'
    });
  };

  // ---------- タグの追加・名前変更 ----------
  EB.openTagForm = function (tag, opts) {
    opts = opts || {};
    const isNew = !tag;
    EB.modal({
      title: isNew ? 'タグを追加' : 'タグの名前を変更',
      className: 'small',
      persistent: true,
      html:
        '<form class="form" novalidate><label class="field"><span class="lbl">タグ名</span>' +
        '<input name="name" type="text" maxlength="40" autocomplete="off" value="' + esc(tag ? tag.name : '') + '" placeholder="例：少年漫画"><span class="err" hidden>タグ名を入力してください</span></label>' +
        '<div class="modal-actions"><button type="button" class="btn" data-close>キャンセル</button><button type="submit" class="btn primary">保存</button></div></form>',
      onMount: function (ctl) {
        const form = ctl.el.querySelector('form');
        form.addEventListener('submit', async function (ev) {
          ev.preventDefault();
          const name = form.elements.name.value.trim();
          form.querySelector('.err').hidden = !!name;
          if (!name) return;
          const btn = form.querySelector('button[type=submit]');
          btn.disabled = true;
          const res = await EB.save(function () {
            return isNew ? EB.api.createTag(name) : EB.api.renameTag(tag.id, name);
          });
          if (res.ok) { ctl.close(); if (opts.onSaved) opts.onSaved(res.value); }
          else btn.disabled = false;
        });
      }
    });
  };
})();
