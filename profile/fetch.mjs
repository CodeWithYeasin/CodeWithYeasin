// Reads public GitHub data and the public ORCID record, and saves both to
// profile/data/github.json for render.mjs. Needs GITHUB_TOKEN.
//
// If GitHub answers with an error the script stops with exit code 1, so the workflow ends
// there and the README keeps its last good numbers. If only ORCID is down, the papers from
// the last run (profile/state.json) are used.
//
// In a workflow it also reports changed=true or changed=false, so that a day on which
// nothing moved does not make a commit.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await readFile(join(here, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

const statePath = join(here, 'state.json');
const state = existsSync(statePath) ? JSON.parse(await readFile(statePath, 'utf8')) : {};

if (!token) {
  console.error('fetch: GITHUB_TOKEN is not set, so there is nothing to read with.');
  process.exit(1);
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

if (!repos.length) throw new Error('GitHub returned no repos. Keeping the last good cards.');

const levelMap = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
const calendar = user.contributionsCollection.contributionCalendar;

// the languages that make up at least 5% of one repo, biggest first
function mainLanguages(edges) {
  const total = edges.reduce((a, e) => a + e.size, 0) || 1;
  return edges.filter((e) => e.size / total >= 0.05).slice(0, 3).map((e) => e.node.name);
}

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

// papers from ORCID: https://info.orcid.org/documentation/features/public-api/
async function orcidPapers(id) {
  const res = await fetch(`https://pub.orcid.org/v3.0/${id}/works`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`ORCID answered ${res.status}`);
  const { group = [] } = await res.json();
  return group
    .map((g) => {
      const w = g['work-summary'][0];
      const doi = (w['external-ids']?.['external-id'] ?? []).find((e) => e['external-id-type'] === 'doi')?.['external-id-value'] ?? null;
      const d = w['publication-date'];
      return {
        title: w.title?.title?.value?.trim() ?? '',
        venue: w['journal-title']?.value ?? '',
        year: d?.year?.value ?? '',
        date: [d?.year?.value, d?.month?.value, d?.day?.value].filter(Boolean).join('-'),
        doi,
        url: doi ? `https://doi.org/${doi}` : w.url?.value ?? `https://orcid.org/${id}`,
      };
    })
    .filter((p) => p.title)
    .sort((a, b) => b.date.localeCompare(a.date));
}
let papers = state.papers ?? [];
if (config.orcid) {
  try {
    papers = await orcidPapers(config.orcid);
  } catch (e) {
    console.log(`fetch: could not read ORCID (${e.message}), keeping the ${papers.length} papers from the last run.`);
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
  papers,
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
    languages: mainLanguages(r.languages.edges),
    topics: r.repositoryTopics.nodes.map((n) => n.topic.name),
  })),
};

await mkdir(join(here, 'data'), { recursive: true });
await writeFile(join(here, 'data', 'github.json'), JSON.stringify(out, null, 2));
console.log(`fetch: saved ${out.repos.length} repos, ${out.calendar.total} contributions, ${out.languages.length} languages.`);

// Did anything that shows on the cards move? The date window of the calendar moves every day,
// so it does not count by itself. Once a week the cards are redrawn anyway.
const DAY = 86400000;
const days = out.calendar.weeks.flat();
const langTotal = out.languages.reduce((a, l) => a + l.size, 0) || 1;
let i = days.length - 1, streak = 0;
if (days[i]?.count === 0) i--;
while (i >= 0 && days[i].count > 0) { streak++; i--; }
const signature = createHash('sha1').update(JSON.stringify([
  out.stats, out.calendar.total, streak, out.papers,
  out.languages.slice(0, 5).map((l) => [l.name, Math.round((l.size / langTotal) * 100)]),
  out.repos.filter((r) => r.name !== config.username).map((r) => [r.name, r.description, r.language, r.languages, r.topics, r.stars, r.archived, r.fork, r.pushedAt, Date.now() - Date.parse(r.pushedAt) < 45 * DAY]),
])).digest('hex');
const changed = process.env.FORCE === 'true' || signature !== state.signature || Date.now() - Date.parse(state.drawnAt ?? 0) >= 7 * DAY;
if (changed) await writeFile(statePath, JSON.stringify({ signature, drawnAt: out.fetchedAt, papers }, null, 2) + '\n');
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);
console.log(`fetch: ${changed ? 'the cards need a redraw' : 'nothing on the cards has moved'}.`);

// refresh the photo from the GitHub avatar, unless the header uses its own portrait
if (!existsSync(join(here, 'portrait.png')) && (config.avatar?.source ?? 'github') === 'github' && user.avatarUrl) {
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
