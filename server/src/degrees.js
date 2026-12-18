// lower case spelling (name or alias) -> canonical degree name, filled from the degree dictionary (see dictionary.js).
// Empty until loaded, so an unknown degree is simply kept as typed.
let known = {};
export const setDegrees = (map) => { known = map; };
export const canonicalDegree = (text) => (Object.hasOwn(known, text.trim().toLowerCase()) ? known[text.trim().toLowerCase()] : text);
