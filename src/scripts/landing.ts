const tabs = [...document.querySelectorAll<HTMLAnchorElement>('[data-stage]')];
const panels = [document.getElementById('report-stage')!, document.getElementById('compare-stage')!];
const nav = document.querySelector('.demo-tabrow')!;
nav.setAttribute('role', 'tablist');
function selectTab(index: number, focus = false) {
  tabs.forEach((tab, position) => {
    const selected = position === index;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panels[position].id);
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    tab.classList.toggle('active', selected);
    panels[position].setAttribute('role', 'tabpanel');
    panels[position].tabIndex = 0;
    panels[position].hidden = !selected;
  });
  document.getElementById('demo-preview')!.classList.toggle('is-compare', index === 1);
  if (focus) tabs[index].focus();
}
selectTab(location.hash === '#compare-stage' ? 1 : 0);
document.getElementById('demo-preview')!.setAttribute('data-tabs-ready', '');
tabs.forEach((tab, index) => {
  tab.addEventListener('click', (event) => { event.preventDefault(); selectTab(index); });
  tab.addEventListener('keydown', (event) => {
    const directions: Record<string, number> = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 };
    if (!(event.key in directions)) return;
    event.preventDefault(); selectTab(directions[event.key], true);
  });
});
window.addEventListener('hashchange', () => {
  if (location.hash === '#report-stage' || location.hash === '#compare-stage') selectTab(location.hash === '#compare-stage' ? 1 : 0);
});

const dialog = document.getElementById('report-modal') as HTMLDialogElement;
const launch = document.getElementById('open-report') as HTMLButtonElement;
const closeButton = document.getElementById('close-report') as HTMLButtonElement;
const frame = document.getElementById('report-frame') as HTMLIFrameElement;
const loading = document.getElementById('report-loading')!;
let previousFocus: HTMLElement | null = null;
if (typeof dialog.showModal === 'function') {
  launch.hidden = false;
  launch.addEventListener('click', () => {
    previousFocus = document.activeElement as HTMLElement;
    dialog.showModal();
    document.body.classList.add('locked');
    closeButton.focus();
    if (!frame.getAttribute('src')) {
      frame.addEventListener('load', () => { loading.hidden = true; }, { once: true });
      frame.src = frame.dataset.src!;
      frame.hidden = false;
    }
  });
  window.addEventListener('message', (event) => {
    if (dialog.open && event.source === frame.contentWindow && event.origin === 'null'
      && event.data?.type === 'pulse.demo.close') dialog.close();
  });
  closeButton.addEventListener('click', () => dialog.close());
  const fallback = dialog.querySelector<HTMLAnchorElement>('.modal-fallback')!;
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    if (event.shiftKey && document.activeElement === closeButton) { event.preventDefault(); fallback.focus(); }
    else if (!event.shiftKey && document.activeElement === fallback) { event.preventDefault(); closeButton.focus(); }
  });
  dialog.addEventListener('click', (event) => { if (event.target === dialog) {
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  } });
  dialog.addEventListener('close', () => { document.body.classList.remove('locked'); previousFocus?.focus(); });
}

const copy = document.getElementById('copy-command') as HTMLButtonElement | null;
if (copy) {
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    const command = document.getElementById('install-command')!;
    const status = document.getElementById('copy-status')!;
    try {
      await navigator.clipboard.writeText(command.textContent!.trim());
      status.textContent = 'Install command copied.';
    } catch {
      const selection = window.getSelection();
      const range = document.createRange(); range.selectNodeContents(command);
      selection?.removeAllRanges(); selection?.addRange(range);
      status.textContent = 'Command selected. Use your device’s copy action.';
    }
  });
}

export {};
