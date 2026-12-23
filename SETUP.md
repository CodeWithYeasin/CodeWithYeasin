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
README-game.md                      ← the profile itself
scripts/update_stats.py             ← XP engine (real GitHub stats → RPG numbers)
scripts/render_cards.py             ← draws the SVG stat cards (no third-party service)
assets/*.svg                        ← the cards themselves, regenerated every run
scripts/adventure.py                ← the playable game engine
scripts/adventure_scenes.json       ← the story (edit this to change the game)
scripts/selftest.py                 ← offline checks, run before you push
.github/workflows/profile-stats.yml ← runs the XP engine every 6 hours
.github/workflows/adventure.yml     ← runs the game when someone opens an issue
.github/workflows/snake.yml         ← contribution snake (you already had this)
.github/ISSUE_TEMPLATE/play.yml     ← the "New Game" form
.github/ISSUE_TEMPLATE/config.yml   ← issue-page links
```

---

## 0 · Move the workflow files into place

The four `.github` files landed in a staging folder — Windows blocks remote writes
into `.github/` for safety. Move them yourself first:

```powershell
# PowerShell, from D:\CSE465_REPO\CodeWithYeasin
New-Item -ItemType Directory -Force .github\workflows, .github\ISSUE_TEMPLATE
Move-Item _github_setup\workflows\*.yml      .github\workflows\      -Force
Move-Item _github_setup\ISSUE_TEMPLATE\*.yml .github\ISSUE_TEMPLATE\ -Force
Remove-Item _github_setup -Recurse
```

Your existing `.github/workflows/snake.yml` stays where it is.

## 1 · Go live

```bash
# from the repo root
mv README.md README-classic.md      # keep the old one as a backup
mv README-game.md README.md
git add -A
git commit -m "feat: RPG profile + playable adventure"
git push
```

The XP engine looks for markers in **both** `README.md` and `README-game.md`, so it
keeps working whichever name you land on.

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
  (the XP engine commits back to the repo; the game engine posts comments)
- **Allow GitHub Actions to create and approve pull requests** — not needed, leave off

Then run each one once by hand: **Actions** tab → pick the workflow → *Run workflow*.

| Workflow | First run does | After that |
|:--|:--|:--|
| ⚡ XP Engine | Rewrites the HUD badges and the HP/MP/XP panel with your real numbers | Every 6 hours, and on every push |
| 🐍 Snake | Creates the `output` branch with `snake.svg` | Daily |
| 🎮 Adventure | Nothing until someone opens a game issue | On every game issue + comment |

## 3 · Unhide the two commented blocks

After the snake workflow has run once, open `README.md` and delete the comment
markers around the snake `<div>` (search for `🐍 THE GRIND`). Same for the
**WakaTime** block if you sign up at [wakatime.com](https://wakatime.com) and make
your profile public.

## 4 · Optional: count private contributions

The XP engine works fine on the default `GITHUB_TOKEN`, but that token can't see
private commits. To include them:

1. Create a fine-grained PAT with **read:user** access
2. Repo → Settings → Secrets and variables → Actions → new secret named **`XP_TOKEN`**

The workflow already prefers `XP_TOKEN` when it exists.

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
the choice parser handles messy input, and the README markers still match.

---

## ✏️ What to personalise

| Where | What |
|:--|:--|
| **`game/content.js`** | **Every word in the game. Highest impact — this is what visitors actually read.** |
| `ACT I` | Your real origin story — the specific one, not the generic one |
| `ACT I` base stats | Tune them honestly; honest is more impressive than maxed |
| `ACT II` skill tree | Move nodes between `:::done` / `:::active` / `:::locked` |
| `ACT IV` quest log | **Replace the three placeholder projects with real repos + links** |
| `ACT V` boss fights | Swap in bugs that actually cost you a weekend |
| `ACT VI` achievements | Keep the funny ones, add yours |

The placeholder projects in `ACT IV` are the one thing a recruiter will notice is
fake. Fill those in first.

## 🔧 Troubleshooting

**HUD badges never change** — the workflow needs write permissions (step 2), and
the markers must be intact. Don't edit between `<!--START_SECTION:-->` and
`<!--END_SECTION:-->`; the engine overwrites that region wholesale.

**Game doesn't respond** — the workflow only fires on issues labelled `adventure`
or titled with 🎮. Check the Actions tab for a skipped run.

**Cards say "awaiting first XP Engine run"** — that's the seed state. Run the
workflow once (Actions → ⚡ XP Engine → Run workflow) and they fill in with your
real numbers.

**Cards look stale after a run** — GitHub caches README images through its image
proxy. The engine appends `?v=<timestamp>` to each `src` to defeat that, so a
refresh should show the new numbers. Give it a minute.

**Your name is wrong on the save-file card** — it defaults to your GitHub login.
Set `PLAYER_NAME` / `PLAYER_CLASS` / `PLAYER_ORIGIN` in
`.github/workflows/profile-stats.yml`.

**Mermaid diagram shows as raw text** — GitHub only renders mermaid in `.md` files
on github.com, not in some third-party viewers. Check on github.com itself.
