// TP Browser sign-in, in the phone's own browser (Safari or Chrome).
// TP Browser opens this page with a one-time key in the address (#k=…&n=…&p=ios|android|mac|windows). We sign in with
// Google through Firebase, seal Google's token with that key (tpseal.js) and hand it back to TP Browser,
// which finishes signing in by itself. Nothing is stored here, and this page never sees your password.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, setPersistence, inMemoryPersistence,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

const SITE = 'https://kornchapattonpoon.github.io/tp-browser-updates/';
const DONE = SITE + 'account/done.html';
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams((location.hash || '').slice(1));
const key = params.get('k') || '';
const nonce = params.get('n') || '';
const platform = ['ios', 'mac', 'windows'].includes(params.get('p')) ? params.get('p') : 'android';
// Mac and Windows: TP Browser waits for the token at a one-time address on that same computer (127.0.0.1:<port>).
const desktop = platform === 'mac' || platform === 'windows';
const port = /^\d{4,5}$/.test(params.get('r') || '') && Number(params.get('r')) >= 1024 && Number(params.get('r')) <= 65535 ? params.get('r') : '';
const via = params.get('v') || '';
const isAndroid = /Android/i.test(navigator.userAgent);

function say(title, lead, fine) {
  $('title').textContent = title;
  $('lead').textContent = lead || '';
  $('fine').textContent = fine || '';
  $('actions').textContent = '';
}

function button(text, opts) {
  const b = document.createElement(opts && opts.href ? 'a' : 'button');
  b.className = 'btn' + (opts && opts.ghost ? ' ghost' : '');
  b.textContent = text;
  if (opts && opts.href) b.href = opts.href;
  if (opts && opts.onclick) b.addEventListener('click', opts.onclick);
  $('actions').append(b);
  return b;
}

function hashWith(extra) {
  const p = new URLSearchParams({ k: key, n: nonce, p: platform });
  if (port) p.set('r', port);
  Object.keys(extra || {}).forEach((k) => p.set(k, extra[k]));
  return p.toString();
}

/** The link back into TP Browser with the sealed token. */
function backLink(box) {
  if (platform === 'ios') return 'tpbrowser://open?url=' + encodeURIComponent(DONE + '#c=' + box);
  if (desktop) return 'http://127.0.0.1:' + port + '/tp-signin?c=' + encodeURIComponent(box);
  return 'intent://' + DONE.replace(/^https:\/\//, '') + '#c=' + box + '#Intent;scheme=https;package=com.tonpoon.tpbrowser;end';
}

async function main() {
  if (!key || !nonce || !window.TPSeal || (desktop && !port)) {
    say('Open this from TP Browser', 'In TP Browser, tap the round button at the top of the home page, then “Sign in with Google”.');
    return;
  }
  let config = null;
  try {
    const r = await fetch('config.json', { cache: 'no-store' });
    config = r.ok ? await r.json() : null;
  } catch (e) {
    config = null;
  }
  if (!config || !config.apiKey || config.enabled === false) {
    say('TP accounts are almost ready', 'Signing in isn’t switched on yet. Please try again soon.');
    return;
  }

  // Android: this page first opens inside TP Browser. Google only signs in inside a real browser, so hand
  // over to Chrome (or, without Chrome, carry on right here).
  if (platform === 'android' && isAndroid && !via) {
    say('Sign in to TP Browser', 'Google sign-in opens in Chrome. When you’re done, Chrome brings you back to TP Browser.');
    const here = location.origin + location.pathname;
    const fallback = here + '#' + hashWith({ v: 'tab' });
    button('Continue in Chrome', {
      href: 'intent://' + here.replace(/^https:\/\//, '') + '#' + hashWith({ v: 'chrome' }) +
        '#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=' + encodeURIComponent(fallback) + ';end',
    });
    button('Sign in here instead', { ghost: true, href: fallback, onclick: () => setTimeout(() => location.reload(), 30) });
    $('fine').textContent = 'TP Browser never sees your Google password.';
    return;
  }

  const app = initializeApp({ apiKey: config.apiKey, authDomain: config.authDomain, projectId: config.projectId, appId: config.appId });
  const auth = getAuth(app);
  try {
    await setPersistence(auth, inMemoryPersistence);
  } catch (e) {
    // fine: we sign out straight after anyway
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  const start = () => {
    say('Signing in…', 'Choose your Google account in the window that opens.');
    // Called straight from the tap, so the browser lets the Google window open.
    signInWithPopup(auth, provider).then(async (result) => {
      const cred = GoogleAuthProvider.credentialFromResult(result);
      const token = cred && cred.idToken;
      if (!token) throw Object.assign(new Error('no token'), { code: 'tp/no-token' });
      const box = window.TPSeal.seal(window.TPSeal.unb64url(key), JSON.stringify({ t: token, n: nonce }));
      const who = (result.user && (result.user.displayName || result.user.email)) || '';
      try {
        await signOut(auth);
      } catch (e) {
        // TP Browser has what it needs
      }
      if (platform === 'android' && via === 'tab') {
        // Already inside TP Browser: it notices this page and finishes signing in.
        location.replace(DONE + '#c=' + box);
        return;
      }
      if (desktop) {
        // TP Browser on this computer finishes signing in by itself.
        say('✓ Signed in' + (who ? ' as ' + who : ''), 'Going back to TP Browser…');
        button('Back to TP Browser', { href: backLink(box) });
        $('fine').textContent = 'If nothing happens, click the button.';
        location.href = backLink(box);
        return;
      }
      say('✓ Signed in' + (who ? ' as ' + who : ''), 'Last step: go back to TP Browser to finish.');
      button('Back to TP Browser', { href: backLink(box) });
      $('fine').textContent = platform === 'ios' ? 'If Safari asks, tap Open.' : 'If Chrome asks, choose TP Browser.';
    }).catch((e) => {
      const code = (e && e.code) || '';
      let text = 'Something went wrong (' + code + '). Please try again.';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') text = 'The Google window was closed. Try again when you’re ready.';
      else if (code === 'auth/popup-blocked') text = 'Your browser blocked the Google window. Tap the button again.';
      else if (code === 'auth/network-request-failed') text = 'You’re offline. Check your internet and try again.';
      else if (code === 'auth/unauthorized-domain' || code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') text = 'TP accounts aren’t fully set up yet. Please try again soon.';
      say('Couldn’t sign in', text);
      button('Try again', { onclick: start });
    });
  };
  say('Sign in to TP Browser', 'Use your Google account. Your favorites and settings then follow you to every device where you sign in, and you can add friends.', 'TP Browser never sees your Google password.');
  button('Continue with Google', { onclick: start });
}

main();
