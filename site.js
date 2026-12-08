"use strict";
// scallenger.com's pages (docs/ui.md#home-page). Their data, from build.py: {edition: this page's (null on the root
// pages, which only send the visitor on), page: where a root page sends to (index or privacy), homes: who gets each
// edition first (facts/editions.txt), pages: the editions with a page, in editions.txt order, band: {edition: the band
// that offers it}, hooks: this edition's [earlier, later] pairs}.
const DATA = JSON.parse(document.getElementById("site-data").textContent);
// The edition chosen with the sticker, remembered on this device; the game reads it too, to put its flag on top. Not
// under "scallenger.": the game's telemetry reads those keys as "already installed".
const CHOICE = "site.edition", BAND_OFF = "site.band";
const store = {
    get(key) { try { return localStorage.getItem(key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch {} },
};
// The visitor's edition: the one chosen here, otherwise the browser's languages (homeEdition in game.js). Before 0.9.49
// the site was French or English (site.lang).
function visitorEdition() {
    const old = { fr: "fr-FR", en: "en-GB" }[store.get("site.lang")];
    if (old && !store.get(CHOICE)) store.set(CHOICE, old);
    const chosen = store.get(CHOICE);
    if (DATA.pages.includes(chosen)) return chosen;
    return Scallenger.homeEdition(navigator.languages || [navigator.language || ""], DATA.homes, DATA.pages);
}
const pageOf = id => `${id.toLowerCase()}/`;

if (!DATA.edition) {
    // scallenger.com/ and its old privacy.html: on to the visitor's edition.
    location.replace(pageOf(visitorEdition()) + (DATA.page === "privacy" ? "privacy.html" : "") + location.hash);
} else {
    const visitor = visitorEdition();
    // The visitor's edition first, in the menu and in the editions card, as on the game's editions screen.
    for (const list of document.querySelectorAll(".menu, .editions")) {
        const row = list.querySelector(`[data-edition="${visitor}"]`);
        if (row) list.prepend(row);
    }
    // The sticker's menu. A tap on an edition remembers it.
    const sticker = document.querySelector(".sticker"), menu = document.querySelector(".menu");
    const open = on => { menu.hidden = !on; sticker.setAttribute("aria-expanded", on); };
    sticker.addEventListener("click", event => { event.stopPropagation(); open(menu.hidden); });
    document.addEventListener("click", event => { if (!menu.contains(event.target)) open(false); });
    document.addEventListener("keydown", event => { if (event.key === "Escape") open(false); });
    for (const link of document.querySelectorAll("[data-edition] a, a[data-edition]"))
        link.addEventListener("click", () => store.set(CHOICE, link.closest("[data-edition]").dataset.edition));
    // Someone else's page (a shared link): a band offers the visitor's, once.
    const band = document.querySelector(".band");
    if (visitor !== DATA.edition && store.get(BAND_OFF) !== "off") {
        const link = band.querySelector("a");
        link.href = `../${pageOf(visitor)}`;
        link.lang = visitor;
        link.dataset.edition = visitor;
        band.querySelector("use").setAttribute("href", `#flag-${visitor}`);
        band.querySelector(".msg").textContent = DATA.band[visitor];
        link.addEventListener("click", () => store.set(CHOICE, visitor));
        band.querySelector(".close").addEventListener("click", () => { band.hidden = true; store.set(BAND_OFF, "off"); });
        band.hidden = false;
    }
}

// The home page's hook: which came first? Each pair is [the earlier, the later], both in the game's cards of that
// edition, so a Scallenger expert knows the answer. A random first pair, then the others in order, the two answers
// in random order. Paused while the page is hidden; with reduced motion, one random question, no reveal.
const THINK = 3800, HOLD = 2600, FADE = 500;
let run = 0;
const wait = ms => new Promise(done => setTimeout(done, ms));
// Waits ms of visible time: the clock stops while the page is hidden.
async function visibleWait(ms) {
    while (ms > 0) {
        if (document.hidden) await new Promise(done => document.addEventListener("visibilitychange", done, { once: true }));
        const step = Math.min(ms, 250);
        await wait(step);
        ms -= step;
    }
}
function show(line, [first, second]) {
    const [a, b] = line.querySelectorAll(".answer");
    const swap = Math.random() < .5;
    [a.textContent, b.textContent] = swap ? [second, first] : [first, second];
    (swap ? b : a).className = "answer first";
    (swap ? a : b).className = "answer second";
}
// The hook's height: its tallest question at this width, so the text below never moves.
function fit(line, pairs) {
    const hook = line.parentElement;
    const answers = [...line.querySelectorAll(".answer")];
    const kept = answers.map(a => [a.textContent, a.className]);
    hook.style.minHeight = "";
    let tallest = 0;
    for (const pair of pairs) {
        [answers[0].textContent, answers[1].textContent] = pair;
        tallest = Math.max(tallest, line.offsetHeight);
    }
    answers.forEach((a, i) => [a.textContent, a.className] = kept[i]);
    hook.style.minHeight = `${tallest}px`;
}
async function hook() {
    const id = ++run;
    const line = document.querySelector(".line");
    if (!line) return;
    const pairs = DATA.hooks;
    let i = Math.floor(Math.random() * pairs.length);
    line.classList.remove("revealed", "out");
    show(line, pairs[i]);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    await document.fonts.ready;
    fit(line, pairs);
    onresize = () => fit(line, pairs);
    for (;;) {
        await visibleWait(THINK);
        if (id !== run) return;
        line.classList.add("revealed");
        await visibleWait(HOLD);
        if (id !== run) return;
        line.classList.add("out");
        await wait(FADE);
        if (id !== run) return;
        i = (i + 1) % pairs.length;
        show(line, pairs[i]);
        line.classList.remove("revealed", "out");
    }
}
if (DATA.edition) hook();
