/* Hand money: mahjong tai, exaggerated medical bills, furniture damages, debt ranking. */
'use strict';

const START_ASSETS = 5000;
const BASE_MONEY = 300;
const TAI_MONEY = 100;

const FURNITURE = {
  table: { kind: 'table', amount: -3500, short: '掀桌', label: '古董電動麻將桌維修' },
  chair: { kind: 'chair', amount: -1800, short: '木椅', label: '百年實木餐椅賠償' },
  cup: { kind: 'cup', amount: -900, short: '茶杯', label: '骨瓷茶具組賠償' },
  cushion: { kind: 'cushion', amount: -600, short: '抱枕', label: '絲絨抱枕乾洗費' },
  tiles: { kind: 'tiles', amount: -500, short: '牌堆', label: '麻將遺失補牌費' },
  other: { kind: 'other', amount: -500, short: '道具', label: '麻將遺失補牌費' },
};

function formatMoney(n) {
  const v = Math.round(Number(n) || 0);
  const abs = Math.abs(v).toLocaleString('en-US');
  if (v > 0) return '+$' + abs;
  if (v < 0) return '-$' + abs;
  return '$0';
}

function furnitureSpec(kind) {
  return FURNITURE[kind] || FURNITURE.other;
}

function medicalBill(hp, brawled) {
  if (!brawled) return { amount: 0, band: 'none', label: '無', detail: '本局未亂鬥' };
  const life = Math.max(0, hp == null ? 100 : hp | 0);
  if (life >= 100) return { amount: 0, band: 'none', label: '無', detail: '滿血' };
  if (life >= 60) return { amount: -1200, band: 'light', label: '急診掛號＋絨毛縫補', detail: '輕傷' };
  if (life >= 20) return { amount: -2800, band: 'mid', label: '骨科照 X 光＋棉花填充手術', detail: '中傷' };
  return { amount: -5500, band: 'heavy', label: '救護車＋加護病房搶救', detail: '重傷／KO' };
}

function mahjongPay(result) {
  const pay = [0, 0, 0, 0];
  if (!result || result.type !== 'win') return { pay, unit: 0, tai: 0 };
  const tai = result.tai | 0;
  const unit = BASE_MONEY + tai * TAI_MONEY;
  if (result.winType === 'tsumo') {
    for (let q = 0; q < 4; q++) {
      if (q === result.winner) continue;
      pay[q] = -unit;
      pay[result.winner] += unit;
    }
  } else if (result.discarder != null) {
    pay[result.discarder] -= unit;
    pay[result.winner] += unit;
  }
  return { pay, unit, tai };
}

function mahjongLabel(result, seat, amount, tai) {
  if (!result || result.type !== 'win') return '流局 $0';
  if (result.winType === 'tsumo') {
    if (seat === result.winner) return '自摸 ' + tai + ' 台 ' + formatMoney(amount);
    return '被自摸 ' + formatMoney(amount);
  }
  if (seat === result.winner) return '胡牌 ' + tai + ' 台 ' + formatMoney(amount);
  if (seat === result.discarder) return '放槍 ' + formatMoney(amount);
  return '未付 $0';
}

function furnitureSummary(items) {
  const list = items || [];
  if (!list.length) return { amount: 0, text: '無 $0', items: [] };
  const groups = [];
  const index = {};
  let amount = 0;
  for (const item of list) {
    amount += item.amount;
    const key = item.kind;
    if (index[key] == null) {
      index[key] = groups.length;
      groups.push({ kind: key, short: item.short, count: 0, amount: 0 });
    }
    groups[index[key]].count += 1;
    groups[index[key]].amount += item.amount;
  }
  const text = groups.map((g) => {
    const name = g.kind === 'table' ? g.short : (g.short + (g.count > 1 ? '×' + g.count : '×1'));
    return name + ' ' + formatMoney(g.amount);
  }).join('、');
  return { amount, text, items: list.slice() };
}

function debtTag(assets) {
  if (assets > -5000 && assets < 0) return '負債中';
  if (assets <= -5000) return '破產';
  return '';
}

function emptyLedger() {
  return {
    brawled: false,
    hp: [100, 100, 100, 100],
    furniture: [[], [], [], []],
    appliedNet: [0, 0, 0, 0],
    settled: false,
  };
}

function buildSettlement(opts) {
  const result = opts.result || { type: 'draw' };
  const ledger = opts.ledger || emptyLedger();
  const startAssets = opts.startAssets || [START_ASSETS, START_ASSETS, START_ASSETS, START_ASSETS];
  const players = opts.players || [];
  const money = mahjongPay(result);
  const rows = [0, 1, 2, 3].map((seat) => {
    const who = players[seat] || {};
    const mahjong = money.pay[seat];
    const medical = medicalBill(ledger.hp[seat], ledger.brawled);
    const furniture = furnitureSummary(ledger.furniture[seat]);
    const net = mahjong + medical.amount + furniture.amount;
    const assets = (startAssets[seat] | 0) + net;
    return {
      seat,
      kind: who.kind || '',
      charName: who.charName || '',
      nickname: who.nickname || who.charName || '',
      tai: money.tai,
      mahjong,
      mahjongText: mahjongLabel(result, seat, mahjong, money.tai),
      medical: medical.amount,
      medicalText: medical.amount ? (medical.label + ' ' + formatMoney(medical.amount)) : '無 $0',
      medicalBand: medical.band,
      furniture: furniture.amount,
      furnitureText: furniture.text,
      furnitureItems: furniture.items,
      net,
      assets,
      debt: assets < 0,
      debtTag: debtTag(assets),
    };
  });
  const ranked = rows.slice().sort((a, b) => b.assets - a.assets || a.seat - b.seat);
  ranked.forEach((row, i) => { row.rank = i + 1; });
  return {
    title: '本局結算與總資產排行榜',
    resultType: result.type || 'draw',
    winType: result.winType || null,
    winner: result.winner,
    tai: money.tai,
    unit: money.unit,
    rows: ranked,
    bySeat: rows,
  };
}

module.exports = {
  START_ASSETS,
  BASE_MONEY,
  TAI_MONEY,
  FURNITURE,
  formatMoney,
  furnitureSpec,
  medicalBill,
  mahjongPay,
  furnitureSummary,
  debtTag,
  emptyLedger,
  buildSettlement,
};
