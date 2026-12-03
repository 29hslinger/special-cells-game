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
const QUIZ_INTERVAL = 20_000;
const QUIZ_DURATION = 20_000;
const BOT_COUNT = 3;
const BOT_RADIUS = 25;
const BOT_SPEED = 82;
const BOT_RESPAWN_DELAY = 30_000;
const COLORS = ["#efa982", "#96d484", "#c59bdd", "#e6bb77", "#7dd4c4", "#ed8fa1", "#96b9e8", "#c9d985"];
const FOOD_COLORS = ["#f5d485", "#a9e49b", "#f2a88f", "#83d4c2", "#d9a8ed", "#ffd0a1"];
const STATIC_FILES = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/cells.js", ["cells.js", "text/javascript; charset=utf-8"]],
  ["/game.js", ["game.js", "text/javascript; charset=utf-8"]],
  ["/images/cells/nerve.svg", ["images/cells/nerve.svg", "image/svg+xml"]],
  ["/images/cells/sperm.svg", ["images/cells/sperm.svg", "image/svg+xml"]],
  ["/images/cells/root-hair.svg", ["images/cells/root-hair.svg", "image/svg+xml"]],
  ["/images/cells/red-blood.svg", ["images/cells/red-blood.svg", "image/svg+xml"]],
  ["/images/cells/palisade.svg", ["images/cells/palisade.svg", "image/svg+xml"]]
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

function makeBot(index) {
  const position = randomPosition();
  return {
    id: `bot-${index + 1}`,
    name: `Cell Bot ${index + 1}`,
    ...position,
    color: COLORS[(index + 3) % COLORS.length],
    radius: BOT_RADIUS,
    target: randomPosition(),
    targetAt: Date.now() + random(1500, 4000),
    availableAt: 0,
    active: true,
    engagedBy: null,
    respawnAt: 0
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
const bots = Array.from({ length: BOT_COUNT }, (_, index) => makeBot(index));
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
    scope: question.scope,
    mode: question.mode,
    description: question.description,
    image: question.image,
    options: question.options,
    expiresAt: question.expiresAt,
    step: question.step,
    total: question.total,
    encounterId: question.encounterId,
    feedback: question.feedback,
    feedbackCorrect: question.feedbackCorrect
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
    foods,
    bots: bots.map(({ id, name, x, y, color, radius, active, engagedBy }) => ({
      id,
      name,
      x,
      y,
      color,
      radius,
      active: active && !engagedBy
    }))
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

function makeQuestion(answer, now, options = {}) {
  const mode = answer.image ? "image" : "choice";
  const choices = mode === "choice"
    ? shuffle([answer, ...shuffle(CELL_FACTS.filter(cell => cell.id !== answer.id)).slice(0, 3)])
      .map(({ id, name }) => ({ id, name }))
    : [];
  return {
    id: nextQuestionId++,
    answerId: answer.id,
    answerName: answer.name,
    mode,
    image: mode === "image" ? answer.image : null,
    description: mode === "image"
      ? "Look closely at the picture. Type the name of this specialised cell."
      : answer.description,
    options: choices,
    expiresAt: options.scope === "bot" ? null : now + QUIZ_DURATION,
    scope: options.scope || "round",
    step: options.step,
    total: options.total,
    encounterId: options.encounterId,
    answeredBy: options.scope === "bot" ? null : new Set()
  };
}

function publicQuestion(question) {
  return {
    id: question.id,
    scope: question.scope,
    mode: question.mode,
    description: question.description,
    image: question.image,
    options: question.options,
    expiresAt: question.expiresAt,
    step: question.step,
    total: question.total,
    encounterId: question.encounterId,
    feedback: question.feedback,
    feedbackCorrect: question.feedbackCorrect
  };
}

function beginQuestion(now) {
  if (questionIndex >= questionDeck.length) {
    questionDeck = shuffle(CELL_FACTS);
    questionIndex = 0;
  }
  activeQuestion = makeQuestion(questionDeck[questionIndex++], now);
  activeQuestion.answeredBy = new Set();
  broadcast({
    type: "question",
    ...publicQuestion(activeQuestion)
  });
}

function normalizeAnswer(value) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function isCorrectAnswer(question, message) {
  if (question.mode === "choice") return message.cellId === question.answerId;
  if (typeof message.answer !== "string") return false;
  const acceptedAnswers = [
    question.answerId,
    question.answerName,
    question.answerName.replace(/\s+cells?$/i, "")
  ].map(normalizeAnswer);
  return acceptedAnswers.includes(normalizeAnswer(message.answer.trim()));
}

function releaseBotEncounter(player, now, eaten) {
  const encounter = player.botEncounter;
  if (!encounter) return null;
  const bot = bots.find(candidate => candidate.id === encounter.botId);
  player.botEncounter = null;
  if (!bot) return null;
  bot.engagedBy = null;
  if (eaten) {
    bot.active = false;
    bot.respawnAt = now + BOT_RESPAWN_DELAY;
  } else {
    bot.availableAt = now + 2500;
    bot.target = randomPosition();
    bot.targetAt = now + random(1500, 4000);
  }
  return bot;
}

function startBotEncounter(player, bot, now) {
  const encounterId = `encounter-${nextQuestionId++}`;
  const answers = shuffle(CELL_FACTS).slice(0, 2);
  const encounter = {
    id: encounterId,
    botId: bot.id,
    questions: answers.map((answer, index) => makeQuestion(answer, now, {
      scope: "bot",
      step: index + 1,
      total: 2,
      encounterId
    })),
    step: 0,
    wrongAnswers: 0,
    wrongAnswerName: ""
  };
  player.botEncounter = encounter;
  player.input = { x: 0, y: 0 };
  bot.engagedBy = player.id;
  sendQuestion(player.socket, encounter.questions[encounter.step]);
}

function resumeRoundQuestion(player, now) {
  if (activeQuestion && activeQuestion.expiresAt > now &&
      !activeQuestion.answeredBy.has(player.id) && player.alive) {
    sendQuestion(player.socket, activeQuestion);
  }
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
      for (const bot of bots) {
        bot.active = true;
        bot.engagedBy = null;
        bot.respawnAt = 0;
        bot.availableAt = 0;
      }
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
      botEncounter: null,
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
    if (player.botEncounter) {
      player.input = { x: 0, y: 0 };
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
    if (question.mode === "choice" &&
        (typeof message.cellId !== "string" ||
         !question.options.some(option => option.id === message.cellId))) return;
    if (question.mode === "image" && typeof message.answer !== "string") return;

    question.answeredBy.add(player.id);
    const correct = isCorrectAnswer(question, message);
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

  if (message.type === "bot-answer") {
    const encounter = player.botEncounter;
    const question = encounter?.questions[encounter.step];
    if (!player.alive || !question || message.encounterId !== encounter.id ||
        message.questionId !== question.id) return;
    if (question.mode === "choice" &&
        (typeof message.cellId !== "string" ||
         !question.options.some(option => option.id === message.cellId))) return;
    if (question.mode === "image" && typeof message.answer !== "string") return;

    const now = Date.now();
    const correct = isCorrectAnswer(question, message);
    if (!correct) {
      player.score -= 30;
      player.mass = Math.max(0.5, player.mass * 0.75);
      encounter.wrongAnswers++;
      encounter.wrongAnswerName = question.answerName;
    }

    encounter.step++;
    if (encounter.step < encounter.questions.length) {
      const nextQuestion = encounter.questions[encounter.step];
      nextQuestion.feedback = correct
        ? `Correct — ${question.answerName}. One more question!`
        : `Not quite — ${question.answerName}. You lost 30 points and shrank. One more question!`;
      nextQuestion.feedbackCorrect = correct;
      sendQuestion(socket, nextQuestion);
      broadcast(snapshot());
      return;
    }

    const succeeded = encounter.wrongAnswers === 0;
    if (succeeded) {
      player.score += 40;
      player.mass += 1;
    }
    releaseBotEncounter(player, now, succeeded);
    send(socket, {
      type: "bot-result",
      correct: succeeded,
      eaten: succeeded,
      answerName: encounter.wrongAnswerName,
      penalty: encounter.wrongAnswers * 30,
      mass: player.mass,
      score: player.score
    });
    resumeRoundQuestion(player, now);
    broadcast(snapshot());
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
        if (player.botEncounter) releaseBotEncounter(player, Date.now(), false);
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

  for (const bot of bots) {
    if (!bot.active) {
      if (now >= bot.respawnAt) {
        Object.assign(bot, randomPosition(), {
          active: true,
          respawnAt: 0,
          target: randomPosition(),
          targetAt: now + random(1500, 4000)
        });
      }
      continue;
    }
    if (bot.engagedBy) continue;
    if (now >= bot.targetAt || Math.hypot(bot.target.x - bot.x, bot.target.y - bot.y) < 30) {
      bot.target = randomPosition();
      bot.targetAt = now + random(1500, 4000);
    }
    const dx = bot.target.x - bot.x;
    const dy = bot.target.y - bot.y;
    const distanceToTarget = Math.hypot(dx, dy) || 1;
    bot.x = clamp(bot.x + dx / distanceToTarget * BOT_SPEED * delta, bot.radius, WORLD.width - bot.radius);
    bot.y = clamp(bot.y + dy / distanceToTarget * BOT_SPEED * delta, bot.radius, WORLD.height - bot.radius);
  }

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

  for (const bot of bots) {
    if (!bot.active || bot.engagedBy || now < bot.availableAt) continue;
    const player = Array.from(players.values()).find(candidate =>
      candidate.alive && !candidate.botEncounter &&
      Math.hypot(candidate.x - bot.x, candidate.y - bot.y) < radiusFor(candidate.mass) + bot.radius
    );
    if (player) startBotEncounter(player, bot, now);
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
      if (eaten.botEncounter) {
        releaseBotEncounter(eaten, now, false);
        send(eaten.socket, { type: "bot-cancelled" });
      }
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
