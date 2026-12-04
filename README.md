# Special Cells: A Differentiation Game

A multiplayer browser game about stem cells becoming specialized cells. Choose
an embryonic stem cell, somatic stem cell, or meristem cell, earn points, then
differentiate into a cell from that starter's lineage. Cell specialization
changes identity and appearance; each arena is shared by players who choose
that map.

Meristem cells play in **Meristem Grove**, a green plant-themed arena with root
beds and hedges. Embryonic and Somatic Stem Cells share **Tissue Network**, a
red-pink arena with its own vessel-like paths and tissue nodes. Players,
resources, and collisions stay within their selected arena.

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
- Choose a name and a starter cell before joining a round. Each multiplayer
  round lasts **5 minutes**. The highest-ranked player when time runs out wins.
- Collect glowing orbs for 10 points and growth; larger cells can eat smaller
  players.
- Find one of the **30 special orbs** to open a cell question. Special orbs
  respawn at a random location after 1 second; answer within 10 seconds.
- At **100 points**, choose one compatible specialized cell. This choice is
  permanent for the round and gives you that cell's unique ability.
- Embryonic Stem Cells can become nerve, muscle, sperm, red blood, white blood,
  egg, or ciliated cells.
- Somatic Stem Cells can become muscle, nerve, red blood, white blood, or
  ciliated cells.
- Meristem Cells can become root hair or palisade cells.
- Muscle cells gain 20% more mass from eating another cell. Nerve cells can dash
  for 0.6 seconds (15-second cooldown); sperm cells move 12% faster.
- Root hair cells collect food from 30% farther away. Ciliated cells collect
  from a wider area while moving. Red blood cells earn 10 extra points per food
  during a 4-second oxygen rush (20-second cooldown).
- White blood cells can resist being eaten for 2 seconds (25-second cooldown).
  They are also the only cells that can eat the two animal-map bots. Touching a
  bot starts two sequential timed questions; answer both correctly to remove it.
- Egg cells respawn with extra mass. When a Sperm Cell and Egg Cell touch, each
  gains 40 points and both teleport to a random location with a 2-second cooldown.
- Palisade cells collect glowing light orbs. After collecting 3, Photosynthesis
  consumes them to gain 2 mass and 20 points (20-second cooldown). Root Hair
  cells can collect blue water orbs for 10 points and 0.19 mass.
- The animal map has two oxygen bubbles and two marked delivery zones. Only Red
  Blood Cells can carry oxygen; successful delivery earns 40 points. Bubbles
  respawn 30 seconds after pickup.
- Animal-map bots chase the closest living cell and remove 10 points every 2
  seconds. They do not target or attack each other, and no cell except a White
  Blood Cell can eat them.
- Read the description and choose the matching cell. A correct answer earns 50
  points; a wrong answer loses 20 points and makes your cell shrink a little.
- Press **E** or use the on-screen ability button to activate an active ability.
- The leaderboard ranks the top 10 players by points, with mass as a tiebreaker.
- Use **Leave Game** to return to the start screen.

The game also supports touch movement on mobile screens.
