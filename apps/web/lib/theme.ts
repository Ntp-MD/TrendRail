/** Shared theme preference key: the toggle writes it, the boot script reads it. */
export const THEME_STORAGE_KEY = "theme";

/**
 * Inline theme bootstrap. Rendered in <body> before the page so the saved theme is
 * applied before first paint (no light flash on refresh) and on every route — including
 * pages that don't render the ThemeToggle (login, privacy, summary).
 */
export const THEME_BOOT_SCRIPT = `try{if(localStorage.getItem("${THEME_STORAGE_KEY}")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}`;
