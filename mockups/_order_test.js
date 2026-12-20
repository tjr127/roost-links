const REMOTE = [
    "Jeff"
];
const MODES = [
    "off",
    "watch",
    "on"
], TVS = [
    "auto",
    "strip",
    "mid",
    "fin",
    "none"
];
function fresh(old, night) {
    return {
        night,
        mode: old && MODES.includes(old.mode) ? old.mode : "off",
        tv: "auto",
        remote: REMOTE.slice(),
        groups: null,
        grp: "auto",
        gspro: null,
        gsproAt: 0,
        orders: {},
        locks: {},
        manual: {},
        done: {},
        stop: null,
        watch: {
            ok: 0,
            n: 0
        },
        boothAt: old?.boothAt || 0
    };
}
function facts(s, rows) {
    const by = {}, holes = [], card = [];
    for (const r of rows){
        if (!by[r.name]) {
            by[r.name] = {};
            card.push(r.name);
        }
        by[r.name][r.hole] = r;
        if (!holes.includes(r.hole)) holes.push(r.hole);
    }
    holes.sort((a, b)=>a - b);
    const scored = (n, h)=>by[n]?.[h]?.gross != null;
    const fin = (n, h)=>scored(n, h) || (s.done[n] || []).includes(h);
    const net = (n, h)=>scored(n, h) && by[n][h].net != null ? Number(by[n][h].net) : null;
    return {
        by,
        holes,
        card,
        scored,
        fin,
        net
    };
}
function group(s, f, now) {
    const on = (a)=>(a || []).filter((n, i)=>f.card.includes(n) && a.indexOf(n) === i);
    const g = s.groups, e = on(g?.early), l = on(g?.late);
    if (s.grp === "early" && e.length) return {
        names: e,
        which: "early"
    };
    if (s.grp === "late" && l.length) return {
        names: l,
        which: "late"
    };
    const live = now - (s.gsproAt || 0) < 30 * 60000 ? on(s.gspro) : [];
    if (live.length) return {
        names: live,
        which: "gspro"
    };
    if (e.length || l.length) {
        const over = (a)=>a.every((n)=>f.holes.every((h)=>f.fin(n, h)));
        return !e.length || l.length && over(e) ? {
            names: l,
            which: "late"
        } : {
            names: e,
            which: "early"
        };
    }
    return {
        names: f.card.slice(),
        which: "card"
    };
}
const locked = (s, f, G, h)=>!!s.orders[h] && (!!s.locks[h] || G.some((n)=>f.fin(n, h)));
function order(s, f, G, h) {
    const keep = (a)=>a.filter((n)=>G.includes(n)).concat(G.filter((n)=>!a.includes(n)));
    if (locked(s, f, G, h)) return keep(s.orders[h]);
    const i = f.holes.indexOf(h);
    if (i <= 0) return G.slice();
    const p = f.holes[i - 1], base = order(s, f, G, p), v = (n)=>f.net(n, p) ?? 999;
    return base.map((n, k)=>({
            n,
            k
        })).sort((a, b)=>v(a.n) - v(b.n) || a.k - b.k).map((x)=>x.n);
}
function view(s, rows, now) {
    const f = facts(s, rows), g = group(s, f, now), G = g.names, remote = (n)=>s.remote.includes(n);
    const h = G.length ? f.holes.find((x)=>!G.every((n)=>f.fin(n, x))) ?? null : null;
    const jeff = REMOTE.filter((n)=>f.card.includes(n)).map((n)=>({
            name: n,
            local: !remote(n)
        }));
    const out = {
        ok: true,
        night: s.night,
        mode: s.mode,
        tv: s.tv,
        stop: s.stop,
        watch: s.watch,
        booth: now - (s.boothAt || 0) < 20000,
        clicking: s.mode === "on" && !s.stop,
        group: g.which,
        grp: s.grp,
        groups: s.groups,
        jeff,
        remote: s.remote.filter((n)=>G.includes(n)),
        hole: h,
        over: !!G.length && h === null,
        hitting: null,
        next: null,
        honor: null,
        manual: false,
        rows: []
    };
    if (h === null) return out;
    const o = order(s, f, G, h);
    if (!locked(s, f, G, h)) s.orders[h] = o;
    const i = f.holes.indexOf(h), p = i > 0 ? f.holes[i - 1] : null, left = o.filter((n)=>!f.fin(n, h));
    out.hitting = left[0];
    out.next = left[1] || null;
    out.manual = !!s.manual[h];
    out.prev = p;
    if (!out.next && i < f.holes.length - 1) {
        const rest = o.filter((n)=>n !== left[0] && f.net(n, h) !== null).sort((a, b)=>f.net(a, h) - f.net(b, h) || o.indexOf(a) - o.indexOf(b));
        if (rest.length) out.honor = {
            name: rest[0],
            net: f.net(rest[0], h),
            tie: o.indexOf(left[0]) < o.indexOf(rest[0])
        };
    }
    out.rows = o.map((n)=>({
            name: n,
            state: f.fin(n, h) ? "done" : n === out.hitting ? "hitting" : n === out.next ? "next" : "",
            prev: p === null ? null : f.net(n, p),
            net: f.net(n, h),
            remote: remote(n),
            marked: !f.scored(n, h) && f.fin(n, h)
        }));
    return out;
}
const bad = (error)=>({
        error
    });
function act(s, rows, now, b) {
    const op = String(b.op || ""), name = String(b.name || "");
    if (op === "mode") {
        if (!MODES.includes(b.mode)) return bad("Unknown setting");
        s.mode = b.mode;
        s.stop = null;
        return {};
    }
    if (op === "tv") {
        if (!TVS.includes(b.tv)) return bad("Unknown screen");
        s.tv = b.tv;
        return {};
    }
    if (op === "resume") {
        s.stop = null;
        return {};
    }
    if (op === "group") {
        if (![
            "auto",
            "early",
            "late"
        ].includes(b.grp)) return bad("Unknown group");
        s.grp = b.grp;
        return {};
    }
    if (op === "groups") {
        const l = (a)=>(Array.isArray(a) ? a : []).slice(0, 12).map((x)=>String(x).slice(0, 40));
        s.groups = {
            early: l(b.early),
            late: l(b.late)
        };
        return {};
    }
    if (op === "local") {
        if (!REMOTE.includes(name)) return bad("Only Jeff plays remotely");
        s.remote = s.remote.filter((n)=>n !== name).concat(b.on ? [] : [
            name
        ]);
        return {};
    }
    if (op === "undone") {
        s.done[name] = (s.done[name] || []).filter((x)=>x !== Number(b.hole));
        return {};
    }
    const v = view(s, rows, now), h = v.hole;
    if (h === null) return bad("Nobody is left to hit.");
    if (b.hole !== undefined && Number(b.hole) !== h) return bad("That hole is done. Here's the new order.");
    if (op === "honors") {
        delete s.orders[h];
        delete s.locks[h];
        delete s.manual[h];
        return {};
    }
    const o = v.rows.map((r)=>r.name), left = v.rows.filter((r)=>r.state !== "done").map((r)=>r.name);
    if (!left.includes(name)) return bad(o.includes(name) ? name + " already finished this hole." : name + " isn't in this group.");
    if (op === "done") {
        s.done[name] = (s.done[name] || []).concat(h);
        s.orders[h] = o;
        s.locks[h] = true;
        return {};
    }
    if (![
        "up",
        "next",
        "last"
    ].includes(op)) return bad("Unknown button");
    const rest = left.filter((n)=>n !== name);
    rest.splice(op === "up" ? 0 : op === "next" ? 1 : rest.length, 0, name);
    s.orders[h] = o.filter((n)=>!left.includes(n)).concat(rest);
    s.locks[h] = true;
    s.manual[h] = true;
    return {};
}
function booth(s, rows, now, b) {
    s.boothAt = now;
    if (Array.isArray(b.players) && b.players.length) {
        const l = b.players.slice(0, 12).map((x)=>String(x).slice(0, 40));
        if (JSON.stringify(l) !== JSON.stringify(s.gspro) || now - (s.gsproAt || 0) > 60000) {
            s.gspro = l;
            s.gsproAt = now;
        }
    }
    if (b.follow) act(s, rows, now, {
        op: "up",
        name: String(b.follow)
    });
    if (b.done) act(s, rows, now, {
        op: "done",
        name: String(b.done.name),
        hole: b.done.hole
    });
    if (b.shot) {
        const h = Number(b.shot.hole);
        const v = view(s, rows, now);
        if (v.hole === h && s.orders[h]) s.locks[h] = true;
    }
    if (b.stop) {
        s.stop = {
            note: String(b.stop).slice(0, 160),
            at: now
        };
    }
    if (typeof b.right === "boolean") {
        s.watch.n++;
        if (b.right) s.watch.ok++;
    }
}
;window.__ORD={fresh,view,act,booth};