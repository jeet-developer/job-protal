// Shared with the client (imported there too), so keep this file free of Node-only code.
// Suggestions for the degree box only; a degree is free text and anything can be typed.
export const DEGREES = [
  '10th (Secondary)', '12th (Higher Secondary)', 'Diploma',
  'B.Tech / B.E.', 'BCA', 'B.Sc', 'B.Com', 'BBA', 'BA',
  'M.Tech / M.E.', 'MCA', 'M.Sc', 'M.Com', 'MBA', 'MA',
  'PhD', 'Other',
];

export const SALARY_UNITS = { LPA: 'LPA (lakh per year)', YEARLY: 'Per year', MONTHLY: 'Per month' };

// "8 - 12 LPA", "From 50,000 per month", "" when no salary is given
export function formatSalary({ salaryMin: min, salaryMax: max, salaryUnit: unit }) {
  if (min == null && max == null) return '';
  const n = (v) => v.toLocaleString('en-IN');
  const suffix = { LPA: ' LPA', YEARLY: ' per year', MONTHLY: ' per month' }[unit];
  if (min != null && max != null) return `${n(min)} - ${n(max)}${suffix}`;
  return `${min != null ? 'From' : 'Up to'} ${n(min ?? max)}${suffix}`;
}
