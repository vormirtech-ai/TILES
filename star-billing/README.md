# Star Billing (Android)

Offline billing app for Star Manufacturing: kachcha bills (yellow book format), GST tax invoices,
party ledger with udhaar / instalment tracking, ledger PDF for selected bills, WhatsApp sharing,
and backup/restore to the phone. All data stays on the phone (IndexedDB inside the app).

## Build

```bash
npm install
cp src/firm-defaults.example.js src/firm-defaults.js   # fill in firm details (used on first launch)
npx vite build && npx cap sync android
cd android && ./gradlew assembleRelease
```

Signing: put `keystore.properties` (storeFile, storePassword, keyAlias, keyPassword) in `android/`.
Keep the same keystore for every update, or Android will refuse to install over the old app.
`src/firm-defaults.js`, the keystore and built APKs are git-ignored on purpose (this repo is public).
