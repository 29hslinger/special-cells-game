# Special Cells Explorer

A multiplayer browser game for learning about 11 specialised cells. Collect
orbs to grow, answer timed cell questions, and eat smaller players. You can also
explore the cell field guide or practice matching descriptions.

## Play

Install the dependency and start the game server:

```sh
npm install
npm start
```

Open `http://localhost:3000` in multiple browser tabs or devices connected to
the same hosted server to join the same arena. The server must be reachable by
all players; deploy it with WebSocket support for online play.

- Move with **WASD**, the **arrow keys**, or by pointing with the mouse.
- Choose a name for your cell before joining a round.
- Each multiplayer round lasts **5 minutes**. Collect glowing orbs for 10 points
  and growth; larger cells can eat smaller players.
- Every 30 seconds, match the cell description to a cell name. A correct answer
  earns 50 points; a wrong answer loses 20 points and makes your cell shrink a little.
- The leaderboard ranks the top 10 players by points, with mass as a tiebreaker.
- Use **Leave Game** to return to the guide and practice quiz.

The game also supports touch movement on mobile screens.
