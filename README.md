# TP Browser updates

New versions of **TP Browser** are published here. Installed copies of the app check this repository by themselves and offer to update, so nobody has to reinstall by hand.

Website: **https://tpbrowser.github.io**. Its download buttons serve the newest APK, IPA, Mac DMG and Windows installer (in two parts the page joins, because GitHub files must be under 100 MB) from `tpbrowser.github.io/download/` (with `download/latest.json`), so each release also goes there.

| Platform | Latest version info | Download |
| --- | --- | --- |
| Android 7.0+ | [`android/latest.json`](android/latest.json) | `android/TP-Browser-<version>.apk` |
| Mac | [`mac/latest.json`](mac/latest.json) | `mac/tp-browser-mac-<version>.zip` (TP Browser's own code; the app downloads it by itself) |
| Windows | [`windows/latest.json`](windows/latest.json) | `windows/tp-browser-windows-<version>.zip` (the same code as the Mac's; the app downloads it by itself) |
| iPhone / iPad (iOS 15+) | [`ios/latest.json`](ios/latest.json) | `ios/TP-Browser-<version>.ipa` · AltStore/SideStore source: [`ios/altstore.json`](ios/altstore.json) |

To install TP Browser on a new phone, download the newest APK from the `android` folder, open it, and allow installing from your browser or Files app.

Every APK is signed with the same TP Browser key. Android refuses an update signed with any other key, and the app also checks each download's SHA-256 against `latest.json` before installing.

On the Mac, TP Browser 2.2.1 and newer check `mac/latest.json` every few hours (2.4.7 brings the Mac level with Android 2.4.7: TP accounts and friends, the QR scanner, TP QR, Tonpoon Arcade, Liquid Glass and Graphics), download the new code in the background, check its SHA-256, and switch to it when you restart. The Chromium engine stays the same; a version that needs a newer engine (`minElectron`) asks you to run the builder again instead. On Windows (2.4.7 and newer) it works the same way with `windows/latest.json`; a version that needs a newer engine asks you to download the newest installer from the website. TP AI's key is never part of these files.

**iPhone and iPad:** TP Browser isn't on the App Store, so it's sideloaded with your Apple ID. In **SideStore** or **AltStore**, add the source `https://raw.githubusercontent.com/kornchapattonpoon/tp-browser-updates/main/ios/altstore.json` and install TP Browser from it; they keep it signed and offer new versions of the app. Or install `ios/TP-Browser-<version>.ipa` with **Sideloadly**. TP's screens also update themselves inside the app (`ios/latest.json`, verified with SHA-256).

## TP accounts (sign in with Google, friends, sync)

The `docs` folder is TP Browser's small website, served by GitHub Pages at `https://kornchapattonpoon.github.io/tp-browser-updates/`:

- `docs/account/` is the sign-in page. TP Browser opens it in Safari or Chrome, because Google doesn't allow signing in inside an app's web view. It signs in with Firebase and hands the Google token back to TP Browser, sealed with a one-time key that only that device knows (on a Mac or Windows PC, through a one-time address on that computer, `127.0.0.1`).
- `docs/friend/` shows friend links (`…/friend/#TP-XXXX-XXXX`) and opens them in TP Browser.
- `docs/account/firestore.rules` are the security rules for the accounts database: who can read and write what.
- `docs/account/config.json` is the Firebase web config. It's public by design; the rules are what protect the data. While it's missing, TP Browser says accounts are "almost ready".
