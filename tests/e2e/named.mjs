// What the names on the command line choose in a suite. A name that fits nothing is a slip, and a suite that then runs nothing must not say that all is well.
/**
 * @template T
 * @param {[string, T][]} all          what there is, each with its name
 * @param {string[]} filters           what was asked for: parts of names. None: everything
 * @param {{ whole?: boolean }} [how]  whole: the filter has to be the whole name
 * @returns {[string, T][]}
 */
export function onlyNamed(all, filters, { whole = false } = {}) {
  const fits = (name, filter) => (whole ? name === filter : name.includes(filter)), names = all.map(([name]) => name);
  const lost = filters.filter((filter) => !names.some((name) => fits(name, filter)));
  if (lost.length) { console.error(`FAIL  Nothing here fits ${lost.map((filter) => `"${filter}"`).join(' or ')}. There is:\n${names.map((name) => `      ${name}`).join('\n')}`); process.exit(1); }
  return all.filter(([name]) => !filters.length || filters.some((filter) => fits(name, filter)));
}
