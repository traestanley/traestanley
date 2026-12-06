# Hashmark Heroes

An original 8-bit football game for phones and desktop browsers. You call the plays, guess the blitz, and run a franchise.

## What's in it

- **Tecmo-style play calling.** Each team carries an 8-play playbook picked from a library of **60 plays** (36 passes and 24 runs across 5 formations). On defense you pick from the *offense's* 8 plays. Guess right and your blitz always gets home: rushers ignore blocks and defensive backs jump the routes.
- **Swap plays and players.** You can edit your playbook, reorder your depth chart, cut players, draft rookies, and sign from a free-agent pool of **48 players** every off-season.
- **32 teams in the 32 pro-football cities** (HOU, DAL, JAX, TEN…), with original team names and colours.
- **Franchise mode capped at 20 seasons.** Each season has a 17-game schedule and an 8-team playoff. Players age, improve and retire. There's a salary cap, a 3-round draft, and season history with champions and MVPs.
- **League-wide stats.** Every player in the league has stats tracked, whether a game is played or simulated: passing, rushing, receiving, tackles, sacks, interceptions and field goals. You get league leaders for the season and for careers.
- **Play a friend on the same Wi-Fi.** One computer runs a tiny server and both phones open its address.
- **Sound:** original chiptune music for the menus and for games, crowd noise that swells on big plays, sacks, picks and touchdowns, a referee's whistle after every play, kick sounds, an end-of-quarter buzzer, and arcade sound effects. Everything is synthesized live, with no audio files. Music and effects can be turned off separately from the pause menu.
- **Real 11-on-11 football.** Five offensive linemen and a 4-3 defense. On runs, linemen block down, the tight end and fullback climb to the linebackers, and receivers block their corners, so holes open where the play is designed to go.
- **Teams switch ends every quarter**, like a real game. Each team drives toward the opposite end zone in the 2nd and 4th quarters, and the controls follow the screen.
- Rain and snow, three difficulty levels, four quarter lengths, touch controls and keyboard controls.

## Play it

Open `index.html` in a browser. Exhibition and franchise mode work offline, and the franchise saves on the device.

### Wi-Fi multiplayer

Browsers can't connect phone-to-phone on their own, so one computer on your network relays the game:

```sh
cd hashmark-heroes
node server.js          # needs Node.js 18+, nothing to install
```

The server prints an address like `http://192.168.1.20:8080`. Open that address on both phones and tap **Play a friend on Wi-Fi**. One player hosts and the other joins with the 4-letter code.

## Controls

| | Keyboard | Touch |
|---|---|---|
| Snap the ball | Z / Space | A button |
| Move | Arrows / WASD | Drag on the left side of the screen |
| A: pass, dive, break tackles (mash) | Z / Space | A button |
| B: move the yellow ring to the next receiver (before or after the snap), switch defender | X | B button |
| Receivers are numbered 1–5 | | |
| Throw to a specific receiver | – | Tap them |
| Call play 1–8 | 1–8 | Tap a card |

Nothing moves on its own. The play waits for you to snap, and your ball carrier only runs where you steer him. The defender you control plays on his own until you first move him.

## Code

The source lives in `src/`. `node build.js` combines it into the single-file `index.html`.

- `data.js`: teams, player generation, ratings, and the 60-play library
- `engine.js`: the on-field simulation (blocking, routes, coverage, tackling, the blitz rule)
- `league.js`: schedule, play-by-play simulator for other games, stats, playoffs, off-season and the 20-season cap
- `render.js`: the pixel-art field and players
- `ui.js`: menus, franchise hub, play calling and controls
- `net.js` and `server.js`: Wi-Fi play (the host's browser runs the game, the guest streams inputs)
