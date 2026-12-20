export const THEME_KEY = 'de-theme'

/**
 * Runs before first paint (injected in <head>) so the chosen theme is applied
 * without a flash. The site is dark unless the visitor has chosen light with
 * the toggle.
 */
export const themeInitScript = `(function(){try{var s=localStorage.getItem('${THEME_KEY}');var d=s!=='light';var e=document.documentElement;e.classList.toggle('dark',d);e.style.colorScheme=d?'dark':'light';}catch(e){}})();`
