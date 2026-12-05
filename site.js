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
    hook();
});

// The home page's hook: which came first? Each pair is [the earlier, the later], both in the game's cards of that
// edition, so a Scallenger expert knows the answer. A random first pair, then the others in order, the two answers
// in random order. Paused while the page is hidden; with reduced motion, one random question, no reveal.
const HOOKS = {
    fr: [
        ["les requins", "les arbres"], ["les dinosaures", "les fleurs"],
        ["l’université de Cambridge", "Mexico"], ["le briquet", "l’allumette"],
        ["Frankenstein", "la photographie"], ["le fax", "le téléphone"], ["Nintendo", "la Ford T"],
        ["le Coca-Cola", "la tour Eiffel"], ["la Joconde volée", "le naufrage du Titanic"],
        ["la télévision", "le pain de mie tranché"], ["Mickey", "Tintin"], ["le premier jeu vidéo", "Youri Gagarine"],
        ["la pilule", "Barbie"], ["Astérix", "les Beatles"], ["Apple", "Star Wars"], ["le Web", "le premier SMS"],
        ["Twitter", "l’iPhone"], ["le Rubik’s Cube", "le Minitel"],
    ],
    en: [
        ["sharks", "trees"], ["dinosaurs", "flowers"], ["Cambridge University", "Mexico City"],
        ["the lighter", "the match"], ["Frankenstein", "photography"], ["the fax", "the telephone"],
        ["Nintendo", "the Model T Ford"], ["Coca-Cola", "the Eiffel Tower"],
        ["the Mona Lisa theft", "the sinking of the Titanic"], ["television", "sliced bread"],
        ["Mickey Mouse", "Tintin"], ["the first video game", "Yuri Gagarin"], ["the Pill", "Barbie"],
        ["Asterix", "the Beatles"], ["Apple", "Star Wars"], ["the Web", "the first text message"],
        ["Twitter", "the iPhone"], ["the FA Cup", "the telephone"], ["the BBC", "sliced bread"],
    ],
};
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
    const line = document.querySelector(".line.on");
    if (!line) return;
    const pairs = HOOKS[document.documentElement.lang];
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
hook();
