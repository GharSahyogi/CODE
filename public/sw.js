// Runs in the background on devices where someone is signed in: shows notifications, and a plain page when offline.
// It keeps no copies of anyone's data.
const offline = 'offline-3';
self.addEventListener('install', event => {
  event.waitUntil(caches.open(offline).then(cache => cache.addAll(['/offline.html', '/design-system.css', '/style.css', '/brand-mark.svg'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(names => Promise.all(names.filter(name => name !== offline).map(name => caches.delete(name)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.mode === 'navigate') event.respondWith(fetch(event.request).catch(() => caches.match('/offline.html')));
  // The offline page's own files, when the network is gone.
  else if (event.request.method === 'GET' && ['/design-system.css', '/style.css', '/brand-mark.svg'].includes(new URL(event.request.url).pathname)) {
    event.respondWith(fetch(event.request).catch(async error => { const saved = await caches.match(event.request); if (saved) return saved; throw error; }));
  }
});

self.addEventListener('push', event => {
  let message = {};
  try { message = event.data?.json() ?? {}; } catch { /* Show the plain text below. */ }
  // Browsers expect every push to show something.
  event.waitUntil(self.registration.showNotification(message.title || 'GharSahyogi', {
    body:message.body || 'You have a new update.', tag:message.tag || 'update', renotify:true, icon:'/app-icon-192.png', badge:'/app-badge.png', data:{url:message.url || '/#updates'}
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(self.clients.matchAll({type:'window', includeUncontrolled:true}).then(async windows => {
    const open = windows.find(item => new URL(item.url).pathname === '/');
    if (!open) return self.clients.openWindow(target.href);
    open.postMessage({open:target.hash});
    return open.focus();
  }));
});
