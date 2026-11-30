// The first-open language question (components/language-chooser.tsx).

/** Set once a language has been picked here (a year): the question isn't asked again. */
export const LANGUAGE_CHOSEN_COOKIE = "lang_chosen";

/**
 * Run in the page head: reveals the chooser only when no language
 * has been picked yet, so there's no flash for everyone else. And
 * remembers the language of the page being read, for a year, so a link or
 * an app start without a language opens in it (people whose cookie was
 * still a session one are put right on their next page).
 */
export const LANGUAGE_ASK_SCRIPT = `
(function () {
  try {
    if (document.cookie.indexOf('${LANGUAGE_CHOSEN_COOKIE}=') === -1) document.documentElement.setAttribute('data-lang-ask', '');
    var lang = document.documentElement.lang;
    if (lang === 'ar' || lang === 'en') document.cookie = 'NEXT_LOCALE=' + lang + '; path=/; max-age=31536000; samesite=lax';
  } catch (e) {}
})();
`;

