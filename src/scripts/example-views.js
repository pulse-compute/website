// Progressive enhancement: without this script every source section is readable.
export function enhanceExampleViews(root = document) {
  for (const group of root.querySelectorAll('[data-example-views]')) {
    if (group.dataset.enhanced) continue;
    group.dataset.enhanced = 'true';
    const tabs = [...group.querySelectorAll('[data-example-tab]')];
    const panels = [...group.querySelectorAll('[data-example-panel]')];
    const list = group.querySelector('[data-example-tabs]');
    list.hidden = false; list.setAttribute('role', 'tablist');
    function activate(index, focus = false) {
      tabs.forEach((tab, i) => {
        tab.setAttribute('aria-selected', String(i === index)); tab.tabIndex = i === index ? 0 : -1;
        panels[i].hidden = i !== index;
      });
      if (focus) tabs[index].focus();
    }
    tabs.forEach((tab, index) => {
      tab.setAttribute('role', 'tab'); tab.setAttribute('aria-controls', panels[index].id);
      panels[index].setAttribute('role', 'tabpanel'); panels[index].setAttribute('aria-labelledby', tab.id);
      panels[index].tabIndex = 0;
      tab.addEventListener('click', () => { activate(index); history.pushState(null, '', '#' + tab.dataset.sourceAnchor); });
      tab.addEventListener('keydown', event => {
        const next = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
        if (next === undefined) return;
        event.preventDefault(); activate(next, true);
        history.replaceState(null, '', '#' + tabs[next].dataset.sourceAnchor);
      });
    });
    function revealHash() {
      let id; try { id = decodeURIComponent(location.hash.slice(1)); } catch { return; }
      if (!id) { activate(0); return; }
      const target = document.getElementById(id);
      const index = panels.findIndex(panel => panel === target || panel.contains(target));
      if (index < 0) return;
      activate(index);
      requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
    }
    activate(0); revealHash();
    window.addEventListener('hashchange', revealHash);
    window.addEventListener('popstate', revealHash);
    // Clicking an already-current hash must also reveal a previously hidden view.
    document.addEventListener('click', event => {
      const anchor = event.target.closest?.('a[href]');
      if (!anchor) return;
      const url = new URL(anchor.href, location.href);
      if (url.origin === location.origin && url.pathname === location.pathname && url.hash === location.hash) revealHash();
    });
    for (const report of group.querySelectorAll('[data-example-report]')) {
      const button = report.querySelector('[data-report-load]'), frame = report.querySelector('iframe'), status = report.querySelector('[data-report-status]');
      button.hidden = false;
      let timer;
      frame.addEventListener('load', () => {
        if (!frame.hasAttribute('src')) return;
        clearTimeout(timer); status.textContent = 'Report loaded. Use Open full report for a larger view.';
        button.disabled = false; button.textContent = 'Focus report';
      });
      button.addEventListener('click', () => {
        if (frame.hasAttribute('src')) { frame.focus(); return; }
        frame.hidden = false; status.textContent = 'Loading report…'; button.disabled = true;
        frame.src = frame.dataset.src;
        timer = setTimeout(() => { status.textContent = 'If the report has not appeared, use Open full report.'; }, 15000);
      });
    }
  }
}
enhanceExampleViews();
