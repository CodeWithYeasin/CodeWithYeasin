# 🎮 YEASIN.EXE — setup guide

Everything here goes in the repo **`CodeWithYeasin/CodeWithYeasin`** (public, name
must match your username exactly). Files:

```
game/index.html                     ← THE GAME: page, menus and styles
game/content.js                     ← every word in the game. edit this one
game/game.js                        ← the game itself (plain JavaScript, no build step)
game/lib/three.min.js               ← three.js, bundled so nothing loads from a CDN
game/fonts/*.woff2                  ← Anek Bangla, for English and Bangla text
game/preview.webp                   ← the animated preview shown in the README
game/cover.jpg                      ← picture shown when the game link is shared
game/test.mjs                       ← Playwright playthrough test (optional)
README.md                           ← the profile itself
profile/config.json                 ← your name, role, about, stack, links, pinned repos, quests. edit this one
profile/fetch.mjs                   ← reads GitHub and ORCID
profile/render.mjs                  ← draws the cards and the Quest Log table
profile/cards/*.svg                 ← the cards themselves, redrawn by the workflow
profile/state.json                  ← what the last run saw, so quiet days make no commit
scripts/adventure.py                ← the playable game engine
scripts/adventure_scenes.json       ← the story (edit this to change the game)
scripts/selftest.py                 ← offline checks, run before you push
.github/workflows/profile-cards.yml ← refreshes the profile every day
.github/workflows/adventure.yml     ← runs the game when someone opens an issue
.github/workflows/snake.yml         ← contribution snake (you already had this)
.github/ISSUE_TEMPLATE/play.yml     ← the "New Game" form
.github/ISSUE_TEMPLATE/config.yml   ← issue-page links
```

---

## 0 · Move the workflow file into place

Remote tools cannot write into `.github/`, so a new workflow arrives in `_github_setup/`.
Move it yourself once:

```powershell
# PowerShell, from D:\Github-repos\CodeWithYeasin\CodeWithYeasin
Move-Item _github_setup\profile-cards.yml .github\workflows\ -Force
Remove-Item .github\workflows\profile-stats.yml, _github_setup -Recurse
```

## 1 · Go live

Commit and push to `main`. The older, simpler profile is kept in `README-classic.md`.

## 1.5 · Put the game online (this is the important one)

The game is a plain static page. To get a real URL:

Repo → **Settings → Pages** → *Source: Deploy from a branch* → branch `main`, folder `/ (root)` → **Save**.

Give it a minute, then it's live at:

```
https://codewithyeasin.github.io/CodeWithYeasin/game/
```

That's the exact URL the README's **▶ PLAY NOW** button already points at. To check
it locally before pushing, just double-click `game/index.html` — it runs off the
filesystem, no server needed.

**What the game is:** *Night Shift*, a 3D driving game. It is 3 am, the contribution
graph is dark, and the visitor drives a Dhaka CNG across it; every square the wheels
touch lights up. Four districts, in any order: **Origin** (collect five keys),
**Arcane** (write the letter ব by driving over it), **Shadow** (ram six bugs) and
**Forge** (five gates, one per project). Finishing all four opens the tower in the
middle, the sun comes up, and the ending screen shows your contact links.
Arrow keys / WASD, `Space` to boost, `R` if stuck, `M` for sound, touch controls on phones.

**Where the writing lives:** `game/content.js`. The `lines` in each district pop up one
at a time while playing, the `card` opens when the district is finished, and
`forge.projects` is the list of gates: name, one sentence, link.

To re-run the automated playthrough after you edit it:

```bash
npm i -D playwright && npx playwright install chromium
node game/test.mjs      # walks the whole game, screenshots each stage
```

## 2 · Turn on the Actions

Repo → **Settings → Actions → General**:

- **Workflow permissions** → *Read and write permissions* ✅
  (the profile workflow commits back to the repo; the game engine posts comments)
- **Allow GitHub Actions to create and approve pull requests** — not needed, leave off

Then run each one once by hand: **Actions** tab → pick the workflow → *Run workflow*.

| Workflow | First run does | After that |
|:--|:--|:--|
| Profile cards | Redraws the cards at the top and the Quest Log from your real GitHub and ORCID data | Every day at 07:23 Dhaka time, and right after you change `profile/config.json` |
| 🐍 Snake | Creates the `output` branch with `snake.svg` | Daily |
| 🎮 Adventure | Nothing until someone opens a game issue | On every game issue + comment |

## 3 · Unhide the commented block

After the snake workflow has run once, open `README.md` and delete the comment
markers around the snake `<div>` (search for `🐍 THE GRIND`). Same for the
**WakaTime** block if you sign up at [wakatime.com](https://wakatime.com) and make
your profile public.

## 4 · What updates itself, and what does not

| Part | Where it comes from | You do |
|:--|:--|:--|
| Commits, PRs, issues, stars, repos | GitHub | Nothing |
| Languages, contributions, streaks | GitHub | Nothing |
| Repo cards, new repos included | GitHub | Write the description on the repo page |
| Papers | Your public [ORCID](https://orcid.org/0009-0004-4686-4362) record | Add the paper to ORCID |
| Quest Log | Papers, pinned repos, `quests` in `profile/config.json` | Nothing for repos and papers |
| Name, role, about, stack, links | `profile/config.json` | Edit that file and push |
| Act headings, buttons, all card colours | `rpg` and `colors` in `profile/config.json` | Edit that file and push |
| ACT I, II, III, V, VI and the game | `README.md`, `game/content.js` | Edit by hand |

A repo pushed in the last 45 days shows as IN PROGRESS in the Quest Log, after that as
CLEARED. If GitHub or ORCID is down on some day, the last good version stays up.

The workflow commits to `main`, so **Pull before you edit** and you will not get conflicts.

---

## 🎮 How the playable game works

1. Visitor clicks **▶ NEW GAME** → opens an issue from `play.yml` and picks A/B/C
2. `adventure.yml` fires → `adventure.py` renders the next scene as a comment
3. Run state (current node, HP, route taken) is hidden inside the comment as
   `<!--GAMESTATE {...}-->` — no database, no external service
4. Visitor replies with a single letter; repeat
5. On an ending, the bot posts a rank card and closes the issue

**The story:** *THE 3AM INCIDENT* — 17 scenes, 6 endings, 2 lives.
Ranks run `F` → `C` → `B` → `A` → `S` → `S+`. The `S+` route is the one where you
never destroy your own evidence.

### Editing the story

`scripts/adventure_scenes.json` is the whole game. A scene:

```json
"node_id": {
  "art": "SERVER ROOM · 03:04",
  "text": "What the player sees. Markdown works.",
  "options": {
    "A": { "label": "Careful choice", "next": "another_node" },
    "B": { "label": "Reckless choice", "next": "other_node", "hp": -1 }
  }
}
```

An ending instead of options:

```json
"node_id": {
  "ending": { "rank": "S", "title": "ENDING NAME", "text": "The payoff." }
}
```

Before pushing story changes, run:

```bash
python3 scripts/selftest.py
```

It checks every `next` resolves, every node is reachable, every route terminates,
and the choice parser handles messy input.

---

## ✏️ What to personalise

| Where | What |
|:--|:--|
| **`game/content.js`** | **Every word in the game. Highest impact — this is what visitors actually read.** |
| `ACT I` | Your real origin story — the specific one, not the generic one |
| `ACT I` base stats | Tune them honestly; honest is more impressive than maxed |
| `ACT II` skill tree | Move nodes between `:::done` / `:::active` / `:::locked` |
| `profile/config.json` | Role, about lines, stack, links, pinned repos and extra quests |
| `ACT V` boss fights | Swap in bugs that actually cost you a weekend |
| `ACT VI` achievements | Keep the funny ones, add yours |

## 🔧 Troubleshooting

**Game doesn't respond** — the workflow only fires on issues labelled `adventure`
or titled with 🎮. Check the Actions tab for a skipped run.

**Cards did not change** — open the **Actions** tab, pick *Profile cards* and press
*Run workflow*. If the run is red, the log says whether GitHub or `npm ci` failed.

**Cards look old after a green run** — GitHub caches README images. Every redraw gets a new
`?v=` in the link, so a refresh after a minute shows the new one.

**Mermaid diagram shows as raw text** — GitHub only renders mermaid in `.md` files
on github.com, not in some third-party viewers. Check on github.com itself.
