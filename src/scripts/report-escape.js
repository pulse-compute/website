// The sandbox has an opaque origin, so keyboard events cannot reach the page.
// Let the fixture dismiss its own overlays before requesting the outer close.
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  const overlayOpen = ['modal', 'route-drawer', 'route-filters'].some((id) => {
    const overlay = document.getElementById(id);
    return overlay && !overlay.hidden;
  });
  if (!overlayOpen) parent.postMessage({ type: 'pulse.demo.close' }, '*');
}, { capture: true });
