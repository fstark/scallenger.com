"use strict";

// Game logic only (no DOM), also run by scallenger.com's pages (site/build.py). State is a plain object so it can be saved as JSON.
const Scallenger = (() => {
    // The player colours, by index (games store the index); their names are UI strings (see ui.js).
    const COLORS = ["blue", "orange", "pink", "green"];
    const SYSTEM_PLAYER = -1;

    function shuffle(items) {
        for (let i = items.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [items[i], items[j]] = [items[j], items[i]];
        }
        return items;
    }

    function availablePoints(cardsPlayed) {
        return Math.floor(cardsPlayed / 6) + 1;
    }

    // A fact's colour, from its level 00 to 99 (facts/guide.md): 0 green below 33, 1 blue below 66, 2 red; null when
    // it has none.
    const colourOf = level => typeof level !== "number" ? null : level < 33 ? 0 : level < 66 ? 1 : 2;

    // The card draw (docs/game.md#the-card-draw): the colour of each round, easiest first. Half the rounds are green
    // (rounded up), the rest two thirds blue and one third red: 6 rounds give 3, 2 and 1.
    function drawSchedule(rounds) {
        const green = Math.ceil(rounds / 2);
        const red = Math.round((rounds - green) / 3);
        return [...Array(green).fill(0), ...Array(rounds - green - red).fill(1), ...Array(red).fill(2)];
    }

    // The second board card (docs/game.md#the-card-draw), taken out of a shuffled pool: the next one at least
    // BOARD_APART years from the first board card, or the farthest there is.
    const BOARD_APART = 10;
    function apart(pool, first) {
        if (!first || !pool.length) return undefined;
        const gap = i => Math.abs(pool[i][1] - first[1]);
        let pick = pool.length - 1;
        for (let i = pool.length - 1; i >= 0; i--) {
            if (gap(i) >= BOARD_APART) { pick = i; break; }
            if (gap(i) > gap(pick)) pick = i;
        }
        return pool.splice(pick, 1)[0];
    }

    // The facts of a game, the two board cards first: every player of a round gets a card of that round's colour, and
    // the board cards are green. A colour that runs out (no theme is that short) gives way to blue, the middle one, then
    // to the other; facts with no level come last.
    function drawByLevel(facts, cardCount, players) {
        const pools = [[], [], []];
        const rest = [];
        for (const f of shuffle(facts.slice())) (colourOf(f[3]) === null ? rest : pools[colourOf(f[3])]).push(f);
        const pool = c => [c, 1, 0, 2].map(k => pools[k]).find(p => p.length) ?? rest;
        const take = c => pool(c).pop();
        const first = take(0);
        const board = [first, apart(pool(0), first)];
        const colours = drawSchedule(cardCount / players.length).flatMap(c => Array(players.length).fill(c));
        return [...board, ...colours.map(take)].filter(Boolean);
    }

    function drawAtRandom(facts, cardCount) {
        const pool = shuffle(facts.slice());
        const first = pool.pop();
        return [first, apart(pool, first), ...pool.slice(0, cardCount)].filter(Boolean);
    }

    // facts: array of [id, year, text, level?]; players: color indices, in play order (the order they were picked).
    // draw: "levels" (drawByLevel), or "random" for any card at random (testers' random flag, docs/game.md#testers).
    function newGame(theme, facts, cardCount, players, draw = "levels") {
        const levels = draw !== "random";
        const drawn = levels ? drawByLevel(facts, cardCount, players) : drawAtRandom(facts, cardCount);
        // Each card keeps its level, shown as 1 to 3 stars (docs/ui.md#cards); a fact without one has none.
        const deck = drawn.map(([id, year, text, level]) => ({ id, year, text, ...(typeof level === "number" ? { level } : {}) }));
        const board = deck.splice(0, 2)
            .map(f => ({ ...f, player: SYSTEM_PLAYER, round: -1, points: 0, max: 0 }))
            .sort((a, b) => b.year - a.year);
        const s = {
            theme,
            cardCount,
            players: [...players],
            board,
            deck,
            turn: 0,
            round: 0,
            available: 0,
            last: null,
            over: false,
            // "levels" or "random". A game saved before 0.9.56 has none (drawn at random) or "draw" (by level); one saved
            // by 0.9.57 has no card levels (no stars then).
            draw: levels ? "levels" : "random",
        };
        s.available = roundPoints(s);
        return s;
    }

    const currentPlayer = s => s.players[s.turn % s.players.length];
    const currentCard = s => s.deck[0];
    const totalRounds = s => s.cardCount / s.players.length;
    // The last round is quitte ou double: doubled points, all or nothing (docs/game.md#last-round-quitte-ou-double).
    const isLastRound = s => !s.over && s.round === totalRounds(s) - 1;
    const roundPoints = s => availablePoints(s.turn) * (isLastRound(s) ? 2 : 1);

    // Moves a card from the chosen gap to its correct gap. A group of identical dates is one move;
    // a group made only of cards placed this round is free. Steps list each group jumped, in order.
    // off: the moves, signed: + the card was placed too high (dated too recent), − too low (too old).
    function locate(board, year, gap, round) {
        let index = gap;
        let moves = 0;
        const steps = [];
        while (index > 0 && board[index - 1].year < year) {
            const y = board[index - 1].year;
            const start = index;
            let counts = false;
            while (index > 0 && board[index - 1].year === y) {
                if (board[index - 1].round !== round) counts = true;
                index--;
            }
            if (counts) moves++;
            steps.push({ count: start - index, cost: counts });
        }
        const up = moves;
        while (index < board.length && board[index].year > year) {
            const y = board[index].year;
            const start = index;
            let counts = false;
            while (index < board.length && board[index].year === y) {
                if (board[index].round !== round) counts = true;
                index++;
            }
            if (counts) moves++;
            steps.push({ count: index - start, cost: counts });
        }
        return { index, moves, off: (moves - up) - up, steps };
    }

    function play(s, gap) {
        const card = currentCard(s);
        const player = currentPlayer(s);
        const { index, moves, off, steps } = locate(s.board, card.year, gap, s.round);
        const points = isLastRound(s) ? (moves ? 0 : s.available) : Math.max(0, s.available - moves);
        s.board.splice(index, 0, { ...card, player, round: s.round, points, max: s.available, off });
        s.deck.shift();
        s.last = { index, player };
        return { index, steps };
    }

    // s.last is kept so the next card can show the previous result.
    function next(s) {
        s.turn++;
        if (s.turn >= s.cardCount) {
            s.over = true;
            s.round++;
        } else if (s.turn % s.players.length === 0) {
            s.round++;
            s.available = roundPoints(s);
        }
    }

    function outcome(card) {
        if (card.points === card.max) return "perfect";
        return card.points > 0 ? "imperfect" : "failed";
    }

    function scores(s) {
        const res = {};
        for (const p of s.players) {
            res[p] = { total: 0, inRound: 0, played: false, perfect: 0, imperfect: 0, failed: 0 };
        }
        for (const c of s.board) {
            const r = res[c.player];
            if (!r) continue;
            if (c.round === s.round) {
                r.inRound += c.points;
                r.played = true;
            } else {
                r.total += c.points;
            }
            r[outcome(c)]++;
        }
        return res;
    }

    // Sorted by total, perfect, imperfect; equal rows share the same rank.
    // Winners are decided on the total alone: every player with the best total has rank 0.
    function ranking(s) {
        const sc = scores(s);
        const rows = s.players.map(p => ({ player: p, ...sc[p], total: sc[p].total + sc[p].inRound }));
        rows.sort((a, b) => b.total - a.total || b.perfect - a.perfect || b.imperfect - a.imperfect);
        rows.forEach((r, i) => {
            const prev = rows[i - 1];
            r.rank = r.total === rows[0].total ? 0
                : prev && prev.total === r.total && prev.perfect === r.perfect && prev.imperfect === r.imperfect
                    ? prev.rank : i;
        });
        return rows;
    }

    // What a player can still win (docs/game.md#player-details): the points of each turn left to them, in order, the
    // last one doubled (quitte ou double); empty once they have played their last card.
    function toWin(s, player) {
        const n = s.players.length, rounds = totalRounds(s);
        const played = s.board.some(c => c.player === player && c.round === s.round);
        const left = [];
        for (let r = s.over ? rounds : s.round + (played ? 1 : 0); r < rounds; r++) {
            left.push(availablePoints(r * n) * (r === rounds - 1 ? 2 : 1));
        }
        return left;
    }

    // A game in numbers, finished or abandoned, for the statistics (docs/telemetry.md#games):
    // round: rounds completed; max: the most one player could score (the first player's, who has played the most);
    // scores: every player's total, in ranking order; before: the same players' totals before the last round, once
    // it is played (null otherwise); perfect, imperfect, failed: the placements of the whole game; cards: every card
    // placed, in play order (round, then turn): id, off (see locate) and points; null when a card has no off (a save
    // from before it was kept).
    function summary(s) {
        const rows = ranking(s);
        const cardsOf = p => s.board.filter(c => c.player === p);
        const sum = (cards, key) => cards.reduce((total, c) => total + c[key], 0);
        const last = totalRounds(s) - 1;
        const placed = s.board.filter(c => c.player !== SYSTEM_PLAYER)
            .sort((a, b) => a.round - b.round || s.players.indexOf(a.player) - s.players.indexOf(b.player));
        return {
            round: s.round,
            max: sum(cardsOf(s.players[0]), "max"),
            scores: rows.map(r => r.total),
            before: s.over ? rows.map(r => sum(cardsOf(r.player).filter(c => c.round < last), "points")) : null,
            perfect: sum(rows, "perfect"),
            imperfect: sum(rows, "imperfect"),
            failed: sum(rows, "failed"),
            cards: placed.every(c => typeof c.off === "number") ? placed.map(c => ({ id: c.id, off: c.off, points: c.points })) : null,
        };
    }

    // The edition a device gets first, its flag on top (facts/editions.txt; also scallenger.com's, see site/site.js).
    // languages: the browser's, most wanted first (navigator.languages); homes: {edition: [tags]} in editions.txt
    // order; available: the editions that can be offered (playable in the app, with a page on the site). For each
    // language in turn: the edition with that id, then the one listing that tag, then the one listing its language
    // alone; when no language finds one, the edition listing *.
    function homeEdition(languages, homes, available) {
        const ids = Object.keys(homes).filter(id => available.includes(id));
        const same = (a, b) => a.toLowerCase() === b.toLowerCase();
        const listing = tag => ids.find(id => homes[id].some(t => same(t, tag)));
        for (const language of languages || []) {
            const found = ids.find(id => same(id, language)) || listing(language) || listing(language.split("-")[0]);
            if (found) return found;
        }
        return listing("*") || ids[0];
    }

    // The editions as offered: the home edition first, then editions.txt order.
    function editionOrder(ids, home) {
        return ids.includes(home) ? [home, ...ids.filter(id => id !== home)] : ids;
    }

    return {
        COLORS, availablePoints, homeEdition, editionOrder, colourOf, drawSchedule, newGame, currentPlayer, currentCard,
        totalRounds, isLastRound, locate, play, next, outcome, scores, ranking, toWin, summary,
    };
})();

if (typeof module !== "undefined") module.exports = Scallenger;
