# Special Cells Explorer

A multiplayer browser game for learning about 11 specialised cells. Collect
orbs to grow, answer timed cell questions, and eat smaller players. You can also
explore the cell field guide or practice matching descriptions.

## Play in a browser

The game is designed to run in a web browser. To make it available online,
deploy this repository as a web service with WebSocket support:

1. Sign in to [Render](https://render.com/) and choose **New → Blueprint**.
2. Connect this GitHub repository and deploy the `render.yaml` blueprint.
3. Open the public URL Render gives you and share it with players.

Players only need that URL; they do not need to install anything. The web
service hosts both the game and its multiplayer server. Pushing changes to the
connected GitHub branch updates the deployed game.

## Run locally

These steps are only needed for development or running your own server:

Install the dependency and start the game server:

```sh
npm install
npm start
```

Open `http://localhost:3000` in a browser. To play multiplayer with other
people, the server must be reachable by all players; use the browser deployment
steps above for an online server.

- Move with **WASD**, the **arrow keys**, or by pointing with the mouse.
- Choose a name for your cell before joining a round.
- Each multiplayer round lasts **5 minutes**. Collect glowing orbs for 10 points
  and growth; larger cells can eat smaller players.
- Three bots roam the arena. Run into one to answer two cell questions: get both
  right to eat it and earn 40 points. Each wrong answer shrinks your cell and
  costs 30 points; eaten bots respawn after 30 seconds.
- Every 20 seconds, answer a cell question. Some questions show a picture and
  ask you to type the cell name. A correct answer earns 50 points; a wrong
  answer loses 20 points and makes your cell shrink a little.
- The leaderboard ranks the top 10 players by points, with mass as a tiebreaker.
- Use **Leave Game** to return to the start screen.

The game also supports touch movement on mobile screens.
