// alias -> canonical name, filled from the skill dictionary in the database (see dictionary.js).
// Empty in the browser, where skills are only trimmed and lower cased; the server does the real mapping.
let aliasOf = {};
export const setAliases = (map) => { aliasOf = map; };

// "agentic ai" -> "Agentic Ai": what is shown for a skill that has no label yet
export const titleCase = (s) => s.replace(/(^|\s)\S/g, (m) => m.toUpperCase());

export function normalizeSkills(list) {
  const clean = list
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .map((s) => (Object.hasOwn(aliasOf, s) ? aliasOf[s] : s));
  return [...new Set(clean)].slice(0, 50);
}

// candidates: [{ skills, experienceYears, ... }], skills already normalized
export function rankCandidates(job, candidates, limit = 10) {
  const required = job.requiredSkills;
  if (!required.length) return [];
  return candidates
    .map((c) => {
      const matched = required.filter((s) => c.skills.includes(s));
      return {
        ...c,
        matched,
        missing: required.filter((s) => !c.skills.includes(s)),
        score: Math.round((matched.length / required.length) * 100),
        meetsExperience: c.experienceYears >= job.minExperience,
      };
    })
    .filter((c) => c.matched.length)
    .sort((a, b) => b.meetsExperience - a.meetsExperience || b.score - a.score || b.experienceYears - a.experienceYears)
    .slice(0, limit);
}
