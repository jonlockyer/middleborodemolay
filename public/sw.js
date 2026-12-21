self.addEventListener('push', event => {
  const { start, tag } = event.data.json();
  const minutes = Math.ceil((Date.parse(start) - Date.now()) / 60000);
  if (minutes <= 0) return;
  const duration = minutes >= 120 ? 'about ' + Math.round(minutes / 60) + ' hours' : minutes + (minutes === 1 ? ' minute' : ' minutes');
  event.waitUntil(self.registration.showNotification('Middleboro DeMolay', {
    body: 'Your chapter event starts in ' + duration + '. Tap for details.',
    icon: '/assets/chapter-mark.webp', tag
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/#notifications'));
});
