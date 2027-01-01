import re
R='/tmp/wolf/repo/'
def sub(f,prs):
    s=open(R+f).read()
    for a,b in prs:
        assert s.count(a)>=1,(f,a[:70]); s=s.replace(a,b,1)
    open(R+f,'w').write(s)
sub('index.html',[('<script src="bets.js?v=313"></script>','<script src="bets.js?v=313"></script>\n<script src="wolf.js?v=313"></script>'),
 ('<div id="skins" class="livebd"></div>','<div id="wolf" class="livebd"></div>\n    <div id="skins" class="livebd"></div>'),
 ("    if (window.skinsHtml) try","    if (window.wolfDraw) try { wolfDraw(); } catch (x) { console.error(x); }\n    if (window.skinsHtml) try")])
sub('bets.js',[("skins: 'Skins', team: 'Team'","skins: 'Skins', wolf: 'Wolf', team: 'Team'"),("Number(p.skins) ||","Number(p.skins) || Number(p.wolf) ||")])
sub('tonight.js',[("    ['lputt', 'hputt'].forEach(function (k) { if (spn[k])","    var wfn = window.wolfNight ? wolfNight(d) : null; if (wfn && wfn.done && y in wfn.won) add('wolf', wfn.won[y], wfn.paid);\n    ['lputt', 'hputt'].forEach(function (k) { if (spn[k])"),
 ("if (skB) out.push(skinsTile(skB, y));","if (skB) out.push(skinsTile(skB, y)); var wfB = window.wolfNight ? wolfNight(d) : null; if (wfB && y in wfB.pts) out.push(wolfTile(wfB, y, tile));"),
 (", pK = teamOnly(d) ? 0 : potOf(d, 'skins') * (d.cards || []).length * cntB('skins'),",", pK = teamOnly(d) ? 0 : potOf(d, 'skins') * (d.cards || []).length * cntB('skins'), pW = potOf(d, 'wolf') * (d.cards || []).length,"),
 ("pT || pL || pK || pS) out","pT || pL || pK || pS || pW) out"),("money(pT + pL + pK + pS), money((pT + pL + pK + pS) /","money(pT + pL + pK + pS + pW), money((pT + pL + pK + pS + pW) /"),
 ("pK ? 'skins ' + money(potOf(d, 'skins') * cntB('skins')) : '',","pK ? 'skins ' + money(potOf(d, 'skins') * cntB('skins')) : '', pW ? 'wolf ' + money(potOf(d, 'wolf')) : '',")])
sub('night.js',[("lputt: ['Low putts', 'Fewest","wolf: ['Wolf', 'One man picks a partner each hole, or goes alone'], lputt: ['Low putts', 'Fewest"),
 ("k === 'skins' || k === 'six')) return 'Own ball only';","k === 'skins' || k === 'wolf' || k === 'six')) return 'Own ball only';\n    if (k === 'wolf') return n < 3 || n > 5 ? 'Needs 3, 4 or 5 players' : '';"),
 ("S.six = keep(S.six);","S.six = keep(S.six); S.wolf = keep(S.wolf);"),("six: [], cut","six: [], wolf: [], cut"),
 ("lv('six') && 'six']","lv('six') && 'six', lv('wolf') && 'wolf']"),
 ("['low', 'skins', 'lputt', 'hputt'].forEach(function (k) { if (p[k]","if (c.wolf) S0.wolf = c.wolf.slice(); ['low', 'skins', 'wolf', 'lputt', 'hputt'].forEach(function (k) { if (p[k]"),
 ("['low', 'skins', 'lputt', 'hputt'].forEach(function (k) { var b = lv(k); pots[k]","['low', 'skins', 'wolf', 'lputt', 'hputt'].forEach(function (k) { var b = lv(k); pots[k]"),
 ("var cfg = { fmt: S.fmt,","var cfg = { wolf: lv('wolf') ? S.wolf : undefined, fmt: S.fmt,"),
 ("if (S.nine === '18' && k !== 'six'","if (S.nine === '18' && k !== 'six' && k !== 'wolf'"),
 (", split by skins won.') : '') : '');",", split by skins won.') : '') : k === 'wolf' ? fine((b.amt ? '$' + b.amt * S.men.length + ' pot. ' : '') + 'Most points takes it, ties split it. You set who\u2019s the wolf first on the next step.') : '');"),
 ("['h2h', 'low', 'skins', 'lputt', 'hputt'].filter","['h2h', 'low', 'skins', 'wolf', 'lputt', 'hputt'].filter"),
 ("six: 'Who starts with whom?' }","six: 'Who starts with whom?', wolf: 'Who\u2019s the wolf first?' }"),("six: 'Partners' }","six: 'Partners', wolf: 'Wolf' }"),
 ("amt('lputt', 'low putts');","amt('wolf', 'wolf'); amt('lputt', 'low putts');"),
 ("    six: function () {","""    wolf: function () {
      var q = S.wolf, n = q.length, a = SPAN[S.nine][0], z = SPAN[S.nine][1], tot = z - a + 1, full = Math.floor(tot / n) * n, left = []; for (var k = a + full; k <= z; k++) left.push(k);
      return swapHelp(q) + '<div class="wfo">' + q.map(function (p, i) { var hs = []; for (var h0 = a + i; h0 < a + full; h0 += n) hs.push(h0); return '<button type="button" class="su-pl' + (S.sel === i ? ' on' : '') + '" data-ns="sw:wolf:' + i + '" aria-pressed="' + (S.sel === i) + '"><i>' + (i + 1) + '</i><b>' + e(p) + '</b><span>Holes ' + hs.join(', ') + '</span></button>'; }).join('') + '</div>' +
        (left.length ? '<div class="nw-note">' + (left.length > 1 ? 'Holes ' : 'Hole ') + J(left.map(String)) + ': whoever is in last place is the wolf.</div>' : '') + '<button type="button" class="su-btn2" data-ns="mixup:wolf">Shuffle</button>' +
        h('Points on each hole') + '<div class="card su-rev">' + [['Wolf and partner win', '2 each'], ['The other side wins', '3 each'], ['Wolf wins alone', '4'], ['Wolf loses alone', '1 each for the rest'], ['Tied hole', 'No points']].map(function (r) { return '<div><span>' + r[0] + '</span><b>' + r[1] + '</b></div>'; }).join('') + '</div>' + fine('The best net ball on each side counts. In GSPro, turn off Play out hole.');
    },
    six: function () {""")])
sub('testapp/madeup.js',[("if (c.sides === 'six') cfg.six","if (c.wolf) cfg.wolf = c.wolf; if (c.sides === 'six') cfg.six")])
