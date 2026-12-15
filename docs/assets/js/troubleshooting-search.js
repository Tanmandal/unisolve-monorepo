/*
 * Troubleshooting page search.
 *
 * Filters the rows of every table on the page as you type, so people can paste the error
 * they see and jump straight to the matching row. Needs a <div id="ts-search"></div> in the
 * page. No dependencies, nothing is sent anywhere: everything runs in the browser.
 *
 * How matching works:
 *  - The query is split into words. Words that appear nowhere on the page (a username, a
 *    handle, a number of your own) are ignored, so a whole pasted message still works.
 *  - Rare words count for more than common ones, so an error name like
 *    "AuthenticationError" outweighs words such as "the" or "failed".
 *  - A word can also match the section heading a row sits under (for example the platform
 *    name), at half weight.
 *  - Only the best matches are shown, not everything that shares one word with the query.
 */
(function () {
  'use strict';

  var mount = document.getElementById('ts-search');
  if (!mount || !mount.parentNode) return;
  var container = mount.parentNode;

  var ISSUES_URL = 'https://github.com/sinster23/unisolve-monorepo/issues';

  // ---- Interface ---------------------------------------------------------------------
  var style = document.createElement('style');
  style.textContent = [
    '.ts-search{margin:1.5rem 0}',
    '.ts-label{display:block;font-weight:600;margin-bottom:.4rem}',
    '.ts-input{box-sizing:border-box;width:100%;padding:.7rem .9rem;font:inherit;color:inherit;',
    'background:transparent;border:2px solid rgba(128,128,128,.55);border-radius:6px}',
    '.ts-input:focus{outline:none;border-color:currentColor}',
    '.ts-status{margin:.6rem 0 0;min-height:1.5em}',
    '.ts-hidden{display:none !important}'
  ].join('');
  document.head.appendChild(style);

  mount.className = 'ts-search';
  mount.setAttribute('role', 'search');
  mount.innerHTML =
    '<label class="ts-label" for="ts-input">Find your error</label>' +
    '<input id="ts-input" class="ts-input" type="search" autocomplete="off" spellcheck="false"' +
    ' placeholder="Paste the message you see, or type a few words">' +
    '<p id="ts-status" class="ts-status" aria-live="polite"></p>';
  var input = mount.querySelector('#ts-input');
  var status = mount.querySelector('#ts-status');

  // ---- Index the page ----------------------------------------------------------------
  function norm(text) {
    return String(text)
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  var HEADING = /^H[2-6]$/;
  var CONTENT = /^(P|UL|OL|PRE|BLOCKQUOTE|DIV|TABLE)$/;
  var items = []; // page blocks, in order
  var rows = []; // every searchable table row
  var h2 = '';
  var h3 = '';

  Array.prototype.slice.call(container.children).forEach(function (el) {
    if (el === mount || el.contains(mount)) return;
    var tag = el.tagName;

    if (HEADING.test(tag)) {
      var level = Number(tag.charAt(1));
      var heading = el.textContent.replace(/\s+/g, ' ').trim();
      if (level === 2) { h2 = heading; h3 = ''; }
      else if (level === 3) { h3 = heading; }
      items.push({ el: el, type: 'heading', level: level });
      return;
    }

    var table = tag === 'TABLE'
      ? el
      : el.classList.contains('table-wrapper') ? el.querySelector('table') : null;
    if (table) {
      var tableRows = Array.prototype.slice.call(table.querySelectorAll('tbody tr')).map(function (tr) {
        var own = norm(tr.textContent);
        var row = { el: tr, text: own, full: own + ' ' + norm(h3 + ' ' + h2), score: 0, show: false };
        rows.push(row);
        return row;
      });
      items.push({ el: el, type: 'table', rows: tableRows, visible: true });
      return;
    }

    if (CONTENT.test(tag)) items.push({ el: el, type: 'other' });
  });

  if (!rows.length) {
    mount.style.display = 'none';
    return;
  }

  // ---- Search ------------------------------------------------------------------------
  // Everyday wording that does not appear in the messages themselves.
  function expand(query) {
    return query
      .replace(/\btime-?\s?out\b/gi, 'timed out')
      .replace(/\brate[-\s]?limit(ed|ing)?\b/gi, 'rate limit')
      .replace(/\blog in\b/gi, 'login')
      .replace(/\b(2fa|mfa|two[-\s]?factor)\b/gi, 'two step verification');
  }

  function tokensOf(query) {
    var seen = {};
    var out = [];
    norm(expand(query)).split(' ').forEach(function (word) {
      if (word.length >= 2 && !seen[word]) {
        seen[word] = true;
        out.push(word);
      }
    });
    return out;
  }

  function setHidden(el, hidden) {
    el.classList.toggle('ts-hidden', hidden);
  }

  function showAll() {
    items.forEach(function (item) { setHidden(item.el, false); });
    rows.forEach(function (row) { setHidden(row.el, false); });
  }

  function hideAll() {
    items.forEach(function (item) { setHidden(item.el, true); });
  }

  function showNone(query) {
    hideAll();
    status.textContent =
      'No match for \u201C' + query.trim() + '\u201D. Try fewer words, the platform name, or the ' +
      'error name (such as AuthenticationError). If it is not on this page, ';
    var link = document.createElement('a');
    link.href = ISSUES_URL;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'open an issue';
    status.appendChild(link);
    status.appendChild(document.createTextNode(
      ' and include the line from your terminal (remove any passwords or tokens first).'
    ));
  }

  function run() {
    var query = input.value;
    if (!query.trim()) {
      showAll();
      status.textContent = '';
      return;
    }

    var tokens = tokensOf(query);
    if (!tokens.length) {
      showAll();
      status.textContent = 'Keep typing\u2026';
      return;
    }

    // Weight each word by how rare it is across the page. A word found nowhere has no weight.
    var weights = tokens.map(function (token) {
      var df = rows.filter(function (row) { return row.full.indexOf(token) !== -1; }).length;
      return df ? Math.log(1 + rows.length / df) : 0;
    });
    var total = weights.reduce(function (a, b) { return a + b; }, 0);
    if (!total) {
      showNone(query);
      return;
    }

    var best = 0;
    rows.forEach(function (row) {
      var score = 0;
      tokens.forEach(function (token, i) {
        if (!weights[i]) return;
        if (row.text.indexOf(token) !== -1) score += weights[i];
        else if (row.full.indexOf(token) !== -1) score += weights[i] * 0.5;
      });
      row.score = score / total;
      if (row.score > best) best = row.score;
    });
    if (best <= 0) {
      showNone(query);
      return;
    }

    var cutoff = Math.max(0.3, best * 0.75);
    var shown = 0;
    rows.forEach(function (row) {
      row.show = row.score >= cutoff;
      setHidden(row.el, !row.show);
      if (row.show) shown += 1;
    });

    items.forEach(function (item) {
      if (item.type === 'other') setHidden(item.el, true);
      if (item.type === 'table') {
        item.visible = item.rows.some(function (row) { return row.show; });
        setHidden(item.el, !item.visible);
      }
    });

    // A heading stays visible only while something under it matched.
    items.forEach(function (item, i) {
      if (item.type !== 'heading') return;
      var visible = false;
      for (var j = i + 1; j < items.length; j += 1) {
        var next = items[j];
        if (next.type === 'heading' && next.level <= item.level) break;
        if (next.type === 'table' && next.visible) { visible = true; break; }
      }
      setHidden(item.el, !visible);
    });

    status.textContent = shown + (shown === 1 ? ' match' : ' matches') +
      ' on this page. Clear the box to see everything again.';
  }

  input.addEventListener('input', run);
  input.addEventListener('search', run);
  input.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      input.value = '';
      run();
    }
  });
})();
