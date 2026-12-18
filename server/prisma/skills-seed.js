// First contents of the skill dictionary. Run by the seed; after that the database is the source of truth
// (admins approve new skills and merge spellings there), so changing this file does not touch existing rows.
export const STARTER_SKILLS = [
  'javascript', 'node.js', 'react', 'next.js', 'vue', 'angular', 'express', 'nestjs', 'redux', 'html', 'css',
  'tailwind', 'bootstrap', 'sass', 'jquery', 'typescript', 'php', 'laravel', 'codeigniter', 'symfony', 'wordpress',
  'python', 'django', 'flask', 'fastapi', 'java', 'spring boot', 'c#', '.net', 'c++', 'go', 'ruby', 'rails', 'kotlin',
  'swift', 'flutter', 'react native', 'android', 'ios', 'postgresql', 'mysql', 'mongodb', 'redis', 'sql server',
  'oracle', 'sqlite', 'elasticsearch', 'prisma', 'sequelize', 'mongoose', 'graphql', 'rest api', 'microservices',
  'websocket', 'docker', 'kubernetes', 'aws', 'azure', 'gcp', 'linux', 'nginx', 'ci/cd', 'github actions', 'jenkins',
  'terraform', 'git', 'jest', 'cypress', 'selenium', 'playwright', 'junit', 'figma', 'jira', 'agile', 'scrum',
  'machine learning', 'data analysis', 'pandas', 'power bi', 'excel', 'seo', 'firebase', 'stripe', 'oauth', 'jwt',
];

// canonical skill -> other spellings people use
export const STARTER_ALIASES = {
  react: ['reactjs', 'react.js'],
  'node.js': ['node', 'nodejs'],
  javascript: ['js'],
  typescript: ['ts'],
  postgresql: ['postgres'],
  mongodb: ['mongo'],
  express: ['expressjs', 'express.js'],
  'next.js': ['nextjs'],
  vue: ['vuejs', 'vue.js'],
  tailwind: ['tailwindcss', 'tailwind css'],
  kubernetes: ['k8s'],
  'rest api': ['rest', 'restful api', 'rest apis'],
  'ci/cd': ['cicd'],
  'c#': ['csharp'],
  '.net': ['dotnet', '.net core'],
  go: ['golang'],
  'machine learning': ['ml'],
};

// how a skill is shown; anything not here is shown with each word capitalised
export const STARTER_LABELS = {
  javascript: 'JavaScript', typescript: 'TypeScript', 'node.js': 'Node.js', 'next.js': 'Next.js', nestjs: 'NestJS',
  html: 'HTML', css: 'CSS', tailwind: 'Tailwind CSS', jquery: 'jQuery', php: 'PHP', codeigniter: 'CodeIgniter',
  wordpress: 'WordPress', fastapi: 'FastAPI', 'c#': 'C#', '.net': '.NET', 'c++': 'C++', ios: 'iOS',
  postgresql: 'PostgreSQL', mysql: 'MySQL', mongodb: 'MongoDB', 'sql server': 'SQL Server', sqlite: 'SQLite',
  graphql: 'GraphQL', 'rest api': 'REST API', websocket: 'WebSocket', aws: 'AWS', gcp: 'GCP', 'ci/cd': 'CI/CD',
  'github actions': 'GitHub Actions', junit: 'JUnit', 'power bi': 'Power BI', seo: 'SEO', oauth: 'OAuth', jwt: 'JWT',
};
