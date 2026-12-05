// core.js — 麻雀のルール計算（画面に依存しない部分）
// 牌の表し方：id 0〜135（4枚ずつ）、種類 kind = id>>2（0-8 萬子 / 9-17 筒子 / 18-26 索子 / 27-33 東南西北白發中）
(function (root) {
'use strict';

const SUITS = 'mps';
const HONOR = ['東', '南', '西', '北', '白', '發', '中'];
const NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
const RED_IDS = [16, 52, 88]; // 赤五萬・赤五筒・赤五索

const kindOf = id => id >> 2;
const isRed = id => id === 16 || id === 52 || id === 88;
const isYaochu = k => k >= 27 || k % 9 === 0 || k % 9 === 8;
const suitOf = k => (k / 9) | 0;

function tileFile(id) {
  if (id >= 136) return 'f' + (id - 135);   // 花牌（春夏秋冬）
  const k = id >> 2;
  if (isRed(id)) return '0' + SUITS[suitOf(k)];
  return kindFile(k);
}
function kindFile(k) { return k < 27 ? (k % 9 + 1) + SUITS[suitOf(k)] : (k - 26) + 'z'; }
function kindName(k) { return k < 27 ? NUM[k % 9] + ['萬', '筒', '索'][suitOf(k)] : HONOR[k - 27]; }
function counts(ids) { const c = new Array(34).fill(0); for (const id of ids) c[id >> 2]++; return c; }
function sortIds(ids) { return ids.slice().sort((a, b) => (a >> 2) - (b >> 2) || a - b); }
function doraOf(k) {
  if (k < 27) return k % 9 === 8 ? k - 8 : k + 1;
  if (k < 31) return k === 30 ? 27 : k + 1;
  return k === 33 ? 31 : k + 1;
}

// ---------- 向聴数 ----------
function normalShanten(c, meldCount) {
  let best = 8;
  const cc = c.slice();
  function scan(i, m, t, p) {
    while (i < 34 && cc[i] === 0) i++;
    if (i >= 34) {
      const M = m + meldCount;
      let T = t;
      if (M + T > 4) T = 4 - M;
      const s = 8 - 2 * M - T - p;
      if (s < best) best = s;
      return;
    }
    const num = i < 27;
    if (cc[i] >= 3) { cc[i] -= 3; scan(i, m + 1, t, p); cc[i] += 3; }
    if (num && i % 9 <= 6 && cc[i + 1] && cc[i + 2]) {
      cc[i]--; cc[i + 1]--; cc[i + 2]--; scan(i, m + 1, t, p); cc[i]++; cc[i + 1]++; cc[i + 2]++;
    }
    if (cc[i] >= 2) {
      cc[i] -= 2;
      if (!p) scan(i, m, t, 1);
      scan(i, m, t + 1, p);
      cc[i] += 2;
    }
    if (num && i % 9 <= 7 && cc[i + 1]) { cc[i]--; cc[i + 1]--; scan(i, m, t + 1, p); cc[i]++; cc[i + 1]++; }
    if (num && i % 9 <= 6 && cc[i + 2]) { cc[i]--; cc[i + 2]--; scan(i, m, t + 1, p); cc[i]++; cc[i + 2]++; }
    const sv = cc[i]; cc[i] = 0; scan(i + 1, m, t, p); cc[i] = sv;
  }
  scan(0, 0, 0, 0);
  return best;
}
function chiitoiShanten(c) {
  let pairs = 0, kinds = 0;
  for (let k = 0; k < 34; k++) { if (c[k] >= 1) kinds++; if (c[k] >= 2) pairs++; }
  return 6 - pairs + Math.max(0, 7 - kinds);
}
const YAO = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
function kokushiShanten(c) {
  let n = 0, pair = 0;
  for (const k of YAO) { if (c[k] >= 1) n++; if (c[k] >= 2) pair = 1; }
  return 13 - n - pair;
}
function shanten(c, meldCount) {
  let s = normalShanten(c, meldCount);
  if (meldCount === 0) s = Math.min(s, chiitoiShanten(c), kokushiShanten(c));
  return s;
}
function shantenIds(ids, meldCount) { return shanten(counts(ids), meldCount); }

// 13枚（鳴き後は 13-3n 枚）の手で和了になる牌の種類
function waits(c, meldCount) {
  const w = [];
  for (let k = 0; k < 34; k++) {
    if (c[k] >= 4) continue;
    c[k]++;
    if (shanten(c, meldCount) === -1) w.push(k);
    c[k]--;
  }
  return w;
}

// ---------- 面子への分解 ----------
function decompose(c) {
  const out = [];
  const cc = c.slice();
  const sets = [];
  function rec(i, pair) {
    while (i < 34 && cc[i] === 0) i++;
    if (i === 34) { out.push({ pair, sets: sets.slice() }); return; }
    if (cc[i] >= 3) { cc[i] -= 3; sets.push({ type: 'pon', t: i }); rec(i, pair); sets.pop(); cc[i] += 3; }
    if (i < 27 && i % 9 <= 6 && cc[i + 1] && cc[i + 2]) {
      cc[i]--; cc[i + 1]--; cc[i + 2]--; sets.push({ type: 'chi', t: i }); rec(i, pair); sets.pop();
      cc[i]++; cc[i + 1]++; cc[i + 2]++;
    }
  }
  for (let p = 0; p < 34; p++) {
    if (cc[p] >= 2) { cc[p] -= 2; rec(0, p); cc[p] += 2; }
  }
  return out;
}

// ---------- 点数計算 ----------
function basePoints(han, fu, yakumanMult) {
  if (yakumanMult) return 8000 * yakumanMult;
  if (han >= 13) return 8000;
  if (han >= 11) return 6000;
  if (han >= 8) return 4000;
  if (han >= 6) return 3000;
  if (han >= 5) return 2000;
  return Math.min(fu * Math.pow(2, han + 2), 2000);
}
function limitName(base, yakumanMult) {
  if (yakumanMult) return yakumanMult > 1 ? yakumanMult + '倍役満' : '役満';
  if (base >= 8000) return '数え役満';
  if (base >= 6000) return '三倍満';
  if (base >= 4000) return '倍満';
  if (base >= 3000) return '跳満';
  if (base >= 2000) return '満貫';
  return '';
}
const up100 = x => Math.ceil(x / 100) * 100;
function payment(base, isDealer, tsumo) {
  if (tsumo) {
    if (isDealer) { const all = up100(base * 2); return { total: all * 3, all }; }
    const dealer = up100(base * 2), other = up100(base);
    return { total: dealer + other * 2, dealer, other };
  }
  return { total: up100(base * (isDealer ? 6 : 4)) };
}

/*
 o = {
   concealed: [ids]（和了牌を含む手の中の牌）, melds: [{type:'chi'|'pon'|'minkan'|'ankan'|'kakan', tiles:[ids]}],
   winId, tsumo, isDealer, seatWind(0-3), roundWind(0-3),
   riichi, doubleRiichi, ippatsu, haitei, houtei, rinshan, chankan, tenhou, chiihou,
   doraInd:[ids], uraInd:[ids]
 }
 返り値：役がなければ null
*/
function scoreWin(o) {
  const c = counts(o.concealed);
  const winK = o.winId >> 2;
  const melds = o.melds || [];
  const menzen = melds.every(m => m.type === 'ankan');
  const allIds = o.concealed.concat(...melds.map(m => m.tiles));
  const allC = counts(allIds);

  // 状況役
  const situ = [], situYm = [];
  if (o.tenhou) situYm.push(['天和', 1]);
  if (o.chiihou) situYm.push(['地和', 1]);
  if (o.doubleRiichi) situ.push(['ダブル立直', 2]); else if (o.riichi) situ.push(['立直', 1]);
  if (o.ippatsu) situ.push(['一発', 1]);
  if (menzen && o.tsumo) situ.push(['門前清自摸和', 1]);
  if (o.haitei) situ.push(['海底摸月', 1]);
  if (o.houtei) situ.push(['河底撈魚', 1]);
  if (o.rinshan) situ.push(['嶺上開花', 1]);
  if (o.chankan) situ.push(['槍槓', 1]);

  // 手牌全体で決まる役
  const suits = new Set(); let honors = false, allYao = true, noYao = true;
  for (let k = 0; k < 34; k++) {
    if (!allC[k]) continue;
    if (k >= 27) honors = true; else suits.add(suitOf(k));
    if (isYaochu(k)) noYao = false; else allYao = false;
  }
  const common = [], commonYm = [];
  if (noYao) common.push(['断幺九', 1]);
  if (suits.size === 1) {
    if (honors) common.push(['混一色', menzen ? 3 : 2]);
    else common.push(['清一色', menzen ? 6 : 5]);
  }
  if (suits.size === 0) commonYm.push(['字一色', 1]);
  if (allYao && suits.size > 0) {
    if (honors) common.push(['混老頭', 2]); else commonYm.push(['清老頭', 1]);
  }
  const GREEN = [19, 20, 21, 23, 25, 32];
  if (allC.every((n, k) => !n || GREEN.includes(k))) commonYm.push(['緑一色', 1]);

  const ctxSeat = 27 + o.seatWind, ctxRound = 27 + o.roundWind;
  const isYakuhaiKind = k => k >= 31 || k === ctxSeat || k === ctxRound;

  const cands = [];
  function finish(yaku, ym, fu, form) {
    if (ym.length) {
      const mult = ym.reduce((a, y) => a + y[1], 0);
      const base = basePoints(0, 0, mult);
      cands.push({ yaku: ym.map(y => ({ name: y[0], han: 0, yakuman: y[1] })), han: 0, fu, base, yakuman: mult, form, dora: 0, aka: 0, ura: 0 });
      return;
    }
    let han = yaku.reduce((a, y) => a + y[1], 0);
    if (han === 0) return;
    const list = yaku.map(y => ({ name: y[0], han: y[1] }));
    let dora = 0; for (const ind of o.doraInd || []) dora += allC[doraOf(ind >> 2)];
    let aka = 0; for (const id of allIds) if (isRed(id)) aka++;
    let ura = 0;
    if (o.riichi || o.doubleRiichi) for (const ind of o.uraInd || []) ura += allC[doraOf(ind >> 2)];
    if (dora) list.push({ name: 'ドラ', han: dora });
    if (aka) list.push({ name: '赤ドラ', han: aka });
    if (ura) list.push({ name: '裏ドラ', han: ura });
    const hana = o.flowers || 0;
    if (hana) list.push({ name: '花牌', han: hana });
    han += dora + aka + ura + hana;
    const base = basePoints(han, fu, 0);
    cands.push({ yaku: list, han, fu, base, yakuman: 0, form, dora, aka, ura });
  }

  const noMelds = melds.length === 0;
  // 国士無双
  if (noMelds && kokushiShanten(c) === -1) {
    finish([], [['国士無双', 1], ...situYm], 0, 'kokushi');
  }
  // 七対子
  if (noMelds && chiitoiShanten(c) === -1 && c.every(n => n === 0 || n === 2)) {
    finish([['七対子', 2], ...situ, ...common], [...situYm, ...commonYm], 25, 'chiitoi');
  }
  // 通常形
  // 九蓮宝燈の形
  let chuuren = false;
  if (noMelds && suits.size === 1 && !honors) {
    const s = [...suits][0] * 9;
    const need = [3, 1, 1, 1, 1, 1, 1, 1, 3];
    chuuren = need.every((n, i) => c[s + i] >= n);
  }
  for (const d of decompose(c)) {
    if (d.sets.length + melds.length !== 4) continue;
    const opts = [];
    if (d.pair === winK) opts.push({ type: 'tanki', idx: -1 });
    d.sets.forEach((s, i) => {
      if (s.type === 'pon' && s.t === winK) opts.push({ type: 'shanpon', idx: i });
      if (s.type === 'chi' && winK >= s.t && winK <= s.t + 2) {
        const pos = winK - s.t;
        let w = 'ryanmen';
        if (pos === 1) w = 'kanchan';
        else if (pos === 2 && s.t % 9 === 0) w = 'penchan';
        else if (pos === 0 && s.t % 9 === 6) w = 'penchan';
        opts.push({ type: w, idx: i });
      }
    });
    for (const wait of opts) {
      const sets = [];
      d.sets.forEach((s, i) => {
        const ronPon = s.type === 'pon' && wait.type === 'shanpon' && wait.idx === i && !o.tsumo;
        sets.push({ type: s.type, t: s.t, concealedTrip: s.type === 'pon' && !ronPon, kan: false });
      });
      for (const m of melds) {
        const ks = m.tiles.map(kindOf);
        const t = Math.min(...ks);
        sets.push({ type: m.type === 'chi' ? 'chi' : 'pon', t, concealedTrip: m.type === 'ankan', kan: m.type.indexOf('kan') >= 0 });
      }
      const pair = d.pair;
      const yaku = situ.slice(), ym = situYm.slice().concat(commonYm);
      const chis = sets.filter(s => s.type === 'chi'), pons = sets.filter(s => s.type === 'pon');
      const pinfu = menzen && chis.length === 4 && wait.type === 'ryanmen' && !isYakuhaiKind(pair);
      if (pinfu) yaku.push(['平和', 1]);
      yaku.push(...common);
      for (const p of pons) {
        if (p.t === 31) yaku.push(['役牌 白', 1]);
        if (p.t === 32) yaku.push(['役牌 發', 1]);
        if (p.t === 33) yaku.push(['役牌 中', 1]);
        if (p.t === ctxSeat) yaku.push(['自風 ' + HONOR[o.seatWind], 1]);
        if (p.t === ctxRound) yaku.push(['場風 ' + HONOR[o.roundWind], 1]);
      }
      if (menzen) {
        const m = {};
        chis.forEach(s => { m[s.t] = (m[s.t] || 0) + 1; });
        let n = 0; for (const k in m) n += Math.floor(m[k] / 2);
        if (n === 2) yaku.push(['二盃口', 3]); else if (n === 1) yaku.push(['一盃口', 1]);
      }
      const chiSet = new Set(chis.map(s => s.t)), ponSet = new Set(pons.map(s => s.t));
      for (let n = 0; n <= 6; n++) if (chiSet.has(n) && chiSet.has(n + 9) && chiSet.has(n + 18)) { yaku.push(['三色同順', menzen ? 2 : 1]); break; }
      for (let s = 0; s < 3; s++) if (chiSet.has(s * 9) && chiSet.has(s * 9 + 3) && chiSet.has(s * 9 + 6)) { yaku.push(['一気通貫', menzen ? 2 : 1]); break; }
      if (pons.length === 4) yaku.push(['対々和', 2]);
      const anko = pons.filter(s => s.concealedTrip).length;
      if (anko === 4) ym.push(['四暗刻', 1]); else if (anko === 3) yaku.push(['三暗刻', 2]);
      const kans = sets.filter(s => s.kan).length;
      if (kans === 4) ym.push(['四槓子', 1]); else if (kans === 3) yaku.push(['三槓子', 2]);
      for (let n = 0; n <= 8; n++) if (ponSet.has(n) && ponSet.has(n + 9) && ponSet.has(n + 18)) { yaku.push(['三色同刻', 2]); break; }
      const setYao = s => s.type === 'chi' ? (s.t % 9 === 0 || s.t % 9 === 6) : isYaochu(s.t);
      if (chis.length > 0 && sets.every(setYao) && isYaochu(pair)) {
        const anyHonor = pair >= 27 || pons.some(s => s.t >= 27);
        if (anyHonor) yaku.push(['混全帯幺九', menzen ? 2 : 1]); else yaku.push(['純全帯幺九', menzen ? 3 : 2]);
      }
      const dragonPons = pons.filter(s => s.t >= 31).length;
      if (dragonPons === 3) ym.push(['大三元', 1]); else if (dragonPons === 2 && pair >= 31) yaku.push(['小三元', 2]);
      const windPons = pons.filter(s => s.t >= 27 && s.t <= 30).length;
      if (windPons === 4) ym.push(['大四喜', 1]); else if (windPons === 3 && pair >= 27 && pair <= 30) ym.push(['小四喜', 1]);
      if (chuuren) ym.push(['九蓮宝燈', 1]);

      let fu;
      if (pinfu) fu = o.tsumo ? 20 : 30;
      else {
        fu = 20;
        if (menzen && !o.tsumo) fu += 10;
        if (o.tsumo) fu += 2;
        for (const p of pons) {
          let v = 2;
          if (isYaochu(p.t)) v *= 2;
          if (p.concealedTrip) v *= 2;
          if (p.kan) v *= 4;
          fu += v;
        }
        if (pair >= 31) fu += 2;
        if (pair === ctxSeat) fu += 2;
        if (pair === ctxRound) fu += 2;
        if (wait.type === 'kanchan' || wait.type === 'penchan' || wait.type === 'tanki') fu += 2;
        fu = Math.ceil(fu / 10) * 10;
        if (fu === 20) fu = 30;
      }
      finish(yaku, ym, fu, 'normal');
    }
  }
  if (!cands.length) return null;
  cands.sort((a, b) => b.base - a.base || b.han - a.han || b.fu - a.fu);
  const best = cands[0];
  best.limit = limitName(best.base, best.yakuman);
  return best;
}

// ---------- CPU の考え ----------
// 見えている牌（自分の手以外）を数えた visibleC を使って有効牌を数える
function discardCandidates(handIds, meldCount, visibleC, forbidden) {
  const c = counts(handIds);
  const res = [];
  const seen = new Set();
  for (const id of handIds) {
    const k = id >> 2;
    if (seen.has(k) || (forbidden && forbidden.has(k))) continue;
    seen.add(k);
    c[k]--;
    const sh = shanten(c, meldCount);
    let uk = 0;
    for (let t = 0; t < 34; t++) {
      if (c[t] >= 4) continue;
      c[t]++;
      if (shanten(c, meldCount) < sh) uk += Math.max(0, 4 - (visibleC[t] || 0) - (c[t] - 1) - (t === k ? 1 : 0));
      c[t]--;
    }
    c[k]++;
    res.push({ k, sh, uk });
  }
  return res;
}

// 立直者 opp に対する危険度（0=安全〜12）
function danger(k, opp, visibleAllC) {
  if (opp.safe.has(k)) return 0;
  if (k >= 27) {
    const v = visibleAllC[k];
    return v >= 3 ? 0 : v === 2 ? 2 : 6;
  }
  const n = k % 9 + 1;
  let d = (n === 1 || n === 9) ? 6 : (n === 2 || n === 8) ? 8 : 12;
  const lo = n <= 3 || opp.safe.has(k - 3);
  const hi = n >= 7 || opp.safe.has(k + 3);
  if (lo && hi) d *= 0.4;
  return d;
}

// 危険度（改良版）：両面・辺張・嵌張・単騎／シャンポンを、筋・壁（4枚見え）で減らして見積もる
function danger2(k, opp, visAll) {
  if (opp.safe.has(k)) return 0;
  if (k >= 27) { const v = visAll[k]; return v >= 3 ? 0.1 : v === 2 ? 1.2 : v === 1 ? 3 : 4; }
  const n = k % 9;
  const kabe = kk => visAll[kk] >= 4;
  let d = 0;
  if (n >= 3 && !opp.safe.has(k - 3) && !kabe(k - 1) && !kabe(k - 2)) d += 4.5;
  if (n <= 5 && !opp.safe.has(k + 3) && !kabe(k + 1) && !kabe(k + 2)) d += 4.5;
  if (n === 2 && !kabe(k - 1) && !kabe(k - 2)) d += 1.5;
  if (n === 6 && !kabe(k + 1) && !kabe(k + 2)) d += 1.5;
  if (n >= 1 && n <= 7 && !kabe(k - 1) && !kabe(k + 1)) d += 1.5;
  const left = 4 - visAll[k];
  d += left >= 3 ? 2 : left === 2 ? 1.2 : left === 1 ? 0.5 : 0;
  return d;
}

// 聴牌したときの待ちの残り枚数（自分の手 c は和了牌を待つ枚数）
function waitsLeft(c, meldCount, visibleC) {
  let n = 0;
  for (const k of waits(c, meldCount)) n += Math.max(0, 4 - (visibleC[k] || 0) - c[k]);
  return n;
}
// 1向聴の形の良さ：有効牌を引いた後に、一番広い聴牌の待ち枚数を足し合わせる
function tenpaiQuality(c, meldCount, visibleC) {
  let q = 0;
  for (let t = 0; t < 34; t++) {
    const r = 4 - (visibleC[t] || 0) - c[t];
    if (r <= 0) continue;
    c[t]++;
    if (shanten(c, meldCount) === 0) {
      let best = 0;
      for (let d = 0; d < 34; d++) {
        if (!c[d]) continue;
        c[d]--;
        if (shanten(c, meldCount) === 0) best = Math.max(best, waitsLeft(c, meldCount, visibleC));
        c[d]++;
      }
      q += r * best;
    }
    c[t]--;
  }
  return q;
}

/*
 view = { hand, meldCount, melds(ids の配列), visibleC（自分の手を除く）, visibleAllC（自分の手を含む）, forbidden:Set,
          threats:[{safe:Set, w}], doraKinds:[k], yakuhai:Set, level:'easy'|'normal'|'hard' }
 返り値：{ id, sh, k, cands, minSh }
*/
function handValue(view) {
  const all = view.hand.concat(view.melds || []);
  const c = counts(all);
  let v = 0;
  for (const k of view.doraKinds) v += c[k];
  for (const id of all) if (isRed(id)) v++;
  if (view.yakuhai) for (const k of view.yakuhai) { if (c[k] >= 3) v += 1; else if (c[k] === 2) v += 0.4; }
  return v;
}
function aiDiscard(view) {
  const level = view.level || 'normal';
  const cands = discardCandidates(view.hand, view.meldCount, view.visibleC, view.forbidden);
  if (!cands.length) return { id: view.hand[view.hand.length - 1], sh: 8, cands: [], minSh: 8 };
  const minSh = Math.min(...cands.map(x => x.sh));
  const hc = counts(view.hand);
  const value = handValue(view);
  let W = 0;
  if (view.threats.length && level !== 'easy') {
    if (level === 'hard') W = minSh >= 2 ? 60 : minSh === 1 ? (value >= 3 ? 8 : 18) : (value >= 3 ? 0.6 : 2.5);
    else W = minSh >= 2 ? 50 : minSh === 1 ? 12 : 3;
  }
  // オーラス：トップ目は守りを厚く、ラス目は押す
  if (W && view.st && view.st.allLast) W *= view.st.rank === 0 ? (view.st.wTop || 1.5) : view.st.rank === 3 ? 0.7 : 1;
  let best = null, bestScore = -Infinity;
  for (const x of cands) {
    let s = -x.sh * 100 + x.uk;
    if (level === 'hard' && x.sh === 1 && x.sh === minSh) {
      const c = hc.slice(); c[x.k]--;
      s += tenpaiQuality(c, view.meldCount, view.visibleC) / 8;
    }
    if (level === 'hard' && x.sh === 0) {
      const c = hc.slice(); c[x.k]--;
      s += waitsLeft(c, view.meldCount, view.visibleC) * 1.5;
    }
    if (isYaochu(x.k)) s += 1.5;
    if (x.k >= 27 && hc[x.k] === 1 && !(view.yakuhai && view.yakuhai.has(x.k))) s += 1.5;
    if (view.doraKinds.includes(x.k)) s -= level === 'hard' ? 6 : 4;
    if (level !== 'easy' && view.yakuhai && view.yakuhai.has(x.k) && hc[x.k] === 2) s -= 6;
    if (W) {
      let d = 0;
      for (const opp of view.threats) d += danger2(x.k, opp, view.visibleAllC) * (opp.w || 1);
      s -= d * W;
    }
    if (level === 'easy') s += Math.random() * 70;
    if (s > bestScore) { bestScore = s; best = x; }
  }
  // イージーは、まだ遠い手のときにときどき適当な牌を切る
  if (level === 'easy' && minSh >= 2 && Math.random() < 0.2) best = cands[Math.floor(Math.random() * cands.length)];
  const sameKind = view.hand.filter(id => (id >> 2) === best.k);
  const id = sameKind.find(i => !isRed(i)) ?? sameKind[0];
  return { id, sh: best.sh, k: best.k, cands, minSh, value };
}

const api = {
  SUITS, HONOR, RED_IDS, kindOf, isRed, isYaochu, suitOf, tileFile, kindFile, kindName, counts, sortIds, doraOf,
  normalShanten, chiitoiShanten, kokushiShanten, shanten, shantenIds, waits, decompose,
  scoreWin, payment, basePoints, limitName, discardCandidates, danger, danger2, waitsLeft, tenpaiQuality, handValue, aiDiscard,
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.MJ = api;
})(this);
