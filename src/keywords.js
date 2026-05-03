// Pull the skills and requirements out of a job description, so you can check
// your resume covers them before applying.

// [display name, pattern]. Patterns use explicit boundaries because names like C++, .NET, Node.js aren't \b-friendly.
const SKILLS = [
  ['JavaScript', /javascript|\bjs\b/], ['TypeScript', /typescript/], ['Python', /python/], ['Java', /\bjava\b(?!script)/],
  ['Go', /\bgolang\b|\bgo\b(?= (?:developer|engineer|services|programming))/], ['Rust', /\brust\b/], ['C++', /c\+\+/], ['C#', /c#/],
  ['Ruby', /\bruby\b/], ['PHP', /\bphp\b/], ['Kotlin', /kotlin/], ['Swift', /\bswift\b/], ['Scala', /\bscala\b/], ['SQL', /\bsql\b/],
  ['React', /\breact(\.js)?\b(?! native)/], ['React Native', /react native/], ['Vue', /\bvue(\.js)?\b/], ['Angular', /\bangular\b/],
  ['Node.js', /\bnode(\.js|js)?\b/], ['Next.js', /next\.?js/], ['Django', /django/], ['Flask', /\bflask\b/], ['Spring', /\bspring( boot)?\b/],
  ['Rails', /\brails\b/], ['.NET', /\.net\b/], ['GraphQL', /graphql/], ['REST APIs', /\brest(ful)?\b/],
  ['AWS', /\baws\b|amazon web services/], ['GCP', /\bgcp\b|google cloud/], ['Azure', /\bazure\b/], ['Docker', /docker/],
  ['Kubernetes', /kubernetes|\bk8s\b/], ['Terraform', /terraform/], ['CI/CD', /ci\/cd|continuous (integration|delivery)/],
  ['Linux', /\blinux\b/], ['PostgreSQL', /postgres(ql)?/], ['MySQL', /mysql/], ['MongoDB', /mongo(db)?/], ['Redis', /\bredis\b/],
  ['Kafka', /\bkafka\b/], ['Spark', /\bspark\b/], ['Airflow', /airflow/], ['dbt', /\bdbt\b/], ['Snowflake', /snowflake/],
  ['Machine learning', /machine learning|\bml\b/], ['LLMs', /\bllms?\b|large language model/], ['PyTorch', /pytorch/], ['TensorFlow', /tensorflow/],
  ['Pandas', /pandas/], ['Excel', /\bexcel\b/], ['Tableau', /tableau/], ['Power BI', /power ?bi/], ['Looker', /looker/],
  ['Figma', /figma/], ['Jira', /\bjira\b/], ['Salesforce', /salesforce/], ['HubSpot', /hubspot/], ['SEO', /\bseo\b/],
  ['A/B testing', /a\/b test/], ['Agile', /\bagile\b|\bscrum\b/], ['Microservices', /microservices?/], ['Distributed systems', /distributed systems?/],
  ['System design', /system design/], ['Security', /\bsecurity\b/], ['Accessibility', /accessibility|\bwcag\b|\ba11y\b/],
  ['Stakeholder management', /stakeholder/], ['People management', /people manage|managing (a )?team|direct reports/],
  ['Product management', /product manage|roadmap/], ['Data analysis', /data analysis|analytics/],
];

/** returns { skills: [names], years: number|null, degree: bool, visa: 'offered'|'not offered'|null } */
export function extractKeywords(text) {
  const t = String(text || '').toLowerCase();
  if (!t.trim()) return { skills: [], years: null, degree: false, visa: null };
  const skills = SKILLS.filter(([, re]) => re.test(t)).map(([name]) => name);
  // "5+ years", "3-5 years", "at least 4 years": keep the smallest number asked for
  const years = [...t.matchAll(/(\d{1,2})\s*(?:\+|-\s*\d{1,2}|to \d{1,2})?\s*(?:\+\s*)?years?/g)].map((m) => Number(m[1])).filter((n) => n > 0 && n < 30);
  const degree = /\b(bachelor'?s?|master'?s?|ph\.?d|degree in|bs\/ms|b\.?tech|m\.?tech)\b/.test(t);
  const visa = /(no|not|unable to|cannot|can't) (provide |offer )?(visa )?sponsor/.test(t) ? 'not offered' : /visa sponsorship|sponsor(ship)? (is )?available|will sponsor/.test(t) ? 'offered' : null;
  return { skills, years: years.length ? Math.min(...years) : null, degree, visa };
}
