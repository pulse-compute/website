// Progressive enhancement of Starlight's existing desktop TOC and layout.
// CSS confines the preference to desktop; mobile and no-JS navigation stay native.
export function enhanceDesktopToc() {
  const toolbar = document.querySelector('[data-toc-toolbar]');
  const button = toolbar?.querySelector('[data-toc-toggle]');
  const contents = document.querySelector('.right-sidebar-container');
  if (!toolbar || !button || !contents) {
    document.documentElement.removeAttribute('data-pulse-toc-collapsed');
    return;
  }
  if (toolbar.dataset.enhanced) return;
  toolbar.dataset.enhanced = 'true';
  contents.id = 'pulse-page-contents';
  let collapsed = false;
  try { collapsed = localStorage.getItem('pulse.toc.collapsed') === 'true'; } catch { /* Storage is optional. */ }
  function render() {
    document.documentElement.toggleAttribute('data-pulse-toc-collapsed', collapsed);
    button.setAttribute('aria-expanded', String(!collapsed));
    button.textContent = collapsed ? 'Show contents' : 'Hide contents';
  }
  button.addEventListener('click', () => {
    collapsed = !collapsed;
    render();
    try { localStorage.setItem('pulse.toc.collapsed', String(collapsed)); } catch { /* Keep the current page usable. */ }
  });
  render();
  toolbar.hidden = false;
}
