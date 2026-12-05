/*
 * If Supabase sends a password-recovery link to the site root (Site URL),
 * forward it to the reset page before anything else consumes the token.
 */
(function () {
  var hash = window.location.hash || '';
  var search = window.location.search || '';
  if (/type=recovery/.test(hash) || /type=recovery/.test(search)) {
    window.location.replace('reset-password.html' + search + hash);
  }
})();
