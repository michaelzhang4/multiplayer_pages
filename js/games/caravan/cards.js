// What lies on the table: four spices, the traders' cards and the orders. Every number is that of the original, Century: Spice Road: its 43 merchants,
// its 36 orders with what they pay, and the two cards everybody begins with. Only the names, the words and the drawings are our own.
// So nothing here is to be tuned. tests/unit/caravan.test.mjs holds the original's list a second time, written in another way.
//
// A spice is worth as many as its drawing has parts: one bowl of mustard, two chillies, three bay leaves, a clove with four points.
// So a spice is written as the digit it is worth, and a card by what it does:
//   '+112'     take two mustard and one chilli
//   '^3'       three steps up the chain mustard, chilli, bay, clove
//   '111>23'   three mustard become one chilli and one bay, as often as you like
export const SPICES = ['mustard', 'chilli', 'bay', 'clove'];
export const WORTH = [1, 2, 3, 4];
export const NONE = [0, 0, 0, 0];

/** '1134' -> [2, 0, 1, 1]: how many there are of each spice. That is how spices are counted everywhere. */
export const goods = (digits) => WORTH.map((w) => [...digits].filter((d) => Number(d) === w).length);
export const worth = (list) => list.reduce((sum, n, i) => sum + n * WORTH[i], 0);
export const pieces = (list) => list.reduce((sum, n) => sum + n, 0);
export const plus = (a, b, times = 1) => a.map((n, i) => n + b[i] * times);
export const minus = (a, b, times = 1) => a.map((n, i) => n - b[i] * times);
export const covers = (have, need) => have.every((n, i) => n >= need[i]);
/** [0, 0, 2] -> [2, 0, 1, 0]: kinds one by one become how many there are of each. */
export const tally = (kinds) => NONE.map((_, k) => kinds.filter((x) => x === k).length);

export function card(id) {
  if (id[0] === '+') return { id, kind: 'take', give: NONE, get: goods(id.slice(1)), steps: 0 };
  if (id[0] === '^') return { id, kind: 'raise', give: NONE, get: NONE, steps: Number(id.slice(1)) };
  const [give, get] = id.split('>').map(goods);
  return { id, kind: 'trade', give, get, steps: 0 };
}

export const FIRST = ['+11', '^2']; // everybody begins with these two

export const TRADERS = [
  '+3', '+4', '+12', '+13', '+22', '+111', '+112', '+1111', '^3',
  '2>111', '3>22', '3>122', '3>11112', '4>33', '4>123', '4>222', '4>1113', '4>1122',
  '11>3', '11>22', '12>4', '22>33', '22>114', '22>1113', '33>44', '33>224', '33>1124', '33>11222', '44>12333', '44>22233',
  '111>4', '111>23', '111>222', '113>44', '222>44', '222>134', '222>333', '222>1133', '333>444',
  '1111>33', '1111>34', '11111>44', '11111>333',
];

export const CARDS = Object.fromEntries([...FIRST, ...TRADERS].map((id) => [id, card(id)]));

// ---------------------------------------------------------------- orders

/** What each order pays: always the worth of its spices, one more if it wants three kinds, and two more if it wants all four. */
const PAYS = {
  1122: 6, 11122: 7, 1133: 8, 2222: 8, 11222: 8, 1124: 9, 11133: 9, 1144: 10, 2233: 10, 22222: 10, 11144: 11, 11333: 11,
  1234: 12, 1334: 12, 2234: 12, 2244: 12, 3333: 12, 22233: 12, 22333: 13, 112233: 13, 3344: 14, 11444: 14, 22244: 14, 111234: 14,
  33333: 15, 112244: 15, 4444: 16, 22444: 16, 122234: 16, 33344: 17, 113344: 17, 33444: 18, 123334: 18, 223344: 19, 44444: 20, 123444: 20,
};
export const ORDERS = Object.fromEntries(Object.entries(PAYS).map(([id, points]) => [id, { id, need: goods(id), points }]));
