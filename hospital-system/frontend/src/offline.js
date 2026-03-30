if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((registration) => {
      console.log('PWA ServiceWorker registration successful with scope: ', registration.scope);
    }, (err) => {
      console.log('PWA ServiceWorker registration failed: ', err);
    });
  });
}

// IndexedDB basic offline sync queue
export const dbReady = new Promise((resolve) => {
  const request = window.indexedDB.open('HospitalOfflineMode', 1);
  request.onupgradeneeded = (e) => {
    const db = e.target.result;
    if (!db.objectStoreNames.contains('syncQueue')) {
      db.createObjectStore('syncQueue', { keyPath: 'id', autoIncrement: true });
    }
  };
  request.onsuccess = (e) => resolve(e.target.result);
});

export const enqueueOfflineAction = async (action, payload) => {
  const db = await dbReady;
  const tx = db.transaction('syncQueue', 'readwrite');
  tx.objectStore('syncQueue').add({ action, payload, timestamp: Date.now() });
};

// Replay queued requests when connection is restored
export const syncOfflineData = async () => {
  const db = await dbReady;
  const tx = db.transaction('syncQueue', 'readwrite');
  const store = tx.objectStore('syncQueue');
  const allRequests = await new Promise((resolve) => {
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result);
  });

  if (allRequests.length === 0) return;

  console.log(`[Sync] Found ${allRequests.length} pending actions. Processing...`);

  for (const item of allRequests) {
    try {
      // Determine endpoint based on action type
      let endpoint = '';
      let method = 'POST';
      
      if (item.action === 'CREATE_SHIFT') endpoint = '/api/shifts';
      if (item.action === 'REQUEST_LEAVE') endpoint = '/api/leaves';
      if (item.action === 'SWAP_SHIFT') endpoint = '/api/swaps';
      
      if (!endpoint) continue;

      const res = await fetch(endpoint, {
        method,
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}` // simple token retrieval
        },
        body: JSON.stringify(item.payload)
      });

      if (res.ok) {
        // Remove from queue if successful
        const delTx = db.transaction('syncQueue', 'readwrite');
        delTx.objectStore('syncQueue').delete(item.id);
        console.log(`[Sync] Action ${item.action} synced successfully.`);
      }
    } catch (err) {
      console.error(`[Sync] Failed to sync action ${item.action}:`, err);
    }
  }
};
