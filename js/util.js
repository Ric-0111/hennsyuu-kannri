// ============================================================
// util.js：画面づくりの小道具（文字の安全化・日付・通知・ポップアップなど）
// ============================================================
(function () {
  'use strict';
  const EB = (window.EB = window.EB || {});

  // ---------- 文字の安全化（XSS対策） ----------
  // ユーザーが入力した文字を HTML に埋め込むとき、必ずこれを通します。
  EB.esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  const esc = EB.esc;

  // 検索用に文字をそろえる（全角/半角・大文字/小文字・ひらがな/カタカナの違いを無視）
  EB.norm = function (s) {
    return String(s == null ? '' : s)
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[ァ-ヶ]/g, function (ch) {
        return String.fromCharCode(ch.charCodeAt(0) - 0x60);
      });
  };

  EB.debounce = function (fn, ms) {
    let t;
    return function () {
      const args = arguments;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(null, args); }, ms);
    };
  };

  // ---------- アイコン ----------
  const ICONS = {
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5"/><path d="M16 4.7a3.5 3.5 0 010 6.6M18.5 14.8c2 .7 3 2.2 3 5.2"/>',
    book: '<path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3z"/><path d="M5 17a3 3 0 013-3h11"/>',
    tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1"/>',
    chevron: '<path d="M9 6l6 6-6 6"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="M21 16l-5-5-8 8"/>',
    filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
    back: '<path d="M15 6l-6 6 6 6"/>',
    logout: '<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>',
    download: '<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>',
    upload: '<path d="M12 16V5M7 9l5-5 5 5M5 20h14"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    link: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/>',
    refresh: '<path d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7"/>'
  };
  EB.icon = function (name, cls) {
    return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  };
  const icon = EB.icon;

  EB.LOGO =
    '<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="currentColor"/>' +
    '<path d="M10 8h11a2 2 0 012 2v14H12a2 2 0 01-2-2z" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>' +
    '<path d="M14 13h5M14 17h5" stroke="#e7b64a" stroke-width="2" stroke-linecap="round"/></svg>';

  // ---------- 星評価 ----------
  const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/></svg>';
  EB.starsHTML = function (rating, opts) {
    opts = opts || {};
    const n = rating || 0;
    let s = '';
    for (let i = 1; i <= 5; i++) {
      s += opts.interactive
        ? '<button type="button" class="star' + (i <= n ? ' on' : '') + '" data-star="' + i + '" aria-label="星' + i + '">' + STAR + '</button>'
        : '<span class="star' + (i <= n ? ' on' : '') + '">' + STAR + '</span>';
    }
    const label = n ? '評価 ' + n + ' / 5' : '未評価';
    return '<span class="stars ' + (opts.size || '') + (opts.interactive ? ' interactive' : '') + '" role="img" aria-label="' + label + '">' + s + '</span>';
  };
  // 星の見た目を更新（popIndex の星だけ軽く弾ませる）
  EB.paintStars = function (root, value, popIndex) {
    root.querySelectorAll('.star').forEach(function (el, i) {
      el.classList.toggle('on', i + 1 <= (value || 0));
      if (popIndex && i + 1 === popIndex && value) {
        el.classList.remove('pop');
        void el.offsetWidth;
        el.classList.add('pop');
      }
    });
    const wrap = root.classList && root.classList.contains('stars') ? root : root.querySelector('.stars');
    if (wrap) wrap.setAttribute('aria-label', value ? '評価 ' + value + ' / 5' : '未評価');
  };
  // 星をクリックしたとき：同じ星をもう一度押すと「未評価」に戻る
  EB.bindStars = function (root, getValue, onChange) {
    root.addEventListener('click', function (ev) {
      const b = ev.target.closest('[data-star]');
      if (!b || !root.contains(b)) return;
      const n = Number(b.dataset.star);
      const next = getValue() === n ? null : n;
      EB.paintStars(root, next, n);
      onChange(next);
    });
  };

  // ---------- 日付 ----------
  const pad = function (n) { return String(n).padStart(2, '0'); };
  EB.todayStr = function () {
    const d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  };
  const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
  EB.fmtDate = function (s) {
    if (!s) return '';
    let d;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(s);
    if (isNaN(d)) return String(s);
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日（' + WEEK[d.getDay()] + '）';
  };
  EB.fmtYMD = function (s) {
    const d = new Date(s);
    if (isNaN(d)) return '';
    return d.getFullYear() + '/' + pad(d.getMonth() + 1) + '/' + pad(d.getDate());
  };

  // ---------- URL を自動でリンクにする（安全化したあとに処理） ----------
  EB.linkify = function (text) {
    const safe = esc(text);
    return safe.replace(/https?:\/\/[^\s<>"']+/g, function (url) {
      let tail = '';
      const cut = url.search(/&lt;|&gt;|&quot;|&#39;/);
      if (cut > -1) { tail = url.slice(cut); url = url.slice(0, cut); }
      const m = /[.,;:!?)\]、。」』）]+$/.exec(url);
      if (m) { tail = m[0] + tail; url = url.slice(0, url.length - m[0].length); }
      if (!/^https?:\/\/.+/.test(url)) return url + tail;
      return '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>' + tail;
    });
  };

  // ---------- エラーを分かりやすい日本語に ----------
  EB.friendlyError = function (err) {
    if (!err) return 'エラーが発生しました。';
    if (err.userMessage) return err.userMessage;
    const msg = String(err.message || err);
    const code = String(err.code || '');
    if (/Invalid login credentials/i.test(msg)) return 'メールアドレスまたはパスワードが違います。';
    if (/Email not confirmed/i.test(msg)) return 'メールの確認がまだです。届いた確認メールのリンクを開いてください。';
    if (/User already registered/i.test(msg)) return 'このメールアドレスはすでに登録されています。ログインをお試しください（同じ Supabase の他のアプリで登録済みの場合も、同じパスワードでログインできます）。';
    if (/rate limit|too many|over_email_send_rate_limit/i.test(msg) || err.status === 429) return '短時間にメールを送りすぎました。しばらく待ってからもう一度お試しください。';
    if (/Password should be|weak_password/i.test(msg)) return 'パスワードが短すぎるか、簡単すぎます。8文字以上にしてください。';
    if (/same password|different from the old/i.test(msg)) return '今のパスワードと同じです。別のパスワードにしてください。';
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(msg)) return 'ネットワークにつながっていません。通信状況を確認して、もう一度お試しください。';
    if (code === '23505') return '同じ名前がすでにあります。';
    if (code === '42P01' || /relation .* does not exist|schema cache/i.test(msg)) return 'データ用のテーブルが見つかりません。SQL【B】を実行済みか確認してください。';
    if (code === '42501' || /row-level security|permission denied/i.test(msg)) return '権限エラーです。いったんログアウトして、ログインし直してください。';
    if (/Bucket not found/i.test(msg)) return '画像の保存場所がまだ作られていません。SQL【C】を実行してください。';
    if (/JWT|session|not authenticated/i.test(msg)) return 'ログインの有効期限が切れました。ログインし直してください。';
    return 'エラーが発生しました：' + msg;
  };

  // ---------- 通知（トースト） ----------
  EB.toast = function (message, kind, ms) {
    kind = kind || 'info';
    ms = ms === undefined ? 2600 : ms;
    const host = document.getElementById('toasts');
    host.querySelectorAll('.toast').forEach(function (old) { old.remove(); }); // 通知は常に1つだけ
    const el = document.createElement('div');
    el.className = 'toast ' + kind;
    host.appendChild(el);
    let timer = null;
    const api = {
      update: function (msg, k) {
        el.className = 'toast show ' + (k || kind);
        el.innerHTML = (k === 'busy' || (!k && kind === 'busy') ? '<span class="spin"></span>' : (k === 'ok' || (!k && kind === 'ok') ? icon('check') : '')) + '<span>' + esc(msg) + '</span>';
      },
      close: function () {
        clearTimeout(timer);
        el.classList.remove('show');
        setTimeout(function () { el.remove(); }, 250);
      },
      autoClose: function (t) {
        clearTimeout(timer);
        timer = setTimeout(api.close, t);
      }
    };
    api.update(message, kind);
    requestAnimationFrame(function () { el.classList.add('show'); });
    if (ms) api.autoClose(ms);
    return api;
  };

  // 保存などの処理を「保存中… → 保存しました」で包む。失敗したら理由を表示。
  EB.save = async function (fn, opts) {
    opts = opts || {};
    const t = EB.toast(opts.label || '保存中…', 'busy', 0);
    try {
      const value = await fn();
      if (opts.quiet) t.close();
      else { t.update(opts.done || '保存しました', 'ok'); t.autoClose(1600); }
      return { ok: true, value: value };
    } catch (e) {
      console.error(e);
      t.update(EB.friendlyError(e), 'err');
      t.autoClose(6000);
      return { ok: false, error: e };
    }
  };

  // ---------- モーダル（ポップアップ） ----------
  EB.modalStack = [];
  EB.modal = function (opts) {
    const root = document.getElementById('modal-root');
    const back = document.createElement('div');
    back.className = 'backdrop';
    back.innerHTML =
      '<div class="modal ' + (opts.className || '') + '" role="dialog" aria-modal="true" aria-label="' + esc(opts.title || '') + '">' +
      '<div class="modal-head"><h2>' + esc(opts.title || '') + '</h2>' +
      '<button type="button" class="icon-btn" data-close aria-label="閉じる">' + icon('close') + '</button></div>' +
      '<div class="modal-body">' + opts.html + '</div></div>';
    root.appendChild(back);
    document.body.classList.add('modal-open');
    let closed = false;
    const ctl = {
      el: back.querySelector('.modal'),
      persistent: !!opts.persistent,
      close: function () {
        if (closed) return;
        closed = true;
        const i = EB.modalStack.indexOf(ctl);
        if (i > -1) EB.modalStack.splice(i, 1);
        back.classList.remove('in');
        back.classList.add('out');
        setTimeout(function () {
          back.remove();
          if (!EB.modalStack.length) document.body.classList.remove('modal-open');
        }, 200);
        if (opts.onClose) opts.onClose();
      }
    };
    EB.modalStack.push(ctl);
    back.addEventListener('click', function (ev) {
      if (ev.target.closest('[data-close]')) { ctl.close(); return; }
      if (ev.target === back && back._down && !ctl.persistent) ctl.close();
      back._down = false;
    });
    back.addEventListener('mousedown', function (ev) { back._down = ev.target === back; });
    requestAnimationFrame(function () { back.classList.add('in'); });
    if (opts.onMount) opts.onMount(ctl);
    const first = ctl.el.querySelector('input:not([type=hidden]):not([type=file]), textarea');
    if (first && opts.autofocus !== false && window.matchMedia('(hover: hover)').matches) setTimeout(function () { first.focus(); }, 60);
    return ctl;
  };
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Escape') return;
    const top = EB.modalStack[EB.modalStack.length - 1];
    if (top && !top.persistent) top.close();
  });

  // 「本当に削除しますか？」などの確認
  EB.confirm = function (o) {
    return new Promise(function (resolve) {
      let done = false;
      const finish = function (v) { if (done) return; done = true; resolve(v); m.close(); };
      const m = EB.modal({
        title: o.title || '確認',
        className: 'small',
        autofocus: false,
        html:
          '<p class="confirm-msg">' + esc(o.message || '') + '</p>' +
          '<div class="modal-actions"><button type="button" class="btn" data-no>キャンセル</button>' +
          '<button type="button" class="btn ' + (o.danger ? 'danger' : 'primary') + '" data-yes>' + esc(o.okLabel || 'OK') + '</button></div>',
        onClose: function () { if (!done) { done = true; resolve(false); } },
        onMount: function (ctl) {
          ctl.el.querySelector('[data-no]').addEventListener('click', function () { finish(false); });
          ctl.el.querySelector('[data-yes]').addEventListener('click', function () { finish(true); });
        }
      });
    });
  };

  // ---------- 並べ替えをなめらかに動かす（FLIP） ----------
  // renderFn() の前後で [data-flip] の位置を比べ、動いた分だけ滑らせる
  EB.flip = function (container, renderFn) {
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const first = new Map();
    if (!reduce) {
      container.querySelectorAll('[data-flip]').forEach(function (el) {
        first.set(el.dataset.flip, el.getBoundingClientRect());
      });
    }
    renderFn();
    if (reduce || !first.size) return;
    container.querySelectorAll('[data-flip]').forEach(function (el) {
      const old = first.get(el.dataset.flip);
      if (!old || !el.animate) return;
      const now = el.getBoundingClientRect();
      const dx = old.left - now.left;
      const dy = old.top - now.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      el.animate(
        [{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }],
        { duration: 280, easing: 'cubic-bezier(.2,.7,.2,1)' }
      );
    });
  };

  // ---------- 画像を縮小（容量節約。長辺1600px・JPEG） ----------
  EB.resizeImage = async function (file, maxDim, quality) {
    maxDim = maxDim || 1600;
    quality = quality || 0.82;
    const fail = function (m) { const e = new Error(m); e.userMessage = m; return e; };
    if (!file || !/^image\//.test(file.type)) throw fail('画像ファイルを選んでください。');
    let src;
    try {
      src = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (e) {
      src = await new Promise(function (res, rej) {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = function () { URL.revokeObjectURL(url); res(img); };
        img.onerror = function () { URL.revokeObjectURL(url); rej(fail('この形式の画像は読み込めませんでした（JPEG・PNG などをお使いください）。')); };
        img.src = url;
      });
    }
    const w = src.width || src.naturalWidth;
    const h = src.height || src.naturalHeight;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.drawImage(src, 0, 0, cw, ch);
    const blob = await new Promise(function (res) { canvas.toBlob(res, 'image/jpeg', quality); });
    if (!blob) throw fail('画像の変換に失敗しました。');
    return blob;
  };

  // ---------- ファイルのダウンロード ----------
  EB.download = function (filename, mime, content, withBom) {
    const parts = withBom ? ['﻿', content] : [content];
    const blob = new Blob(parts, { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };
})();
