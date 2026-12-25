/**
 * Ce que l'appareil affiche quand le serveur sonne. Importé par le service worker.
 *
 * Le message reçu est vide. La phrase est volontairement la même à chaque fois : un écran
 * verrouillé se lit par-dessus l'épaule.
 */
self.addEventListener('push', (evenement) => {
  evenement.waitUntil(
    self.registration.showNotification('ZeNote', {
      body: 'Un rappel vous attend.',
      icon: '/icone-192.png',
      badge: '/icone-192.png',
      lang: 'fr',
      // Un rappel non lu est remplacé, pas empilé ; il sonne quand même.
      tag: 'zenote-rappel',
      renotify: true,
      requireInteraction: true,
    }),
  );
});

self.addEventListener('notificationclick', (evenement) => {
  evenement.notification.close();
  evenement.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (fenetres) => {
      const ouverte = fenetres[0];
      if (!ouverte) return self.clients.openWindow('/#maintenant');
      await ouverte.focus();
      ouverte.postMessage({ type: 'zenote-rappel' });
    }),
  );
});
