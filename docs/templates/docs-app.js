// Build sidebar nav from section headings, with expandable subsections
(function () {
  var nav = document.getElementById('sidebar-nav');

  // Canonical heading-text normalizer: delegates to the shared
  // SearchHelpers.normalizeHeadingText so the sidebar labels, the search index
  // heading paths (SearchHelpers.buildIndexEntries), and the demote prefixes all
  // strip the leading section number + trailing anchor marker identically — the
  // demote prefix-match then can't drift away from the index heading paths. The
  // inline fallback only runs if search-helpers.js failed to load: search (and
  // therefore the demote pass) is then unavailable, so nothing can drift; it
  // just keeps the critical sidebar nav working instead of throwing.
  function cleanHeading(el) {
    var s = el && el.textContent != null ? el.textContent : '';
    return (typeof SearchHelpers !== 'undefined' && SearchHelpers.normalizeHeadingText)
      ? SearchHelpers.normalizeHeadingText(s)
      : String(s).replace(/\s+/g, ' ').trim().replace(/^[\d.]+\s+/, '').replace(/\s*#+\s*$/, '').trim();
  }

  // Collect top-level sections (h1 with single-number data-number)
  var sections = document.querySelectorAll('#main-content h1[data-number]');
  var sectionItems = []; // {li, id, subIds}

  sections.forEach(function (h) {
    if (!h.id) return;
    var num = h.getAttribute('data-number');
    if (num.indexOf('.') !== -1) return;

    var li = document.createElement('li');
    var a = document.createElement('a');
    a.className = 'fp-nav-item';
    a.textContent = cleanHeading(h);
    a.href = '#' + h.id;
    li.appendChild(a);

    // Find subsections (h2 with data-number starting with this section's number + ".")
    var prefix = num + '.';
    var subHeadings = document.querySelectorAll('#main-content h2[data-number]');
    var subUl = null;
    var subIds = [];
    var subLinks = [];
    subHeadings.forEach(function (sh) {
      var snum = sh.getAttribute('data-number');
      if (!sh.id || !snum || !snum.startsWith(prefix)) return;
      // Only direct children (e.g. "2.1" not "2.1.1")
      var rest = snum.slice(prefix.length);
      if (rest.indexOf('.') !== -1) return;
      if (!subUl) {
        subUl = document.createElement('ul');
        subUl.className = 'sidebar-subsections';
      }
      var sli = document.createElement('li');
      var sa = document.createElement('a');
      sa.className = 'fp-nav-item';
      sa.textContent = cleanHeading(sh);
      sa.href = '#' + sh.id;
      sli.appendChild(sa);
      subUl.appendChild(sli);
      subIds.push(sh.id);
      subLinks.push({ id: sh.id, link: sa });
    });
    if (subUl) li.appendChild(subUl);

    nav.appendChild(li);
    sectionItems.push({ li: li, id: h.id, subIds: subIds, link: a, subLinks: subLinks });
  });

  // Cache element refs once — no getElementById on every scroll tick
  var allEls = [];
  sectionItems.forEach(function (s) {
    var el = document.getElementById(s.id);
    if (el) allEls.push({ id: s.id, el: el });
    s.subIds.forEach(function (sid) {
      var subEl = document.getElementById(sid);
      if (subEl) allEls.push({ id: sid, el: subEl });
    });
  });

  // Scroll spy via IntersectionObserver. rootMargin '-80px 0px 0px 0px'
  // shifts the trigger line 80px below the viewport top: a heading is in
  // `passed` once its top has crossed above that line. The observer is the
  // trigger; `passed` is rebuilt from live positions on each callback (see
  // below). Avoids polling on every scroll tick (layout thrash on long
  // docs) and adapts automatically to resize, font load, theme change,
  // sidebar collapse.
  var passed = new Set();
  var lastActive = '';

  function applyActive(current) {
    var changed = current && current !== lastActive;
    if (changed) {
      // Only replace a hash written by the scroll spy. A search or a deep
      // link can point at a definition between two observed headings.
      if (!location.hash || (history.state && history.state.scrollSpy)) {
        history.replaceState({ scrollSpy: true }, '', '#' + current);
      }
      lastActive = current;
    }

    sectionItems.forEach(function (s) {
      var isActive = current === s.id || s.subIds.indexOf(current) !== -1;

      s.li.classList.toggle('expanded', isActive);

      s.link.classList.toggle('active', isActive);
      if (isActive) {
        s.link.setAttribute('aria-current', 'location');
        if (changed) s.link.scrollIntoView({ block: 'nearest' });
      } else { s.link.removeAttribute('aria-current'); }

      for (var k = 0; k < s.subLinks.length; k++) {
        var sl = s.subLinks[k];
        var subActive = sl.id === current;
        sl.link.classList.toggle('active', subActive);
        if (subActive) { sl.link.setAttribute('aria-current', 'location'); }
        else { sl.link.removeAttribute('aria-current'); }
      }
    });
  }

  function recomputeActive() {
    var current = '';
    for (var i = 0; i < allEls.length; i++) {
      if (passed.has(allEls[i].id)) current = allEls[i].id;
    }
    applyActive(current);
  }

  var io = new IntersectionObserver(function () {
    // Rebuild `passed` from each heading's current position rather than
    // patching the fired entries. An anchor-jump (clicking a sidebar
    // link) moves scroll discontinuously: headings that leap from below
    // the viewport to above it never cross a threshold, so IO fires no
    // entry for them and incremental updates desync. A jump always pushes
    // previously-visible content out of view, firing at least one entry,
    // so this full resync runs. Layout reads happen only on crossing
    // events (rare), not every scroll tick.
    passed.clear();
    for (var i = 0; i < allEls.length; i++) {
      if (allEls[i].el.getBoundingClientRect().top < 80) passed.add(allEls[i].id);
    }
    recomputeActive();
  }, { rootMargin: '-80px 0px 0px 0px', threshold: [0, 1] });

  allEls.forEach(function (item) { io.observe(item.el); });

  // Sidebar toggle (mobile hamburger / wide-screen reopen)
  var toggle = document.getElementById('sidebar-toggle');
  var sidebar = document.getElementById('sidebar');
  var collapseBtn = document.getElementById('sidebar-collapse');
  var backdrop = document.getElementById('sidebar-backdrop');
  var mobileMediaQuery = window.matchMedia('(max-width: 60em)');
  toggle.setAttribute('aria-controls', 'sidebar');
  toggle.setAttribute('aria-expanded', 'false');

  function updateSidebarInert() {
    var narrow = mobileMediaQuery.matches;
    var hidden = narrow
      ? !sidebar.classList.contains('open')
      : document.body.classList.contains('sidebar-hidden');
    if (hidden) { sidebar.setAttribute('inert', ''); }
    else { sidebar.removeAttribute('inert'); }
  }

  function saveSidebarState(hidden) {
    try {
      if (hidden) { localStorage.setItem('sidebar-hidden', '1'); }
      else { localStorage.removeItem('sidebar-hidden'); }
    } catch (e) { }
  }

  // Mobile: toggle open/close; Wide: always opens (collapse btn handles closing)
  toggle.addEventListener('click', function () {
    if (mobileMediaQuery.matches) {
      var isOpen = sidebar.classList.toggle('open');
      toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    } else {
      document.body.classList.remove('sidebar-hidden');
      toggle.setAttribute('aria-expanded', 'true');
      saveSidebarState(false);
    }
    updateSidebarInert();
  });

  // Wide-screen collapse button (lives inside sidebar)
  collapseBtn.addEventListener('click', function () {
    document.body.classList.add('sidebar-hidden');
    toggle.setAttribute('aria-expanded', 'false');
    collapseBtn.setAttribute('aria-expanded', 'false');
    saveSidebarState(true);
    updateSidebarInert();
  });

  function closeMobileSidebar() {
    sidebar.classList.remove('open');
    toggle.setAttribute('aria-expanded', 'false');
    updateSidebarInert();
  }
  backdrop.addEventListener('click', closeMobileSidebar);

  // Only close on actual link clicks — keeps future expand carets / disclosure
  // controls inside the nav from inadvertently dismissing the mobile sidebar.
  nav.addEventListener('click', function (e) {
    if (!e.target.closest('a')) return;
    closeMobileSidebar();
  });
  mobileMediaQuery.addEventListener('change', function (e) {
    if (e.matches) {
      document.body.classList.remove('sidebar-hidden');
      toggle.setAttribute('aria-expanded', sidebar.classList.contains('open') ? 'true' : 'false');
    } else {
      sidebar.classList.remove('open');
      toggle.setAttribute('aria-expanded', document.body.classList.contains('sidebar-hidden') ? 'false' : 'true');
    }
    updateSidebarInert();
  });

  // Restore persisted sidebar collapse (wide screen only)
  try {
    if (!mobileMediaQuery.matches && localStorage.getItem('sidebar-hidden') === '1') {
      document.body.classList.add('sidebar-hidden');
      toggle.setAttribute('aria-expanded', 'false');
      collapseBtn.setAttribute('aria-expanded', 'false');
    }
  } catch (e) { }

  updateSidebarInert();

  // Full-text search. Index content blocks once on load; open a centred
  // dialog on demand so the main nav is never displaced.
  var searchTrigger = document.getElementById('sidebar-search-trigger');
  var searchDialog = document.getElementById('search-dialog');
  var searchInput = document.getElementById('search-dialog-input');
  var resultsList = document.getElementById('search-dialog-results');
  var emptyMsg = document.getElementById('search-dialog-empty');
  var searchStatus = document.getElementById('search-dialog-status');

  var shortcutHint = document.getElementById('search-shortcut-hint');
  if (shortcutHint) {
    shortcutHint.textContent = /Mac|iPhone|iPad|iPod/.test(navigator.platform) ? '⌘K' : 'Ctrl+K';
  }

  if (searchTrigger && searchDialog && searchInput && resultsList) {
    var BLOCK_SEL = 'p, li, pre, blockquote, tr, dt, dd, figcaption, h1, h2, h3, h4, h5, h6';
    var HEAD_SEL = ' H1 H2 H3 H4 H5 H6 ';

    // KaTeX includes MathML, TeX source and display text for the same formula.
    // Read one copy, leaving the accessible document intact.
    function searchText(el) {
      if (el.querySelector('.katex')) {
        el = el.cloneNode(true);
        el.querySelectorAll('.katex-mathml').forEach(function (math) { math.remove(); });
      }
      return el.textContent.replace(/\u200b/g, '').replace(/\s+/g, ' ').trim();
    }

    function tableText(row) {
      var cells = Array.from(row.cells, searchText);
      // Implementation mappings can give the same name in every column.
      if (new Set(cells).size === 1) {
        return cells[0] + ' · ' + Array.from(row.closest('table').rows[0].cells, searchText).join(', ');
      }
      return cells.join(' · ');
    }

    var contentEl = document.getElementById('main-content');
    var syntheticIdCounter = 0;
    var blockEls = [];
    var blocks = [];
    [].forEach.call(contentEl ? contentEl.querySelectorAll(BLOCK_SEL) : [], function (el) {
      if (el.closest('#full-toc, thead') || (el.tagName !== 'TR' && el.closest('table'))) return;
      var isHeading = HEAD_SEL.indexOf(' ' + el.tagName + ' ') !== -1;
      var isTable = el.tagName === 'TR';
      if (!isHeading && !isTable && el.querySelector(BLOCK_SEL)) return;
      var text = isTable ? tableText(el)
        : el.tagName === 'PRE' ? el.textContent.trim() : searchText(el);
      if (!text) return;
      // Guarantee every indexed block has its own anchor so result hrefs are
      // always valid and the URL hash matches the scrolled element.
      if (!el.id) { el.id = 'search-anchor-' + (++syntheticIdCounter); }
      blockEls.push(el);
      blocks.push({
        id: el.id,
        text: text,
        isHeading: isHeading,
        number: el.dataset.number,
        level: isHeading ? parseInt(el.tagName.slice(1), 10) : 0,
        isTable: isTable
      });
    });
    // If search-helpers.js failed to load, leave the index empty — runSearch's
    // guard then surfaces "Search unavailable" instead of throwing at init.
    var index = (typeof SearchHelpers !== 'undefined' && SearchHelpers.buildIndexEntries)
      ? SearchHelpers.buildIndexEntries(blocks) : [];
    // Attach live DOM nodes to the pure index entries (guarded zip — a length
    // mismatch returns [] so search degrades to "unavailable", never misaligns).
    index = (typeof SearchHelpers !== 'undefined' && SearchHelpers.attachElements)
      ? SearchHelpers.attachElements(index, blockEls) : [];

    // Link spelling is authoritative (e.g. ChiSquared links to #chisq).
    // Resolve the links in a second pass because a definition may precede its table.
    var references = new Map();
    var definitions = [];
    var tableDefinitions = [];
    index.forEach(function (entry) {
      var el = entry.el;
      if (el.tagName !== 'PRE') {
        entry.symbols = Array.from(el.querySelectorAll('code'), function (code) { return code.textContent; })
          .join(' ').split(/\s+/)
          .filter(function (s) { return /^[^\p{L}\p{N}_\s]+$/u.test(s); });
      }
      if (!entry.isTable) return;
      var cells = el.cells;
      var header = el.closest('table').rows[0].cells;
      var kind = header[0].textContent.trim().toLowerCase();
      var link = cells[0].querySelector('a[href^="#"]');
      if (link) {
        var name = link.textContent.trim();
        if (link.querySelector('code') && /^[a-z_]\w*$/i.test(name)) {
          entry.referenceId = link.hash.slice(1);
          references.set(entry.referenceId, { name: name, kind: kind });
        }
      } else if (cells.length >= 3 && (kind === 'function' || kind === 'construct' || kind === 'name')) {
        // Some built-ins (e.g. sum) only have a reference row. Link to the
        // enclosing section and highlight the precise row in this document.
        cells[0].querySelectorAll('code').forEach(function (code) {
          var name = code.textContent;
          if (!/^[a-z_]\w*$/i.test(name)) return;
          var args = header[1].textContent.trim() === 'Arguments' ? '(' + searchText(cells[1]) + ')' : '';
          tableDefinitions.push(Object.assign({}, entry, {
            name: name, kind: kind, signature: name + args, text: searchText(cells[2]),
            targetId: entry.sectionId, blockId: entry.targetId
          }));
        });
      }
    });
    index.forEach(function (entry) {
      if (entry.isTable || entry.el.tagName === 'PRE') return;
      entry.el.querySelectorAll('span[id]:empty').forEach(function (anchor) {
        var ref = references.get(anchor.id);
        var name = ref ? ref.name : anchor.id;
        var code = Array.from(entry.el.querySelectorAll('code')).find(function (c) {
          return c.textContent.split('(')[0] === name;
        });
        if (!code && ref) code = entry.el.querySelector('code');
        if (!code) return;
        var signature = searchText(code);
        var description = entry.text.slice(entry.text.indexOf(signature) + signature.length)
          .replace(/^\s*\/ .*? — /, '').replace(/^[\s—]+/, '');
        definitions.push(Object.assign({}, entry, {
          name: name, kind: ref && ref.kind, signature: signature, text: description,
          targetId: anchor.id, blockId: entry.targetId
        }));
      });
    });
    var defined = new Set(definitions.map(function (def) { return def.name; }));
    tableDefinitions.forEach(function (def) {
      if (!defined.has(def.name)) definitions.push(def);
    });

    var fuseSearch = null;
    var fuseNames = null;
    function getFuse() {
      if (!fuseSearch) {
        fuseSearch = new Fuse(index, SearchHelpers.searchFuseOptions);
        fuseNames = new Fuse(definitions, { keys: ['name'], includeScore: true, threshold: 0.35 });
      }
      return fuseSearch;
    }

    // Heading-path prefixes (lowercased) whose prose is demoted so deeper
    // reference sections outrank frontmatter/overview. The document title
    // catches the abstract; the tour chapter is intentionally redundant with
    // the reference sections. Both prefixes are derived from live headings via
    // cleanHeading (the same normalizer the index uses), so the prefix-match
    // can't drift from the heading paths in SearchHelpers.buildIndexEntries.
    var demoteHeadings = [];
    var docTitleEl = document.querySelector('#main-content .title');
    if (docTitleEl) { demoteHeadings.push(cleanHeading(docTitleEl).toLowerCase()); }
    // Key the overview-chapter demotion off its STABLE anchor id (`sec:overview`,
    // a hand-placed cross-reference target that html-anchors.lua hoists onto the
    // heading) rather than the display string "language overview", so renaming
    // the chapter can't silently stop the demotion. closest() returns the
    // heading itself when the id is on it, or its nearest ancestor heading.
    var overviewEl = document.getElementById('sec:overview');
    var overviewHeading = overviewEl && overviewEl.closest('h1, h2, h3, h4, h5, h6');
    if (overviewHeading) { demoteHeadings.push(cleanHeading(overviewHeading).toLowerCase()); }

    // A code block (especially the grammar) may span several screens. Bring
    // the matching line into view without changing the source or its markup.
    function revealCode(block, query) {
      var pattern = SearchHelpers.snippetRegexes(query, [query])[0];
      var walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        var node = walker.currentNode;
        var start = node.data.search(pattern);
        if (start < 0) continue;
        var range = document.createRange();
        range.setStart(node, start);
        range.setEnd(node, start + query.length);
        var hit = range.getBoundingClientRect();
        var box = block.getBoundingClientRect();
        if (box.height > window.innerHeight / 2) window.scrollBy(0, hit.top - window.innerHeight / 2);
        if (hit.left < box.left || hit.right > box.right) block.scrollLeft += hit.left - box.left - 16;
        break;
      }
    }

    var pulseTimer = null;
    function jumpTo(entry, query) {
      if (mobileMediaQuery.matches) closeMobileSidebar();
      // Capture the previous reading position before moving the viewport.
      history.pushState(null, '', '#' + entry.targetId);
      entry.el.setAttribute('tabindex', '-1');
      entry.el.focus({ preventScroll: true });
      entry.el.scrollIntoView({ block: entry.isHeading ? 'start' : 'center' });
      if (entry.el.tagName === 'PRE') revealCode(entry.el, query);
      if (pulseTimer !== null) { clearTimeout(pulseTimer); }
      document.querySelectorAll('.search-hit').forEach(function (e) {
        e.classList.remove('search-hit');
      });
      entry.el.classList.add('search-hit');
      pulseTimer = setTimeout(function () {
        entry.el.classList.remove('search-hit');
        pulseTimer = null;
      }, 1600);
    }

    function renderResult(entry, q, terms) {
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = '#' + entry.targetId;
      a.className = 'fp-nav-item search-result';
      function line(className, content) {
        var span = document.createElement('span');
        span.className = className;
        span.innerHTML = SearchHelpers.buildSnippet(content, q, undefined, terms);
        a.appendChild(span);
      }
      if (entry.signature || entry.isHeading) {
        line('search-result-snippet is-heading', entry.signature || entry.text);
      }
      if (!entry.isHeading && entry.text) {
        var description = entry.signature ? entry.text.split(/(?<=\.)\s+(?=[A-Z])/)[0] : entry.text;
        line('search-result-snippet', description);
      }
      var path = entry.heading.split(' - ');
      if (entry.isHeading) path.pop();
      var context = [entry.number && '§' + entry.number, path.pop()].filter(Boolean);
      if (context.length) {
        var h = document.createElement('span');
        h.className = 'search-result-heading';
        h.textContent = context.join(' · ');
        a.appendChild(h);
      }
      a.addEventListener('click', function (ev) {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
        ev.preventDefault();
        searchDialog.close();
        jumpTo(entry, q);
      });
      li.appendChild(a);
      return li;
    }

    function runSearch() {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
      var q = searchInput.value.trim();
      resultsList.innerHTML = '';
      if (emptyMsg) { emptyMsg.hidden = true; }
      if (searchStatus) { searchStatus.textContent = ''; }
      if (!q) { return; }

      // Defense-in-depth: if search-helpers.js or fuse.min.js failed to load,
      // surface a notice instead of throwing a ReferenceError on every keystroke.
      if (typeof SearchHelpers === 'undefined' || typeof Fuse === 'undefined') {
        if (searchStatus) { searchStatus.textContent = 'Search unavailable'; }
        return;
      }

      var groups = SearchHelpers.searchGroups({
        rawQuery: q,
        fuse: getFuse(),
        fuseNames: fuseNames,
        index: index,
        definitions: definitions,
        demoteHeadings: demoteHeadings
      });

      var terms = SearchHelpers.snippetRegexes(q);
      var frag = document.createDocumentFragment();
      var n = 0;
      Object.keys(groups).forEach(function (label) {
        var entries = groups[label];
        if (!entries.length) return;
        n += entries.length;
        var li = document.createElement('li');
        var title = document.createElement('span');
        title.className = 'search-result-heading';
        title.textContent = label;
        li.appendChild(title);
        var list = document.createElement('ul');
        list.setAttribute('aria-label', label);
        entries.forEach(function (entry) { list.appendChild(renderResult(entry, q, terms)); });
        li.appendChild(list);
        frag.appendChild(li);
      });
      resultsList.appendChild(frag);
      resultsList.scrollTop = 0;
      if (emptyMsg) { emptyMsg.hidden = n > 0; }
      if (searchStatus) {
        searchStatus.textContent = n === 0 ? 'No matches' : n + ' result' + (n === 1 ? '' : 's');
      }
    }

    var searchDebounceTimer = null;
    function debouncedSearch() {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(runSearch, 120);
    }

    function openSearch() {
      searchDialog.showModal();
      searchInput.focus();
      searchInput.select();
      // Build the Fuse index now (behind the dialog-open) so the first query
      // doesn't pay the ~2-3k-entry build cost on the main thread.
      if (typeof SearchHelpers !== 'undefined' && typeof Fuse !== 'undefined') { getFuse(); }
    }

    searchTrigger.addEventListener('click', openSearch);

    // Cmd/Ctrl+K or '/' opens search from anywhere on the page.
    document.addEventListener('keydown', function (e) {
      if (searchDialog.open) return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        openSearch();
        return;
      }
      var tag = document.activeElement ? document.activeElement.tagName : '';
      var editable = document.activeElement && document.activeElement.isContentEditable;
      if (e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !editable) {
        e.preventDefault();
        openSearch();
      }
    });

    // Arrow-key navigation: Down from input enters results; Up/Down in results;
    // Up on first result returns focus to input.
    searchInput.addEventListener('keydown', function (e) {
      // The native search field would consume Escape and erase the query.
      if (!e.isComposing && e.key === 'Escape') {
        e.preventDefault();
        searchDialog.close();
        return;
      }
      if (!e.isComposing && (e.key === 'ArrowDown' || e.key === 'Enter')) {
        if (searchDebounceTimer !== null) runSearch();
        var first = resultsList.querySelector('a.search-result');
        if (!first) return;
        e.preventDefault();
        if (e.key === 'Enter') first.click();
        else first.focus();
      }
    });

    resultsList.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      var items = resultsList.querySelectorAll('a.search-result');
      var idx = [].indexOf.call(items, document.activeElement);
      if (e.key === 'ArrowDown') {
        if (idx < items.length - 1) { items[idx + 1].focus(); }
      } else {
        if (idx > 0) { items[idx - 1].focus(); } else { searchInput.focus(); }
      }
    });

    // Close when clicking the backdrop (click lands on the dialog element
    // itself, not any of its children).
    searchDialog.addEventListener('click', function (e) {
      if (e.target === searchDialog) { searchDialog.close(); }
    });

    searchInput.addEventListener('input', debouncedSearch);
  }

})();

// Copy buttons for code blocks (div.sourceCode and plain pre blocks)
(function () {
  if (!navigator.clipboard) return;

  function addCopyButton(block, getTextFn) {
    var wrapper = document.createElement('div');
    wrapper.className = 'code-wrapper';
    block.parentNode.insertBefore(wrapper, block);
    wrapper.appendChild(block);
    var btn = document.createElement('button');
    btn.className = 'copy-btn';
    btn.setAttribute('aria-label', 'Copy code to clipboard');
    btn.setAttribute('aria-live', 'polite');
    btn.textContent = 'Copy';
    wrapper.appendChild(btn);
    var resetTimer = null;
    function flash(text) {
      btn.textContent = text;
      if (resetTimer !== null) { clearTimeout(resetTimer); }
      resetTimer = setTimeout(function () {
        btn.textContent = 'Copy';
        resetTimer = null;
      }, 1500);
    }
    btn.addEventListener('click', function () {
      navigator.clipboard.writeText(getTextFn()).then(
        function () { flash('Copied!'); },
        function () { flash('Failed'); }
      );
    });
  }

  document.querySelectorAll('div.sourceCode').forEach(function (block) {
    addCopyButton(block, function () {
      var pre = block.querySelector('pre');
      return pre ? pre.innerText : '';
    });
  });

  // Plain pre blocks not already wrapped by div.sourceCode
  document.querySelectorAll('pre').forEach(function (block) {
    if (block.closest('div.sourceCode')) return;
    addCopyButton(block, function () { return block.innerText; });
  });
})();

// Heading anchor links (#)
(function () {
  document.querySelectorAll('#main-content h1[id], #main-content h2[id], #main-content h3[id], #main-content h4[id], #main-content h5[id], #main-content h6[id]').forEach(function (h) {
    var a = h.querySelector('.heading-anchor') || document.createElement('a');
    a.className = 'heading-anchor';
    a.href = '#' + h.id;
    a.setAttribute('aria-label', 'Copy section link');
    a.title = 'Copy section link';
    a.textContent = '#';
    if (!a.parentNode) h.appendChild(a);
    a.addEventListener('click', function (event) {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !navigator.clipboard) return;
      event.preventDefault();
      navigator.clipboard.writeText(a.href).then(function () {
        document.getElementById('section-link-status').textContent = 'Section link copied';
        a.title = 'Copied';
        a.textContent = '✓';
        setTimeout(function () {
          a.title = 'Copy section link';
          a.textContent = '#';
          document.getElementById('section-link-status').textContent = '';
        }, 1500);
      }, function () { location.hash = a.hash; });
    });
  });
})();

// Wrap tables for horizontal scroll on narrow viewports
(function () {
  document.querySelectorAll('#main-content table').forEach(function (table) {
    table.classList.add('fp-table');
    var wrapper = document.createElement('div');
    wrapper.className = 'table-wrapper';
    table.parentNode.insertBefore(wrapper, table);
    wrapper.appendChild(table);
  });
})();

// Footnote hover tooltips
(function () {
  var tip = document.createElement('div');
  tip.className = 'footnote-tooltip';
  tip.setAttribute('role', 'tooltip');
  tip.id = 'fn-tooltip';
  document.body.appendChild(tip);

  var activeFn = null;
  var tipW = 0, tipH = 0;

  function hide() { tip.style.display = 'none'; activeFn = null; }

  function showTip(text) {
    tip.textContent = text;
    tip.style.display = 'block';
    tip.style.left = '0'; tip.style.top = '0';
    tipW = tip.offsetWidth; tipH = tip.offsetHeight; // read once after display:block
  }

  function place(x, y) {
    if (x + tipW + 16 > window.innerWidth) x = x - tipW - 12;
    if (y + tipH + 16 > window.innerHeight) y = y - tipH - 8;
    tip.style.left = Math.max(4, x) + 'px';
    tip.style.top = Math.max(4, y) + 'px';
  }

  document.querySelectorAll('a.footnote-ref').forEach(function (ref) {
    var href = ref.getAttribute('href');
    if (!href) return;
    ref.setAttribute('aria-describedby', 'fn-tooltip');

    // Defer cloning the footnote node until first interaction. Long docs
    // can have hundreds of footnotes — eager cloning wastes memory for
    // refs that are never hovered.
    var cachedText = null;
    function getText() {
      if (cachedText !== null) return cachedText;
      var fn = document.getElementById(href.replace(/^#/, ''));
      if (!fn) return (cachedText = '');
      var clone = fn.cloneNode(true);
      var back = clone.querySelector('.footnote-back');
      if (back) back.parentNode.removeChild(back);
      cachedText = clone.textContent.trim();
      return cachedText;
    }

    ref.addEventListener('mouseenter', function (e) {
      var t = getText();
      if (!t) return;
      activeFn = ref;
      showTip(t);
      place(e.clientX + 14, e.clientY + 14);
    });
    ref.addEventListener('mousemove', function (e) {
      if (activeFn === ref) place(e.clientX + 14, e.clientY + 14);
    });
    ref.addEventListener('mouseleave', hide);
    ref.addEventListener('focus', function () {
      var t = getText();
      if (!t) return;
      activeFn = ref;
      showTip(t);
      var r = ref.getBoundingClientRect();
      place(r.left, r.bottom + 6);
    });
    ref.addEventListener('blur', hide);
  });
})();
