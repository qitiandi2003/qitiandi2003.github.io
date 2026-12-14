(() => {
  'use strict';

  function setupSearch() {
    const dialog = document.getElementById('search-dialog');
    const input = document.getElementById('search-input');
    const results = document.getElementById('search-results');
    const status = document.getElementById('search-status');
    if (!dialog || !input || !results || !status) return;

    const suggestions = document.getElementById('search-suggestions');
    const more = dialog.querySelector('[data-more-search]');
    const clear = dialog.querySelector('[data-clear-search]');
    const retry = dialog.querySelector('[data-retry-search]');
    const body = dialog.querySelector('.search-body');
    const base = document.documentElement.dataset.base || './';
    const normalize = value => value.normalize('NFKC').toLowerCase()
      .replace(/\bros\s*2\b/gu, 'ros2').replace(/\bc\+\+/gu, 'cplusplus');
    let opener;
    let visibleCount = 6;
    let indexState = 'idle';
    let entries = [];
    let pendingEnter;

    function searchField(value) {
      const text = normalize(value);
      return {text, words: text.match(/[\p{Script=Latin}\p{N}]+/gu) || []};
    }

    function finishIndex() {
      if (Array.isArray(window.QI_ARTICLES)) {
        entries = window.QI_ARTICLES.map(article => {
          const fields = [article.title, article.topic, article.slug, article.keywords, article.summary].map(searchField);
          const headings = (article.headings || []).map(searchField);
          return {article, fields, headings};
        });
        indexState = 'ready';
      } else {
        indexState = 'error';
      }
      if (dialog.open) {
        renderResults();
        if (pendingEnter === input.value && document.activeElement === input && !document.hidden) {
          results.querySelector('a')?.click();
        }
      }
      pendingEnter = undefined;
    }

    function loadIndex() {
      if (indexState === 'ready' || indexState === 'loading') return;
      if (Array.isArray(window.QI_ARTICLES)) {
        finishIndex();
        return;
      }
      indexState = 'loading';
      const script = document.createElement('script');
      script.async = true;
      script.src = dialog.dataset.indexSrc || base + 'assets/search-index.js';
      script.onload = script.onerror = () => {
        script.remove();
        finishIndex();
      };
      document.head.append(script);
    }

    function contains(field, term) {
      return term.han ? field.text.includes(term.text) : field.words.some(word => word.startsWith(term.text));
    }

    function matchArticle({article, fields, headings}, terms) {
      let total = 0;
      const sectionTerms = [];
      for (const term of terms) {
        const index = fields.findIndex(field => contains(field, term));
        if (index < 0 || index > 2) sectionTerms.push(term);
        if (index >= 0) total += fields.length - index + (fields[index].text === term.text ? 2 : 0);
      }
      const section = sectionTerms.length ? headings.findIndex(field =>
        sectionTerms.every(term => contains(field, term))) : -1;
      if (section < 0 && sectionTerms.some(term => !fields.some(field => contains(field, term)))) return null;
      return {article, section, score: total + (section >= 0 ? 3 : 0)};
    }

    function renderResults(resetScroll = true) {
      const query = normalize(input.value).trim();
      const words = query.replace(/(\p{Script=Han}+)/gu, ' $1 ').match(/[\p{L}\p{N}]+/gu) || [];
      const terms = words.map(text => ({text, han: /\p{Script=Han}/u.test(text)}));
      const matches = terms.length
        ? entries.map(entry => matchArticle(entry, terms))
          .filter(Boolean)
          .sort((a, b) => b.score - a.score)
        : [];
      const fragment = document.createDocumentFragment();
      for (const {article, section} of matches.slice(0, visibleCount)) {
        const link = document.createElement('a');
        link.className = 'result-link';
        link.href = base + 'notes/' + encodeURIComponent(article.slug) + '/';
        const topic = document.createElement('span');
        topic.className = 'result-topic';
        topic.textContent = article.topic;
        if (section >= 0) {
          link.hash = 's' + (section + 1);
          topic.textContent += ' · ' + article.headings[section];
        }
        const title = document.createElement('span');
        title.className = 'result-title';
        title.textContent = article.title;
        link.append(title, topic);
        const item = document.createElement('li');
        item.append(link);
        fragment.append(item);
      }
      results.replaceChildren(fragment);
      if (resetScroll) body.scrollTop = 0;
      suggestions.hidden = terms.length > 0;
      results.hidden = !matches.length;
      if (retry) retry.hidden = indexState !== 'error';
      clear.hidden = !input.value.length;
      more.hidden = matches.length <= visibleCount;
      more.textContent = more.hidden ? '' : '再显示 ' + Math.min(6, matches.length - visibleCount) + ' 篇';
      if (indexState !== 'ready') {
        status.textContent = indexState === 'error' ? '搜索暂时不可用，请重试。' : (terms.length ? '正在搜索…' : '');
        return;
      }
      status.textContent = !terms.length
        ? (query ? '试试文章名称或主题关键词。' : '')
        : matches.length
          ? '找到 ' + matches.length + ' 篇文章' + (matches.length > visibleCount ? ' · 显示前 ' + visibleCount + ' 篇' : '')
          : '没有找到相关文章，换个关键词试试。';
    }

    function updateQuery(value) {
      pendingEnter = undefined;
      input.value = value;
      visibleCount = 6;
      renderResults();
      input.focus();
    }

    function openSearch(trigger) {
      if (dialog.open) return;
      opener = trigger;
      if (opener && opener !== document.activeElement) opener.focus();
      input.value = '';
      visibleCount = 6;
      pendingEnter = undefined;
      loadIndex();
      renderResults();
      dialog.showModal();
      document.documentElement.classList.add('search-open');
      input.focus();
    }

    status.setAttribute('role', 'status');
    results.addEventListener('click', event => {
      const link = event.target.closest('a');
      if (link?.hash && link.pathname === location.pathname && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        opener = null;
        dialog.close();
      }
    });
    document.querySelectorAll('[data-open-search]').forEach(button => {
      button.addEventListener('click', event => {
        event.preventDefault();
        openSearch(button);
      });
    });
    dialog.querySelectorAll('[data-close-search]').forEach(button => {
      button.addEventListener('click', () => dialog.close());
    });
    dialog.addEventListener('close', () => {
      document.documentElement.classList.remove('search-open');
      if (opener?.closest('#pet-menu[hidden]')) opener = document.querySelector('.pet-character');
      if (opener && opener.isConnected) opener.focus();
    });
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right ||
          event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
    dialog.querySelectorAll('[data-search-query]').forEach(button => {
      button.addEventListener('click', () => updateQuery(button.dataset.searchQuery));
    });
    clear.addEventListener('click', () => updateQuery(''));
    retry?.addEventListener('click', () => {
      loadIndex();
      renderResults();
      input.focus();
    });
    more.addEventListener('click', () => {
      const previousCount = results.children.length;
      visibleCount += 6;
      renderResults(false);
      results.querySelectorAll('a')[previousCount]?.focus();
    });
    input.addEventListener('input', () => {
      pendingEnter = undefined;
      visibleCount = 6;
      renderResults();
    });
    input.addEventListener('compositionstart', () => { pendingEnter = undefined; });
    input.addEventListener('blur', () => { pendingEnter = undefined; });
    input.addEventListener('keydown', event => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        dialog.close();
        return;
      }
      if (event.key !== 'Enter') return;
      event.preventDefault();
      if (indexState === 'loading') pendingEnter = input.value;
      else results.querySelector('a')?.click();
    });
    document.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey) return;
      const commandK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
      const editing = event.target instanceof Element &&
        (event.target.closest('input, textarea, select') || event.target.isContentEditable);
      const slash = event.key === '/' && !event.ctrlKey && !event.metaKey && !editing;
      if (commandK || slash) {
        event.preventDefault();
        if (dialog.open) input.focus();
        else openSearch(document.activeElement);
      }
    });
  }

  function setupFilters(animateIn) {
    const buttons = Array.from(document.querySelectorAll('[data-filter]'));
    const cards = document.querySelectorAll('[data-group]');
    const count = document.getElementById('filter-count');
    if (!buttons.length) return;
    const list = document.querySelector('.note-list');
    let previousGroup;
    let feedback;

    function renderFilters() {
      const requested = new URL(location.href).searchParams.get('group');
      const group = buttons.some(button => button.dataset.filter === requested) ? requested : 'all';
      let visible = 0;
      buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.filter === group)));
      cards.forEach(card => {
        card.hidden = group !== 'all' && card.dataset.group !== group;
        if (!card.hidden) visible++;
      });
      if (count) count.textContent = '共 ' + visible + ' 篇';
      if (previousGroup !== undefined && previousGroup !== group && list) {
        feedback?.cancel();
        feedback = animateIn(list, .7, 4, 150);
      }
      previousGroup = group;
    }

    buttons.forEach(button => {
      button.addEventListener('click', event => {
        event.preventDefault();
        const url = new URL(location.href);
        const group = button.dataset.filter;
        if (group === 'all') url.searchParams.delete('group');
        else url.searchParams.set('group', group);
        if (url.href !== location.href) history.pushState(null, '', url);
        renderFilters();
      });
    });
    window.addEventListener('popstate', renderFilters);
    renderFilters();
  }

  function setupMotion() {
    const motion = matchMedia('(prefers-reduced-motion: no-preference)');
    const waiting = new Set(document.querySelectorAll('.note-row, .path-card, .article-image, .lesson-diagram, .chapter-links'));
    const animations = new Set();
    let active = false;

    function animateIn(element, opacity, distance, duration) {
      if (!active || document.hidden || !element.animate) return;
      const animation = element.animate([
        {opacity, transform: 'translateY(' + distance + 'px)'},
        {opacity: 1, transform: 'none'}
      ], {duration, easing: 'cubic-bezier(.2,.7,.2,1)'});
      animations.add(animation);
      const forget = () => animations.delete(animation);
      animation.finished.then(forget, forget);
      return animation;
    }

    const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
      if (!active || document.hidden) return;
      for (const entry of entries) {
        if (!entry.isIntersecting || !waiting.delete(entry.target)) continue;
        observer.unobserve(entry.target);
        animateIn(entry.target, .85, 6, 260);
      }
    }) : null;

    function suspend() {
      active = false;
      observer?.disconnect();
      animations.forEach(animation => animation.cancel());
    }

    function refresh() {
      suspend();
      if (document.hidden || !motion.matches) return;
      active = true;
      if (observer) waiting.forEach(element => observer.observe(element));
    }
    motion.addEventListener('change', refresh);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('pagehide', suspend);
    window.addEventListener('pageshow', event => { if (event.persisted) refresh(); });
    refresh();
    return animateIn;
  }

  function setupLoopClosure() {
    const button = document.querySelector('.track-toggle');
    if (!button) return;
    const status = document.querySelector('.track-status');
    const original = document.querySelector('.track-original');
    const line = document.querySelector('.track-line');
    const markers = document.querySelectorAll('.track-points circle, .track-end');
    const route = line.getAttribute('d');
    original.setAttribute('d', route);
    const legs = route.split(/(?=[CS])/).slice(1).map(leg => ({
      command: leg[0], coordinates: leg.slice(1).trim().split(/\s+/).map(Number)
    }));
    const end = markers[markers.length-1];
    const origin = document.querySelector('.track-start');
    const driftX = end.cx.baseVal.value - origin.cx.baseVal.value;
    const driftY = end.cy.baseVal.value - origin.cy.baseVal.value;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let progress = 0, closed = false, frame;

    // Spread the illustrative drift over seven legs, keeping the first pose fixed.
    function draw(value) {
      progress = value;
      const dx = -driftX * value / legs.length, dy = -driftY * value / legs.length;
      let path = route.slice(0, route.indexOf('C'));
      legs.forEach(({command, coordinates}, i) => {
        markers[i].setAttribute('transform', `translate(${dx*(i+1)} ${dy*(i+1)})`);
        path += command;
        for (let j = 0; j < coordinates.length; j += 2) {
          const weight = i + 1 - (coordinates.length - j - 2) / 6;
          path += `${coordinates[j]+dx*weight} ${coordinates[j+1]+dy*weight} `;
        }
      });
      line.setAttribute('d', path);
      original.style.opacity = String(.72*value);
    }

    button.hidden = false;
    button.addEventListener('click', () => {
      cancelAnimationFrame(frame);
      closed = !closed;
      const start = performance.now(), from = progress, to = Number(closed);
      button.querySelector('span').textContent = closed ? '查看原轨迹' : '回环校正';
      status.textContent = closed ? '起终点重合 · 虚线为原轨迹' : '轨迹示意 · 终点偏移 0.5 米';
      function step(now) {
        const t = reduced.matches ? 1 : Math.min(1, Math.max(0, (now-start)/580));
        draw(from + (to-from)*t*t*(3-2*t));
        if (t < 1) frame = requestAnimationFrame(step);
      }
      frame = requestAnimationFrame(step);
    });
  }

  function setupIllustration() {
    const links = document.querySelectorAll('.figure-zoom, .ex-zoom');
    if (!links.length || typeof HTMLDialogElement === 'undefined') return;
    let opener;
    const dialog = document.createElement('dialog');
    dialog.className = 'figure-dialog';
    dialog.setAttribute('aria-label', '放大图解');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'quiet-button';
    close.textContent = '关闭图解';
    const image = document.createElement('img');
    const viewport = document.createElement('div');
    viewport.className = 'figure-viewport';
    viewport.tabIndex = 0;
    viewport.setAttribute('role', 'region');
    viewport.setAttribute('aria-label','放大的教学图');
    const hint = document.createElement('p');
    hint.className = 'pan-hint';
    hint.textContent = '左右滑动查看图解细节';
    viewport.append(image);
    dialog.append(close, hint, viewport);
    document.body.append(dialog);
    for (const link of links) link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      opener = link;
      const step = link.closest('.ex-frame');
      const playing = link.closest('figure').querySelector('[data-ex-play][aria-pressed=true]');
      playing?.click();
      image.alt = step ? step.querySelector('img').alt : link.closest('figure').querySelector('.caption-text').textContent;
      image.src = link.href;
      dialog.showModal();
      viewport.scrollLeft = 0;
      close.focus();
    });
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => opener.focus({preventScroll: true}));
  }

  function setupCodeCopy() {
    if (!navigator.clipboard?.writeText) return;
    for (const block of document.querySelectorAll('.terminal')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = '复制代码';
      button.setAttribute('aria-live', 'polite');
      let reset;
      button.addEventListener('click', async () => {
        clearTimeout(reset);
        const code = block.querySelector('code');
        try {
          await navigator.clipboard.writeText(code.textContent);
          button.textContent = '已复制';
        } catch {
          window.getSelection().selectAllChildren(code);
          button.textContent = '请手动复制';
        }
        reset = setTimeout(() => { button.textContent = '复制代码'; }, 2000);
      });
      block.querySelector('figcaption').append(button);
    }
  }

  function setupPrefetch() {
    if (location.protocol !== 'https:' && location.protocol !== 'http:') return;
    const root = new URL(document.documentElement.dataset.base || './', location.href).pathname;
    const sent = new Set();
    let timer, pendingLink;

    function clear() {
      clearTimeout(timer);
      pendingLink = null;
    }

    function destination(link) {
      const connection = navigator.connection;
      if (document.hidden || sent.size >= 2 || connection?.saveData ||
          ['slow-2g', '2g'].includes(connection?.effectiveType)) return;
      if (link.hasAttribute('download') || (link.target && link.target !== '_self') ||
          link.origin !== location.origin || link.username || link.password || /[?#]/.test(link.href) ||
          link.pathname === location.pathname || !link.pathname.startsWith(root) || sent.has(link.href)) return;
      const route = link.pathname.slice(root.length);
      if (!route || route === 'about/' || /^(?:notes|topics)\/(?:[a-z0-9-]+\/)?$/.test(route)) return link.href;
    }

    function prefetch(link) {
      clear();
      const href = destination(link);
      if (!href) return;
      sent.add(href);
      if (HTMLScriptElement.supports?.('speculationrules')) {
        const rules = document.createElement('script');
        rules.type = 'speculationrules';
        rules.textContent = JSON.stringify({prefetch: [{source: 'list', urls: [href], eagerness: 'immediate'}]});
        document.head.append(rules);
      } else {
        const hint = document.createElement('link');
        hint.rel = 'prefetch';
        hint.href = href;
        document.head.append(hint);
      }
    }

    function intent(event) {
      const link = event.target.closest?.('a[href]');
      if (!link || link.contains(event.relatedTarget) || !destination(link)) return;
      if (event.type === 'pointerdown') {
        if (!event.button && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) prefetch(link);
      } else if (event.pointerType !== 'touch' && pendingLink !== link) {
        clear();
        pendingLink = link;
        timer = setTimeout(() => prefetch(link), 90);
      }
    }
    function leave(event) {
      if (pendingLink?.contains(event.target) && !pendingLink.contains(event.relatedTarget)) clear();
    }
    for (const type of ['pointerover', 'focusin', 'pointerdown']) document.addEventListener(type, intent);
    for (const type of ['pointerout', 'focusout']) document.addEventListener(type, leave);
    document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });
    window.addEventListener('pagehide', clear);
  }

  function schedulePet() {
    const base = document.documentElement.dataset.base || './';
    function load() {
      if (document.hidden) {
        document.addEventListener('visibilitychange', idle, {once: true});
        return;
      }
      if (document.getElementById('pet-styles')) return;
      const css = document.createElement('link');
      css.id = 'pet-styles';
      css.rel = 'stylesheet';
      css.href = base + 'assets/pet.css?v=plush-3';
      css.fetchPriority = 'low';
      css.onload = function loadPetScript() {
        if (document.hidden) {
          document.addEventListener('visibilitychange', loadPetScript, {once: true});
          return;
        }
        const script = document.createElement('script');
        script.async = true;
        script.fetchPriority = 'low';
        script.src = base + 'assets/pet.js?v=plush-4';
        document.head.append(script);
      };
      document.head.append(css);
    }
    function idle() {
      if ('requestIdleCallback' in window) window.requestIdleCallback(load, {timeout: 1500});
      else setTimeout(load, 250);
    }
    if (document.readyState === 'complete') idle();
    else window.addEventListener('load', idle, {once: true});
  }

  function setupReadingNavigation() {
    const toc = document.querySelector('.toc');
    if (!toc) return () => {};
    const details = toc.querySelector('details');
    const summary = details.querySelector('summary');
    const chapter = summary.querySelector('.current-section');
    const wide = matchMedia('(min-width: 1100px)');
    const sections = [...toc.querySelectorAll('a[href^="#"]')].map(link => ({
      link, target: document.getElementById(link.hash.slice(1))
    })).filter(item => item.target);
    const resize = () => {
      toc.classList.add('toc-jumping');
      details.open = wide.matches;
    };
    resize();
    wide.addEventListener('change', resize);
    document.documentElement.classList.add('reading-nav-ready');
    summary.addEventListener('click', () => toc.classList.remove('toc-jumping'));
    toc.addEventListener('click', event => {
      const link = event.target.closest('a[href^="#"]');
      if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!wide.matches) {
        toc.classList.add('toc-jumping');
        details.open = false;
      }
      const target = document.getElementById(link.hash.slice(1));
      if (target) {
        target.tabIndex = -1;
        requestAnimationFrame(() => target.focus({preventScroll: true}));
      }
    });
    let active;
    return () => {
      const line = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)
        + parseFloat(getComputedStyle(sections[0].target).scrollMarginTop) + 2;
      let current = sections[0];
      for (const section of sections) {
        if (section.target.getBoundingClientRect().top <= line) current = section;
      }
      if (scrollY + innerHeight >= document.documentElement.scrollHeight - 2) current = sections.at(-1);
      if (!current) return;
      const changed = active !== current;
      if (changed) {
        if (active) active.link.removeAttribute('aria-current');
        current.link.setAttribute('aria-current', 'location');
        chapter.textContent = current.link.textContent;
      }
      active = current;
      if (wide.matches && details.open) {
        const bounds = toc.getBoundingClientRect(), item = current.link.getBoundingClientRect();
        const top = bounds.top + summary.offsetHeight;
        if (item.top < top) toc.scrollTop -= top - item.top + 8;
        else if (item.bottom > bounds.bottom) toc.scrollTop += item.bottom - bounds.bottom + 8;
      }
    };
  }

  function init() {
    if (document.querySelector('.home') && new URLSearchParams(location.search).has('group')) {
      location.replace('notes/' + location.search + location.hash);
      return;
    }
    const progress = document.querySelector('.reading-progress span');
    if (progress) {
      const updateNavigation = setupReadingNavigation();
      let pending = 0;
      function updateProgress() {
        const distance = document.documentElement.scrollHeight - innerHeight;
        progress.style.transform = 'scaleX(' + (distance > 0 ? Math.min(1, Math.max(0, scrollY / distance)) : 1) + ')';
        updateNavigation();
        pending = 0;
      }
      function schedule() {
        if (!pending && !document.hidden) pending = requestAnimationFrame(updateProgress);
      }
      function cancelProgress() {
        cancelAnimationFrame(pending);
        pending = 0;
      }
      addEventListener('scroll', schedule, {passive: true});
      addEventListener('resize', schedule);
      addEventListener('load', schedule);
      addEventListener('pagehide', cancelProgress);
      addEventListener('pageshow', schedule);
      document.addEventListener('visibilitychange', () => document.hidden ? cancelProgress() : schedule());
      const readingResize = new ResizeObserver(schedule);
      readingResize.observe(document.querySelector('.prose'));
      readingResize.observe(document.querySelector('.toc'));
      schedule();
    }
    setupLoopClosure();
    setupIllustration();
    setupCodeCopy();
    setupSearch();
    setupFilters(setupMotion());
    setupPrefetch();
    schedulePet();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once: true});
  else init();
})();
