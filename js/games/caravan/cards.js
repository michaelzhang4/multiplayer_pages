// What lies on the table: four spices, the traders' cards and the order tags. Every number here was made from the worth of the spices and then
// tried out by bots (dev/caravan-bots.mjs), until several plans won about equally often and no card was taken by everybody or by nobody.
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
  '+111', '+112', '+22', '+13', '+4', '+1111', '+14', '+23', '^3', '^4',
  '2>111', '2>3', '2>4', '3>22', '3>14', '3>1111', '4>33', '4>222', '4>23', '4>1122',
  '11>22', '11>4', '22>33', '22>133', '33>144', '33>2222', '44>2333', '13>24', '13>222', '14>223', '23>44',
  '111>33', '111>24', '222>144', '222>1333', '112>34', '122>333', '333>1444',
  '1111>233', '1111>44', '2222>3333', '11111>333',
];

export const CARDS = Object.fromEntries([...FIRST, ...TRADERS].map((id) => [id, card(id)]));

// ---------------------------------------------------------------- orders

/** What an order pays. How long it takes to get each spice was measured with bots: an order that pays this is taken as gladly as any other. */
const VALUE = [1.8, 2.75, 3.4, 4.1], EACH_KIND = 0.5, BASE = -1.2;
export const pay = (need) => Math.round(need.reduce((sum, n, i) => sum + n * VALUE[i] + (n ? EACH_KIND : 0), BASE));

const TAGS = [
  '123', '222', '134', '233', '244', '444',
  '1122', '1133', '1144', '1223', '1234', '1333', '1444', '2222', '2233', '2244', '2344', '3333', '3344', '4444',
  '11133', '11224', '11334', '12333', '12344', '22233', '22334', '22444', '33344', '33444',
  '112233', '113344', '122334', '222333', '223344', '233444',
];
export const ORDERS = Object.fromEntries(TAGS.map((id) => { const need = goods(id); return [id, { id, need, points: pay(need) }]; }));
