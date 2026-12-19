// A TP friend link: https://kornchapattonpoon.github.io/tp-browser-updates/friend/#TP-XXXX-XXXX
(function () {
  var raw = decodeURIComponent((location.hash || '').slice(1) || (location.search.match(/[?&]c(?:ode)?=([^&]*)/) || [])[1] || '');
  var s = raw.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^TP(?=.{8}$)/, '');
  var ok = /^[2-9A-HJ-NP-Z]{8}$/.test(s);
  var code = ok ? 'TP-' + s.slice(0, 4) + '-' + s.slice(4) : '';
  document.getElementById('code').textContent = code || 'TP-····-····';
  var here = 'https://kornchapattonpoon.github.io/tp-browser-updates/friend/#' + code;
  var b = document.getElementById('open');
  if (!ok) {
    b.textContent = 'This link is missing its code';
    b.removeAttribute('href');
    return;
  }
  var mac = /Macintosh/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1); // (iPads say "Macintosh" too)
  var win = /Windows/.test(navigator.userAgent);
  if (/Android/i.test(navigator.userAgent)) {
    b.href = 'intent://' + here.replace(/^https:\/\//, '') + '#Intent;scheme=https;package=com.tonpoon.tpbrowser;end';
  } else if (mac || win) {
    // TP Browser for Mac and Windows: copy the code, then add it in TP Browser (or open this link in TP Browser).
    b.textContent = 'Copy code';
    b.removeAttribute('href');
    b.setAttribute('role', 'button');
    b.addEventListener('click', function () {
      var done = function () { b.textContent = 'Copied ✓'; };
      if (navigator.clipboard) navigator.clipboard.writeText(code).then(done, function () {});
    });
    var fine = document.querySelector('.fine');
    if (fine) fine.textContent = 'In TP Browser on your ' + (win ? 'PC' : 'Mac') + ': click the round button at the bottom of the sidebar › Add a friend, and paste the code. Or open this link in TP Browser.';
  } else {
    b.href = 'tpbrowser://open?url=' + encodeURIComponent(here);
  }
})();
