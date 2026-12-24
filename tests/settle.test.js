/* Settlement amounts, medical and furniture deductions, debt ranking. */
'use strict';

const Settle = require('../server/settle.js');
const { Room } = require('../server/gameRoom.js');

let failed = 0;
function ok(cond, msg) {
  if (cond) console.log('ok', msg);
  else { failed++; console.log('FAIL', msg); }
}

const players = [
  { kind: 'cat', charName: '花貓', nickname: '花貓' },
  { kind: 'rabbit', charName: '白兔', nickname: '白兔' },
  { kind: 'bear', charName: '棕熊', nickname: '棕熊' },
  { kind: 'fox', charName: '小狐', nickname: '小狐' },
];

function ledger(extra) {
  return Object.assign(Settle.emptyLedger(), extra || {});
}

const tsumo = Settle.buildSettlement({
  result: { type: 'win', winType: 'tsumo', winner: 0, tai: 3 },
  startAssets: [5000, 5000, 5000, 5000],
  ledger: ledger(),
  players,
});
ok(tsumo.unit === 600, '3 tai unit is base 300 plus 300');
ok(tsumo.bySeat[0].mahjong === 1800, 'tsumo 3 tai pays the winner +$1,800');
ok(tsumo.bySeat[1].mahjong === -600 && tsumo.bySeat[2].mahjong === -600 && tsumo.bySeat[3].mahjong === -600, 'tsumo is paid by the other three');
ok(tsumo.bySeat[0].mahjongText === '自摸 3 台 +$1,800', 'tsumo label matches the requested example');
ok(tsumo.bySeat[0].assets === 6800 && tsumo.bySeat[1].assets === 4400, 'tsumo updates accumulated assets');

const ron = Settle.buildSettlement({
  result: { type: 'win', winType: 'ron', winner: 2, discarder: 1, tai: 3 },
  startAssets: [5000, 5000, 5000, 5000],
  ledger: ledger(),
  players,
});
ok(ron.bySeat[2].mahjong === 600, 'ron winner receives one unit');
ok(ron.bySeat[1].mahjong === -600, 'ron discarder pays one unit');
ok(ron.bySeat[0].mahjong === 0 && ron.bySeat[3].mahjong === 0, 'ron does not charge the other two seats');
ok(ron.bySeat[1].mahjongText === '放槍 -$600', 'ron label matches the requested example');

const draw = Settle.buildSettlement({
  result: { type: 'draw' },
  startAssets: [5000, 5000, 5000, 5000],
  ledger: ledger(),
  players,
});
ok(draw.bySeat.every((row) => row.mahjong === 0 && row.mahjongText === '流局 $0'), 'draw mahjong money is $0');
ok(draw.bySeat.every((row) => row.medical === 0 && row.furniture === 0 && row.net === 0), 'draw with no brawl charges nothing');

ok(Settle.medicalBill(100, true).amount === 0, 'full HP after a brawl costs $0');
ok(Settle.medicalBill(80, false).amount === 0, 'no brawl costs $0 even if HP is not full');
ok(Settle.medicalBill(99, true).amount === -1200 && Settle.medicalBill(60, true).amount === -1200, 'light injury HP 60-99 costs $1,200');
ok(Settle.medicalBill(59, true).amount === -2800 && Settle.medicalBill(20, true).amount === -2800, 'medium injury HP 20-59 costs $2,800');
ok(Settle.medicalBill(19, true).amount === -5500 && Settle.medicalBill(0, true).amount === -5500, 'severe or KO HP 0-19 costs $5,500');

const hurt = ledger({ brawled: true, hp: [100, 72, 40, 8] });
hurt.furniture[0].push(Settle.furnitureSpec('table'));
hurt.furniture[1].push(Settle.furnitureSpec('chair'));
hurt.furniture[2].push(Settle.furnitureSpec('cup'));
hurt.furniture[2].push(Settle.furnitureSpec('cushion'));
hurt.furniture[3].push(Settle.furnitureSpec('tiles'));
hurt.furniture[3].push(Settle.furnitureSpec('other'));
const billed = Settle.buildSettlement({
  result: { type: 'draw' },
  startAssets: [5000, 5000, 5000, 5000],
  ledger: hurt,
  players,
});
ok(billed.bySeat[0].medical === 0 && billed.bySeat[0].furniture === -3500, 'flip table is charged to the actor');
ok(billed.bySeat[1].medical === -1200 && billed.bySeat[1].furniture === -1800, 'light injury and broken chair stack');
ok(billed.bySeat[2].medical === -2800 && billed.bySeat[2].furniture === -1500, 'cup and cushion fees accumulate');
ok(billed.bySeat[3].medical === -5500 && billed.bySeat[3].furniture === -1000, 'tiles and other props each cost $500');
ok(billed.bySeat[2].furnitureText.indexOf('茶杯') >= 0 && billed.bySeat[2].furnitureText.indexOf('抱枕') >= 0, 'furniture detail lists each damaged item');
ok(billed.bySeat[3].assets === 5000 - 5500 - 1000, 'fees can drive assets negative');
ok(billed.bySeat[3].debt && billed.bySeat[3].debtTag === '負債中', 'a negative balance shows 負債中');
const broke = Settle.buildSettlement({
  result: { type: 'draw' },
  startAssets: [5000, 5000, 5000, 0],
  ledger: hurt,
  players,
});
ok(broke.bySeat[3].assets <= -5000 && broke.bySeat[3].debtTag === '破產', 'assets at or below -$5,000 show 破產');
ok(billed.rows.length === 4, 'leaderboard lists all four characters');
ok(billed.rows[0].assets >= billed.rows[1].assets && billed.rows[1].assets >= billed.rows[2].assets && billed.rows[2].assets >= billed.rows[3].assets, 'ranking sorts by total assets high to low');
ok(billed.rows[0].rank === 1 && billed.rows[3].rank === 4, 'ranks run from 1 to 4');
ok(billed.rows[3].seat === 3, 'the deepest debt ranks last');

const mildDebt = Settle.buildSettlement({
  result: { type: 'draw' },
  startAssets: [200, 5000, 5000, 5000],
  ledger: ledger({ brawled: true, hp: [70, 100, 100, 100] }),
  players,
});
ok(mildDebt.bySeat[0].assets === -1000 && mildDebt.bySeat[0].debtTag === '負債中', 'negative assets above -$5,000 show 負債中');

const room = new Room('TEST', {});
room.seats.forEach((s, i) => { s.nickname = players[i].nickname; });
room.assets = [5000, 5000, 5000, 5000];
room.assetsAtHandStart = room.assets.slice();
room.handLedger = Settle.emptyLedger();
room.state = { phase: 'over', result: { type: 'win', winType: 'tsumo', winner: 0, tai: 3 }, players: [{}, {}, {}, {}] };
room.settleHand();
ok(room.assets[0] === 6800 && room.assets[1] === 4400, 'room settlement writes tsumo money into assets');
room.settleHand();
ok(room.assets[0] === 6800, 'settling the same hand twice does not double-charge');
room.handLedger.brawled = true;
room.handLedger.hp = [0, 100, 100, 100];
room.noteFurniture(0, 'table');
room.noteFurniture(0, 'chair');
room.settleHand();
ok(room.assets[0] === 6800 - 5500 - 3500 - 1800, 'a later brawl adds medical and furniture fees onto the same hand');
ok(room.settlement.bySeat[0].debt && room.assets[0] < 0, 'room assets may stay negative');
ok(room.settlement.rows.length === 4 && room.settlement.rows[0].rank === 1, 'room settlement ranks all four seats');

if (failed) {
  console.log('settle failed', failed);
  process.exit(1);
}
console.log('settle passed');
