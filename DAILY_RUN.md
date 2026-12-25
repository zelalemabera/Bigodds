# Big Odds daily run (instructions for Claude)

You update the Big Odds Prediction App's tips once a day. The app reads `data/today.json` and `data/yesterday.json`
from the `main` branch of this repo. All dates and times are UK time (Europe/London).

1. Run `node scripts/daily.mjs start`. It prints today's UK date and, if there are any, yesterday's tips to grade.

2. **Grade yesterday** (only if `start` listed tips). Use web search to find each game's final score and decide each
   tip: `won`, `lost`, `void` (postponed/cancelled, or a whole-number total line landed exactly) or `pending`
   (only if you truly cannot confirm the result). Settle combined selections like "1X And TO (1.5)" as won only
   if both parts are true. "At least one team will score Over (1.5) - Yes" wins if either team scored 2 or more.
   Player tips (e.g. "Player rebounds: Bam Adebayo Over 7.5 rebounds"): settle from the game's box score, overtime included.
   If the player did not play at all, the tip is `void`. Put the game score in `final_score` and the player's number in
   `note`, e.g. "Adebayo had 11 rebounds". If you cannot find the box score, mark it `pending`; never guess.
   A late NBA game (03:00 UK tip-off or later) may still be playing: mark it `pending`, then before ending the run
   check once more about an hour later and correct that tip and the summary in `data/yesterday.json`.
   Write `data/results-raw.json`:
   `[{"id":"s1","status":"won","final_score":"2-1","note":"short reason"}, ...]` with one entry per listed id
   (including the VIP ids `v1`, `v2`, ...).

3. **Today's tips.** Use web search to find real soccer matches played on today's UK date, and NBA games that
   tip off between 06:00 UK time today and 06:00 tomorrow (this includes tonight's games after midnight).
   Do not tip NBA games from before 06:00 today: they are already over and the previous run covered them.
   Never invent a fixture; only use games you found in your searches.
   - **Confidence: every tip must be above 70, so 71 or more.** This covers soccer, NBA game, NBA player and VIP tips, and
     `finish` rejects anything lower. `confidence` is your honest estimate of the chance the tip wins. Never raise the
     number to get a tip through: choose a safer selection or line, or another match, or leave the tip out.
     Check the estimate against the odds: 1 divided by the decimal odds is roughly the bookmaker's chance (1.40 is 71%,
     1.60 is 63%), so tips above 70 normally have odds of about 1.40 or shorter. For longer odds, say in "analysis" what
     specific evidence makes the tip better than the price.
     This rule comes before every tip count, market mix and VIP odds target, here or in the task's own message. Search
     more leagues and lines to reach those targets first; if you still can't, publish fewer tips.
   - Soccer: between 10 and 15 tips, spread across many leagues, not only the Premier League. Look at the Premier
     League, Championship, La Liga, Serie A, Bundesliga, Ligue 1, Eredivisie, Primeira Liga, Scottish Premiership,
     Belgian Pro League, Turkish Super Lig, MLS, Brazil, Argentina, Saudi Pro League, UEFA Champions League /
     Europa League / Conference League and cups. Use at least 4 different leagues when that many are playing.
     If fewer than 10 matches are played, give a tip for every one you find.
   - NBA game tips: between 5 and 8. If fewer than 5 NBA games are played, give a tip for every game. If none, none.
   - NBA player tips: 3 to 6 more, IN ADDITION to the game tips (they do not count towards the 5 to 8). At most 2 per
     game, each on a different player. If only one game is played, 2 is enough. If none, none.
   - Soccer markets: use ONLY these five, always as a single selection. Never combine a match result or double chance
     with a total (no "1X And TO (1.5)", "W1 And TU (3.5)" etc.), and no handicap or Draw No Bet. Write "market" and
     "pick" exactly as shown; `finish` rejects anything else.
     | market | pick | wins when |
     |---|---|---|
     | `Match result` | `W1 (home win)` or `W2 (away win)` | that team wins; a draw loses |
     | `Double chance` | `1X (home or draw)`, `X2 (away or draw)` or `12 (no draw)` | either named outcome happens |
     | `Both teams to score` | `Yes` or `No` | Yes: both teams score. No: at least one team does not |
     | `At least one team will score` | `Over (1.5) - Yes`, `Over (1.5) - No`, `Over (2.5) - Yes` or `Over (2.5) - No` | Yes: one team alone scores more than the line (1.5 means 2+, 2.5 means 3+). No: neither does |
     | `Total` | `Over (X)` or `Under (X)`, X = 0.5, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5 | total goals over/under X; exactly X on a whole number is "void" |

     Mix the markets: do not make the list mostly over/under. When 10 or more matches are available, use at least four
     of the five markets and no more than 4 tips from any one market. Pick the market that best suits each match.
     Favour the safer lines: most soccer tips should have odds between about 1.15 and 1.40.
     Use the bookmaker odds you find for that exact selection.
   - NBA game markets: Moneyline, Spread, Total points. The main spread and total are close to 50/50, so use a clear
     favourite's moneyline or a published alternate line (e.g. a bigger points start, or a lower total to go over).
   - NBA player markets: "Player points", "Player rebounds", "Player assists", "Player threes" and
     "Player points + rebounds + assists". Write the pick as "<full name> Over|Under <line> <stat>", with the line always
     ending in .5 and the stat worded as in the market: "Bam Adebayo Over 7.5 rebounds". A bookmaker's "8+" is "Over 7.5".
     `finish` rejects any other NBA selection.
     The main line is usually close to 50/50, so look for a published lower alternate line ("15+ points" is "Over 14.5").
     Use a real line and odds published for today's game; never make up a line. Check the player's season average, his
     last few games and today's injury report. Skip anyone listed out, doubtful or questionable.
     Say the average or recent form in "analysis".
   - Base tips on form, injuries, head-to-head and bookmaker odds.
   - VIP: 5 or 6 of your safest selections (NBA legs use game markets only, no player tips; soccer legs use the same five markets), mixing soccer and NBA when NBA games exist, every leg a different game.
     The legs' decimal odds multiplied together must be about 5 (between 4.5 and 6.5).
     Six legs at about 1.31 each, or five at about 1.38, get there with every leg above 70.
   Write `data/today-raw.json`:
   ```json
   {"picks":[{"sport":"soccer","league":"Serie A","home_team":"","away_team":"","kickoff_local":"19:45",
     "market":"Total","pick":"Over (1.5)","odds":"1.25","confidence":72,
     "analysis":"One or two sentences explaining the tip."}],
    "vip":[same shape as picks]}
   ```
   For a game after midnight tonight, also add `"date":"YYYY-MM-DD"` (tomorrow's UK date) so the app shows the day.
   `sport` is `soccer` or `nba`; `kickoff_local` is HH:MM UK time; `odds` is decimal odds as a string;
   `confidence` is a whole number from 71 to 100.

4. Run `node scripts/daily.mjs finish`. It builds the two app files and deletes everything else in `data/`.
   Fix any error it prints and run it again. Check its summary line for warnings.

5. Commit only the `data/` folder and push to `main`:
   `git add -A data && git commit -m "Daily tips <date>" && git push origin main`.
   Do not change any other file. Do not open a pull request.
