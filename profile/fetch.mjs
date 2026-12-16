// Reads public GitHub data for the profile cards and saves it to profile/data/github.json.
// Needs GITHUB_TOKEN. Without one it prints a note and exits cleanly, and render.mjs
// falls back to sample data (with a "Sample data" label on the cards).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await readFile(join(here, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('fetch: no GITHUB_TOKEN set, skipping. The cards will use sample data.');
  process.exit(0);
}

async function gql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'profile-cards',
    },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (!res.ok || body.errors) {
    throw new Error(`GitHub API: ${res.status} ${JSON.stringify(body.errors ?? body)}`);
  }
  return body.data;
}

const USER_QUERY = `
query($login: String!) {
  user(login: $login) {
    login
    name
    avatarUrl(size: 240)
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount contributionLevel } }
      }
    }
  }
}`;

const REPO_QUERY = `
query($login: String!, $after: String) {
  user(login: $login) {
    repositories(first: 100, after: $after, ownerAffiliations: OWNER, privacy: PUBLIC,
                 orderBy: { field: PUSHED_AT, direction: DESC }) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes {
        name description url isFork isArchived stargazerCount pushedAt
        primaryLanguage { name color }
        repositoryTopics(first: 4) { nodes { topic { name } } }
        languages(first: 12, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;

const login = config.username;
const { user } = await gql(USER_QUERY, { login });

const repos = [];
let after = null;
let totalRepos = 0;
do {
  const data = await gql(REPO_QUERY, { login, after });
  const page = data.user.repositories;
  totalRepos = page.totalCount;
  repos.push(...page.nodes);
  after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
} while (after);

const levelMap = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
const calendar = user.contributionsCollection.contributionCalendar;

// language bytes across own, non-fork repos
const languages = {};
for (const r of repos) {
  if (r.isFork) continue;
  for (const e of r.languages.edges) {
    const k = e.node.name;
    languages[k] ??= { name: k, color: e.node.color, size: 0 };
    languages[k].size += e.size;
  }
}

const out = {
  fetchedAt: new Date().toISOString(),
  login: user.login,
  name: user.name,
  avatarUrl: user.avatarUrl,
  stats: {
    commits: user.contributionsCollection.totalCommitContributions,
    privateContributions: user.contributionsCollection.restrictedContributionsCount,
    pullRequests: user.pullRequests.totalCount,
    issues: user.issues.totalCount,
    stars: repos.filter((r) => !r.isFork).reduce((s, r) => s + r.stargazerCount, 0),
    repos: totalRepos,
    followers: user.followers.totalCount,
  },
  calendar: {
    total: calendar.totalContributions,
    weeks: calendar.weeks.map((w) =>
      w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount, level: levelMap[d.contributionLevel] ?? 0 })),
    ),
  },
  languages: Object.values(languages).sort((a, b) => b.size - a.size),
  repos: repos.map((r) => ({
    name: r.name,
    description: r.description,
    url: r.url,
    fork: r.isFork,
    archived: r.isArchived,
    stars: r.stargazerCount,
    pushedAt: r.pushedAt,
    language: r.primaryLanguage?.name ?? null,
    languageColor: r.primaryLanguage?.color ?? null,
    topics: r.repositoryTopics.nodes.map((n) => n.topic.name),
  })),
};

await mkdir(join(here, 'data'), { recursive: true });
await writeFile(join(here, 'data', 'github.json'), JSON.stringify(out, null, 2));
console.log(`fetch: saved ${out.repos.length} repos, ${out.calendar.total} contributions, ${out.languages.length} languages.`);

// refresh the photo from the GitHub avatar
if ((config.avatar?.source ?? 'github') === 'github' && user.avatarUrl) {
  try {
    const img = await fetch(user.avatarUrl);
    if (img.ok) {
      await writeFile(join(here, 'avatar.jpg'), Buffer.from(await img.arrayBuffer()));
      console.log('fetch: avatar updated from GitHub.');
    }
  } catch (e) {
    console.log(`fetch: could not download avatar (${e.message}), keeping the old one.`);
  }
}
