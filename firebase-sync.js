/* Optional Firebase Authentication & Cloud Firestore Synchronization
   Works cleanly in Demo Mode when Firebase is not configured yet. */
(function (global) {
  const FB_CONFIG_KEY = 'spendwise_firebase_web_config';

  function getStoredFirebaseConfig() {
    try {
      const raw = localStorage.getItem(FB_CONFIG_KEY);
      if (!raw) return null;
      const cfg = JSON.parse(raw);
      if (cfg && cfg.apiKey && cfg.authDomain && cfg.projectId && cfg.appId) {
        return cfg;
      }
    } catch {
      // ignore invalid JSON
    }
    return null;
  }

  function saveFirebaseConfig(cfg) {
    localStorage.setItem(FB_CONFIG_KEY, JSON.stringify(cfg));
  }

  function clearFirebaseConfig() {
    localStorage.removeItem(FB_CONFIG_KEY);
  }

  let sdkCache = null;

  async function initFirebaseIfConfigured() {
    const cfg = getStoredFirebaseConfig();
    if (!cfg) return { configured: false };
    if (sdkCache) return { configured: true, ...sdkCache };

    try {
      const [appMod, authMod, fsMod] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js'),
        import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js'),
      ]);

      const app =
        appMod.getApps().length > 0 ? appMod.getApps()[0] : appMod.initializeApp(cfg);
      const auth = authMod.getAuth(app);
      const db = fsMod.getFirestore(app);
      const provider = new authMod.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });

      sdkCache = { app, auth, db, provider, authMod, fsMod };
      return { configured: true, ...sdkCache };
    } catch (err) {
      console.warn('Firebase SDK could not initialize:', err);
      return { configured: false, error: err.message };
    }
  }

  async function signInWithGoogle() {
    const fb = await initFirebaseIfConfigured();
    if (!fb.configured) {
      throw new Error('Firebase web config is not set. Add it in Settings first.');
    }
    const cred = await fb.authMod.signInWithPopup(fb.auth, fb.provider);
    return cred.user;
  }

  async function signOutUser() {
    const fb = await initFirebaseIfConfigured();
    if (fb.configured && fb.auth) {
      await fb.authMod.signOut(fb.auth);
    }
  }

  async function loadCloudSnapshot(uid) {
    const fb = await initFirebaseIfConfigured();
    if (!fb.configured || !uid) return null;

    const { db, fsMod } = fb;
    const [settingsSnap, txSnap, budgetSnap, purchaseSnap, goalSnap] = await Promise.all([
      fsMod.getDoc(fsMod.doc(db, 'users', uid, 'meta', 'settings')),
      fsMod.getDocs(fsMod.collection(db, 'users', uid, 'transactions')),
      fsMod.getDocs(fsMod.collection(db, 'users', uid, 'budgets')),
      fsMod.getDocs(fsMod.collection(db, 'users', uid, 'purchases')),
      fsMod.getDocs(fsMod.collection(db, 'users', uid, 'goals')),
    ]);

    const budgets = {};
    budgetSnap.docs.forEach((d) => {
      budgets[d.id] = d.data();
    });

    return {
      settings: settingsSnap.exists() ? settingsSnap.data() : null,
      transactions: txSnap.docs.map((d) => d.data()),
      budgets,
      purchases: purchaseSnap.docs.map((d) => d.data()),
      goals: goalSnap.docs.map((d) => d.data()),
    };
  }

  async function syncDoc(uid, subcollection, docId, payload) {
    const fb = await initFirebaseIfConfigured();
    if (!fb.configured || !uid) return;
    const ref =
      subcollection === 'meta'
        ? fb.fsMod.doc(fb.db, 'users', uid, 'meta', docId)
        : fb.fsMod.doc(fb.db, 'users', uid, subcollection, docId);
    await fb.fsMod.setDoc(ref, payload, { merge: true });
  }

  async function removeDoc(uid, subcollection, docId) {
    const fb = await initFirebaseIfConfigured();
    if (!fb.configured || !uid) return;
    await fb.fsMod.deleteDoc(fb.fsMod.doc(fb.db, 'users', uid, subcollection, docId));
  }

  global.SpendWiseFirebase = {
    getStoredFirebaseConfig,
    saveFirebaseConfig,
    clearFirebaseConfig,
    initFirebaseIfConfigured,
    signInWithGoogle,
    signOutUser,
    loadCloudSnapshot,
    syncDoc,
    removeDoc,
  };
})(window);
