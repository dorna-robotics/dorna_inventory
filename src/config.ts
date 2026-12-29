// The Firebase project that holds the inventory (the same one Concrete Calendar uses for shared notes,
// in its own separate database). These values are not secrets: they ship in the website, and
// firebase/firestore.rules decides what can be done with them.
export const firebaseConfig = {
  apiKey: 'AIzaSyCYNpje2q8FgaSqBkVUmwk5fjksiyb107c',
  authDomain: 'jude-notes.firebaseapp.com',
  projectId: 'jude-notes'
}

/** Where the app lives. QR labels point here, so a phone's own camera can open a bin. */
export const PUBLIC_URL = 'https://inventory.developmenttest.online/'
