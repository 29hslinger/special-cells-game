"use strict";

const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { WebSocketServer, WebSocket } = require("ws");
const CELL_FACTS = require("./cells.js");

const PORT = Number(process.env.PORT) || 3000;
const WORLD = { width: 2800, height: 1900 };
const FOOD_COUNT = 240;
const TICK_RATE = 1000 / 30;
const BROADCAST_RATE = 1000 / 20;
const ROUND_DURATION = 5 * 60 * 1000;
const QUIZ_INTERVAL = 30_000;
const QUIZ_DURATION = 20_000;
const COLORS = ["#efa982", "#96d484", "#c59bdd", "#e6bb77", "#7dd4c4", "#ed8fa1", "#96b9e8", "#c9d985"];
const FOOD_COLORS = ["#f5d485", "#a9e49b", "#f2a88f", "#83d4c2", "#d9a8ed", "#ffd0a1"];
const STATIC_FILES = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/cells.js", ["cells.js", "text/javascript; charset=utf-8"]],
  ["/game.js", ["game.js", "text/javascript; charset=utf-8"]]
]);

function random(min, max) {
  return min + Math.random() * (max - min);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function radiusFor(mass) {
  return 13 + Math.sqrt(mass) * 4.2;
}

function randomPosition() {
  return { x: random(80, WORLD.width - 80), y: random(80, WORLD.height - 80) };
}

function makeFood() {
  return {
    ...randomPosition(),
    r: random(3, 5.3),
    color: FOOD_COLORS[Math.floor(Math.random() * FOOD_COLORS.length)]
  };
}

function shuffle(items) {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const server = http.createServer((request, response) => {
  const file = STATIC_FILES.get(new URL(request.url, "http://localhost").pathname);
  if (!file) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  fs.readFile(path.join(__dirname, file[0]), (error, contents) => {
    if (error) {
      console.error(`Unable to read ${file[0]}:`, error);
      response.writeHead(500);
      response.end("Unable to load game");
      return;
    }
    response.writeHead(200, {
      "Content-Type": file[1],
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    response.end(contents);
  });
});

const webSockets = new WebSocketServer({ server, maxPayload: 4096 });
const players = new Map();
const playersBySocket = new WeakMap();
const foods = Array.from({ length: FOOD_COUNT }, makeFood);
let nextPlayerId = 1;
let nextQuestionId = 1;
let questionDeck = shuffle(CELL_FACTS);
let questionIndex = 0;
let activeQuestion = null;
let nextQuestionAt = Date.now() + QUIZ_INTERVAL;
let roundEndsAt = 0;
let roundEnded = false;
let previousTick = Date.now();
let nextBroadcastAt = previousTick;

function send(socket, message) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function sendQuestion(socket, question) {
  send(socket, {
    type: "question",
    id: question.id,
    description: question.description,
    options: question.options,
    expiresAt: question.expiresAt
  });
}

function snapshot() {
  return {
    type: "state",
    players: Array.from(players.values(), player => ({
      id: player.id,
      name: player.name,
      color: player.color,
      x: player.x,
      y: player.y,
      mass: player.mass,
      score: player.score,
      alive: player.alive
    })),
    foods
  };
}

function leaderboard() {
  return Array.from(players.values())
    .sort((a, b) => b.score - a.score || b.mass - a.mass)
    .slice(0, 10)
    .map(({ id, name, score, mass }) => ({ id, name, score, mass }));
}

function broadcast(message) {
  const serialized = JSON.stringify(message);
  for (const socket of webSockets.clients) {
    if (socket.readyState === WebSocket.OPEN) socket.send(serialized);
  }
}

function beginQuestion(now) {
  if (questionIndex >= questionDeck.length) {
    questionDeck = shuffle(CELL_FACTS);
    questionIndex = 0;
  }
  const answer = questionDeck[questionIndex++];
  const distractors = shuffle(CELL_FACTS.filter(cell => cell.id !== answer.id)).slice(0, 3);
  activeQuestion = {
    id: nextQuestionId++,
    answerId: answer.id,
    answerName: answer.name,
    description: answer.description,
    options: shuffle([answer, ...distractors]).map(({ id, name }) => ({ id, name })),
    expiresAt: now + QUIZ_DURATION,
    answeredBy: new Set()
  };
  broadcast({
    type: "question",
    id: activeQuestion.id,
    description: activeQuestion.description,
    options: activeQuestion.options,
    expiresAt: activeQuestion.expiresAt
  });
}

function spawn(player) {
  const position = randomPosition();
  player.x = position.x;
  player.y = position.y;
  player.mass = 1;
  player.alive = true;
  player.respawnAt = 0;
  send(player.socket, { type: "respawn" });
}

function handleMessage(socket, message) {
  let player = playersBySocket.get(socket);
  if (message.type === "join" && !player) {
    if (roundEnded) {
      for (const previousPlayer of players.values()) {
        previousPlayer.socket.close(1000, "A new round has started");
      }
      players.clear();
      activeQuestion = null;
      roundEnded = false;
      roundEndsAt = 0;
    }
    if (!roundEndsAt) {
      roundEndsAt = Date.now() + ROUND_DURATION;
      nextQuestionAt = Date.now() + QUIZ_INTERVAL;
    }
    const id = `cell-${nextPlayerId++}`;
    const position = randomPosition();
    const requestedName = typeof message.name === "string"
      ? message.name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 16)
      : "";
    player = {
      id,
      name: requestedName || `Cell ${nextPlayerId - 1}`,
      color: COLORS[(nextPlayerId - 2) % COLORS.length],
      ...position,
      mass: 1,
      score: 0,
      alive: true,
      respawnAt: 0,
      input: { x: 0, y: 0 },
      socket
    };
    players.set(id, player);
    playersBySocket.set(socket, player);
    send(socket, { type: "welcome", id, world: WORLD, roundEndsAt });
    if (activeQuestion && activeQuestion.expiresAt > Date.now()) sendQuestion(socket, activeQuestion);
    broadcast(snapshot());
    return;
  }

  if (!player) {
    socket.close(1008, "Join the game first");
    return;
  }

  if (roundEnded) return;

  if (message.type === "input") {
    if (!Number.isFinite(message.x) || !Number.isFinite(message.y)) {
      socket.close(1008, "Invalid movement input");
      return;
    }
    player.input.x = clamp(message.x, -1, 1);
    player.input.y = clamp(message.y, -1, 1);
    const magnitude = Math.hypot(player.input.x, player.input.y);
    if (magnitude > 1) {
      player.input.x /= magnitude;
      player.input.y /= magnitude;
    }
    return;
  }

  if (message.type === "quiz-answer") {
    const question = activeQuestion;
    if (!question || question.id !== message.questionId || question.expiresAt <= Date.now() ||
        question.answeredBy.has(player.id) || !player.alive) return;
    if (typeof message.cellId !== "string" ||
        !question.options.some(option => option.id === message.cellId)) return;

    question.answeredBy.add(player.id);
    const correct = message.cellId === question.answerId;
    if (correct) player.score += 50;
    else {
      player.score -= 20;
      player.mass = Math.max(0.5, player.mass * 0.88);
    }
    send(socket, {
      type: "quiz-result",
      correct,
      answerName: question.answerName,
      mass: player.mass,
      score: player.score
    });
    return;
  }

  socket.close(1008, "Unknown game message");
}

webSockets.on("connection", socket => {
  socket.on("message", data => {
    let message;
    try {
      message = JSON.parse(data.toString());
    } catch {
      socket.close(1003, "Messages must be JSON");
      return;
    }
    if (!message || typeof message.type !== "string") {
      socket.close(1008, "Invalid game message");
      return;
    }
    handleMessage(socket, message);
  });

  socket.on("close", () => {
    for (const [id, player] of players) {
      if (player.socket === socket) {
        players.delete(id);
        broadcast(snapshot());
        break;
      }
    }
  });
});

function updateWorld(now) {
  if (roundEndsAt && !roundEnded && now >= roundEndsAt) {
    roundEnded = true;
    activeQuestion = null;
    broadcast({ type: "round-ended", leaderboard: leaderboard() });
    return;
  }
  if (roundEnded) return;

  const delta = Math.min((now - previousTick) / 1000, 0.1);
  previousTick = now;

  for (const player of players.values()) {
    if (!player.alive) {
      if (now >= player.respawnAt) spawn(player);
      continue;
    }

    const speed = 208 / Math.pow(player.mass, 0.12);
    const radius = radiusFor(player.mass);
    player.x = clamp(player.x + player.input.x * speed * delta, radius, WORLD.width - radius);
    player.y = clamp(player.y + player.input.y * speed * delta, radius, WORLD.height - radius);

    for (let i = foods.length - 1; i >= 0; i--) {
      const food = foods[i];
      if (Math.hypot(player.x - food.x, player.y - food.y) < radius + food.r) {
        player.mass += 0.19;
        player.score += 10;
        foods[i] = makeFood();
      }
    }
  }

  const activePlayers = Array.from(players.values()).filter(player => player.alive);
  for (let i = 0; i < activePlayers.length; i++) {
    const first = activePlayers[i];
    if (!first.alive) continue;
    for (let j = i + 1; j < activePlayers.length; j++) {
      const second = activePlayers[j];
      if (!second.alive ||
          Math.hypot(first.x - second.x, first.y - second.y) >= radiusFor(first.mass) + radiusFor(second.mass)) continue;

      let eater;
      let eaten;
      if (first.mass > second.mass * 1.2) [eater, eaten] = [first, second];
      else if (second.mass > first.mass * 1.2) [eater, eaten] = [second, first];
      else continue;

      eater.mass += Math.max(1, eaten.mass * 0.65);
      eaten.alive = false;
      eaten.input = { x: 0, y: 0 };
      eaten.respawnAt = now + 2500;
      send(eaten.socket, { type: "eaten", by: eater.name });
    }
  }

  if (activeQuestion && now >= activeQuestion.expiresAt) {
    activeQuestion = null;
    broadcast({ type: "quiz-ended" });
  }
  if (now >= nextQuestionAt) {
    beginQuestion(now);
    nextQuestionAt = now + QUIZ_INTERVAL;
  }
  if (now >= nextBroadcastAt) {
    broadcast(snapshot());
    nextBroadcastAt = now + BROADCAST_RATE;
  }
}

setInterval(() => updateWorld(Date.now()), TICK_RATE);

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Special Cells multiplayer running on http://localhost:${PORT}`);
});

server.on("error", error => {
  console.error("Game server failed:", error);
  process.exitCode = 1;
});
