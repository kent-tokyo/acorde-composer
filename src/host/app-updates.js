// Offline and update status of the installed web app: says when the app can
// start without a network, and offers a waiting new version instead of
// switching under an open score.
export function registerAppUpdates(workerUrl, { serviceWorker = navigator.serviceWorker, document: page = document, reload = () => location.reload() } = {}) {
  const banner = page.createElement('div');
  banner.className = 'web-app-status';
  banner.setAttribute('role', 'status');
  const text = page.createElement('span');
  const update = page.createElement('button');
  update.type = 'button';
  update.textContent = 'Update now';
  update.hidden = true;
  banner.append(text, update);
  const show = (message) => {
    text.textContent = message;
    if (!banner.isConnected) page.body.append(banner);
  };

  let waiting = null;
  let requested = false;
  update.addEventListener('click', () => {
    requested = true;
    waiting?.postMessage('skip-waiting');
  });
  // Unsaved work is covered by the page's beforeunload prompt and draft autosave.
  serviceWorker.addEventListener('controllerchange', () => {
    if (requested) reload();
  });
  serviceWorker.addEventListener('message', (event) => {
    if (event.data !== 'update-blocked') return;
    requested = false;
    show('Close the other Composer tabs, then press Update now.');
  });
  // Messages are held until asked for when a listener is added this way.
  serviceWorker.startMessages?.();
  const offer = (worker) => {
    waiting = worker;
    update.hidden = false;
    show('A new version is available.');
  };

  return serviceWorker
    .register(workerUrl)
    .then((registration) => {
      if (registration.waiting && serviceWorker.controller) offer(registration.waiting);
      else
        serviceWorker.ready.then(() => {
          if (waiting) return;
          show('Ready to use offline.');
          setTimeout(() => {
            if (!waiting) banner.remove();
          }, 6000);
        });
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && serviceWorker.controller) offer(worker);
        });
      });
      return registration;
    })
    .catch(() => null);
}
