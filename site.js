"use strict";
// French for French speakers, English for everyone else; the switch is remembered on this device. Not under
// "scallenger.": the game shares this origin, and its telemetry reads those keys as "already installed".
function setLang(lang) {
    document.documentElement.lang = lang;
    for (const el of document.querySelectorAll("[data-lang]")) el.classList.toggle("on", el.dataset.lang === lang);
}
let lang = "en";
try { lang = localStorage.getItem("site.lang") || (navigator.language || "").slice(0, 2); } catch {}
setLang(lang === "fr" ? "fr" : "en");
for (const b of document.querySelectorAll("[data-switch]")) b.addEventListener("click", () => {
    setLang(b.dataset.switch);
    try { localStorage.setItem("site.lang", b.dataset.switch); } catch {}
});
