// Normally TP Browser picks this address up before the page ever loads. If a browser shows it instead,
// this button hands it to TP Browser.
(function () {
  var here = location.href;
  var b = document.getElementById('back');
  if (/Android/i.test(navigator.userAgent)) {
    b.href = 'intent://' + here.replace(/^https:\/\//, '') + '#Intent;scheme=https;package=com.tonpoon.tpbrowser;end';
  } else {
    b.href = 'tpbrowser://open?url=' + encodeURIComponent(here);
  }
})();
