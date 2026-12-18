const monthIndex = (m) => {
  const [y, mo] = m.split('-').map(Number);
  return y * 12 + mo - 1;
};

/** Years of work from experience entries ("YYYY-MM" dates). Overlapping jobs are counted once. */
export function totalYears(experience, now = new Date()) {
  const nowIndex = now.getFullYear() * 12 + now.getMonth();
  const spans = experience
    .map((e) => {
      const start = monthIndex(e.start);
      return [start, Math.max(start, e.current ? nowIndex : monthIndex(e.end)) + 1]; // both end months count
    })
    .sort((a, b) => a[0] - b[0]);

  let months = 0;
  let reached = -Infinity;
  for (const [start, end] of spans) {
    months += Math.max(0, end - Math.max(start, reached));
    reached = Math.max(reached, end);
  }
  return Math.round((months / 12) * 10) / 10;
}
