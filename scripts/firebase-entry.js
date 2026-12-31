// Re-exports only the Firebase Web SDK modules needed by LunarPeak so esbuild bundles a self-contained ESM module.
export { initializeApp, getApps } from 'firebase/app';
export {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
export {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
