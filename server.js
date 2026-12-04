"use strict";

const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { WebSocketServer, WebSocket } = require("ws");
const { CELL_FACTS, CELL_LINEAGES, CELL_ABILITIES } = require("./cells.js");

const PORT = Number(process.env.PORT) || 3000;
const WORLD = { width: 2800, height: 1900 };
const MAPS = {
  plant: {
    id: "plant",
    name: "Meristem Grove",
    width: WORLD.width,
    height: WORLD.height,
    theme: {
      base: "#10271d",
      center: "#254f35",
      middle: "#173b2b",
      edge: "#0b2018",
      grid: "#d9ffd40c",
      detail: "#b5e89228",
      boundary: "#c8f19a70",
      structure: "#21462d",
      structureEdge: "#85b86a",
      accent: "#bbdd79",
      cellColor: "#8fcb75",
      foodColors: ["#b5df78", "#e4d986", "#8acb91", "#d8ec9e"]
    },
    obstacles: [
      { kind: "root-bed", x: 520, y: 430, radius: 92 },
      { kind: "root-bed", x: 1120, y: 690, radius: 70 },
      { kind: "root-bed", x: 1890, y: 510, radius: 115 },
      { kind: "root-bed", x: 760, y: 1370, radius: 100 },
      { kind: "root-bed", x: 2100, y: 1410, radius: 90 },
      { kind: "hedge", x: 1320, y: 1210, width: 270, height: 58 }
    ]
  },
  animal: {
    id: "animal",
    name: "Tissue Network",
    width: WORLD.width,
    height: WORLD.height,
    theme: {
      base: "#2b1923",
      center: "#603347",
      middle: "#422333",
      edge: "#21151e",
      grid: "#ffd9e50c",
      detail: "#f7b7c82a",
      boundary: "#f8b8ca70",
      structure: "#5a2a3a",
      structureEdge: "#d5879b",
      accent: "#f2a0b2",
      cellColor: "#e78a9e",
      foodColors: ["#f0a0a9", "#f6c18c", "#df8aab", "#f3d09a"]
    },
    obstacles: [
      { kind: "tissue-wall", x: 430, y: 420, width: 390, height: 54 },
      { kind: "tissue-wall", x: 1040, y: 830, width: 58, height: 360 },
      { kind: "tissue-wall", x: 1660, y: 510, width: 430, height: 58 },
      { kind: "tissue-wall", x: 1940, y: 1260, width: 58, height: 390 },
      { kind: "tissue-wall", x: 580, y: 1470, width: 400, height: 58 },
      { kind: "tissue-node", x: 1370, y: 390, radius: 78 },
      { kind: "tissue-node", x: 1450, y: 1450, radius: 92 }
    ]
  }
};
const FOOD_COUNT = 240;
const TICK_RATE = 1000 / 30;
const BROADCAST_RATE = 1000 / 20;
const ROUND_DURATION = 5 * 60 * 1000;
const DIFFERENTIATION_THRESHOLD = 100;
const QUIZ_DURATION = 10_000;
const BOT_ATTACK_INTERVAL = 2_000;
const OXYGEN_RESPAWN_DELAY = 30_000;
const PLANT_ORB_RESPAWN_DELAY = 20_000;
const SPECIAL_ORB_RESPAWN_DELAY = 1_000;
const SPECIAL_ORBS_PER_MAP = 15;
const OXYGEN_SCORE = 40;
const SPERM_EGG_SCORE = 40;
const QUESTION_BANK = CELL_FACTS.flatMap(cell => [
  { answer: cell, description: cell.description },
  { answer: cell, description: cell.feature }
]);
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

function collidesWithObstacle(obstacle, x, y, radius) {
  if (obstacle.radius) return Math.hypot(x - obstacle.x, y - obstacle.y) < radius + obstacle.radius;
  const nearestX = clamp(x, obstacle.x, obstacle.x + obstacle.width);
  const nearestY = clamp(y, obstacle.y, obstacle.y + obstacle.height);
  return Math.hypot(x - nearestX, y - nearestY) < radius;
}

function collidesWithMap(mapId, x, y, radius) {
  return MAPS[mapId].obstacles.some(obstacle => collidesWithObstacle(obstacle, x, y, radius));
}

function randomPosition(mapId, radius = 8) {
  const map = MAPS[mapId];
  for (let attempt = 0; attempt < 120; attempt++) {
    const position = { x: random(80, map.width - 80), y: random(80, map.height - 80) };
    if (!collidesWithMap(mapId, position.x, position.y, radius)) return position;
  }
  return { x: map.width / 2, y: map.height / 2 };
}

function makeFood(mapId) {
  const colorOptions = MAPS[mapId].theme.foodColors;
  return {
    ...randomPosition(mapId, 6),
    mapId,
    r: random(3, 5.3),
    color: colorOptions[Math.floor(Math.random() * colorOptions.length)]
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
const foods = Object.keys(MAPS).flatMap(mapId =>
  Array.from({ length: FOOD_COUNT }, () => makeFood(mapId))
);
const OXYGEN_ZONES = [
  { id: "oxygen-zone-a", x: 620, y: 1500, radius: 85 },
  { id: "oxygen-zone-b", x: 2200, y: 420, radius: 85 }
];
let oxygenCounter = 0;
const oxygenBubbles = Array.from({ length: 2 }, () => ({
  id: `oxygen-${++oxygenCounter}`,
  mapId: "animal",
  active: true,
  respawnAt: 0,
  ...randomPosition("animal", 12)
}));
let plantOrbCounter = 0;
const plantOrbs = [
  ...Array.from({ length: 5 }, () => ({
    id: `light-${++plantOrbCounter}`, kind: "light", mapId: "plant", active: true, respawnAt: 0,
    ...randomPosition("plant", 8)
  })),
  ...Array.from({ length: 12 }, () => ({
    id: `water-${++plantOrbCounter}`, kind: "water", mapId: "plant", active: true, respawnAt: 0,
    ...randomPosition("plant", 8)
  }))
];
let specialOrbCounter = 0;
const specialOrbs = Object.keys(MAPS).flatMap(mapId =>
  Array.from({ length: SPECIAL_ORBS_PER_MAP }, () => ({
    id: `question-${++specialOrbCounter}`,
    mapId,
    active: true,
    respawnAt: 0,
    ...randomPosition(mapId, 10)
  }))
);
const bots = Array.from({ length: 2 }, (_, index) => ({
  id: `bot-${index + 1}`,
  mapId: "animal",
  radius: 24,
  nextAttackAt: 0,
  encounterCooldownUntil: 0,
  active: true,
  ...randomPosition("animal", 24)
}));
const botEncounters = new Map();
let nextPlayerId = 1;
let nextQuestionId = 1;
let questionDeck = shuffle(QUESTION_BANK);
let questionIndex = 0;
const activeQuestions = new Map();
let roundEndsAt = 0;
let roundEnded = false;
let previousTick = Date.now();
let nextBroadcastAt = previousTick;

function send(socket, message) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function sendBotQuestion(player, encounter) {
  send(player.socket, {
    type: "bot-question",
    botId: encounter.botId,
    questionIndex: encounter.questionIndex,
    id: encounter.question.id,
    description: encounter.question.description,
    options: encounter.question.options,
    expiresAt: encounter.question.expiresAt
  });
}

function startBotEncounter(player, bot, now) {
  if (botEncounters.has(player.id) || now < bot.encounterCooldownUntil) return;
  let prompt;
  do {
    prompt = questionDeck[questionIndex++];
    if (questionIndex >= questionDeck.length) {
      questionDeck = shuffle(QUESTION_BANK);
      questionIndex = 0;
    }
  } while (!prompt);
  const encounter = {
    botId: bot.id,
    questionIndex: 1,
    question: makeQuestion(prompt, now)
  };
  botEncounters.set(player.id, encounter);
  sendBotQuestion(player, encounter);
}

function snapshot(mapId) {
  return {
    type: "state",
    players: Array.from(players.values()).filter(player => player.mapId === mapId).map(player => ({
      id: player.id,
      name: player.name,
      color: player.color,
      x: player.x,
      y: player.y,
      mass: player.mass,
      score: player.score,
      starterCellId: player.starterCellId,
      currentCellId: player.currentCellId,
      differentiationAvailable: player.differentiationAvailable,
      differentiated: player.differentiated,
      abilityCooldownUntil: player.abilityCooldownUntil,
      abilityActiveUntil: player.abilityActiveUntil,
      carriedOxygen: player.carriedOxygen,
      lightOrbs: player.lightOrbs,
      alive: player.alive
    })),
    foods: foods.filter(food => food.mapId === mapId).map(({ x, y, r, color }) => ({ x, y, r, color })),
    bots: mapId === "animal" ? bots.filter(bot => bot.active).map(({ id, x, y, radius }) => ({ id, x, y, radius })) : [],
    oxygenBubbles: mapId === "animal" ? oxygenBubbles.filter(bubble => bubble.active).map(({ id, x, y }) => ({ id, x, y })) : [],
    oxygenZones: mapId === "animal" ? OXYGEN_ZONES : [],
    plantOrbs: mapId === "plant" ? plantOrbs.filter(orb => orb.active).map(({ id, kind, x, y }) => ({ id, kind, x, y })) : [],
    specialOrbs: specialOrbs.filter(orb => orb.mapId === mapId && orb.active).map(({ id, x, y }) => ({ id, x, y }))
  };
}

function broadcastSnapshots() {
  for (const player of players.values()) send(player.socket, snapshot(player.mapId));
}

function leaderboard() {
  return Array.from(players.values())
    .sort((a, b) => b.score - a.score || b.mass - a.mass)
    .slice(0, 10)
    .map(({ id, name, score, mass }) => ({ id, name, score, mass }));
}

function updateDifferentiationStatus(player) {
  if (!player.differentiated && player.score >= DIFFERENTIATION_THRESHOLD) {
    player.differentiationAvailable = true;
  }
}

function broadcast(message) {
  const serialized = JSON.stringify(message);
  for (const socket of webSockets.clients) {
    if (socket.readyState === WebSocket.OPEN) socket.send(serialized);
  }
}

function makeQuestion(prompt, now) {
  const { answer } = prompt;
  const choices = shuffle([
    answer,
    ...shuffle(CELL_FACTS.filter(cell => cell.id !== answer.id)).slice(0, 3)
  ]).map(({ id, name }) => ({ id, name }));
  return {
    id: nextQuestionId++,
    answerId: answer.id,
    answerName: answer.name,
    description: prompt.description,
    options: choices,
    expiresAt: now + QUIZ_DURATION
  };
}

function publicQuestion(question) {
  return {
    id: question.id,
    description: question.description,
    options: question.options,
    expiresAt: question.expiresAt
  };
}

function beginQuestion(player, now) {
  if (questionIndex >= questionDeck.length) {
    questionDeck = shuffle(QUESTION_BANK);
    questionIndex = 0;
  }
  const question = makeQuestion(questionDeck[questionIndex++], now);
  activeQuestions.set(player.id, question);
  send(player.socket, { type: "question", ...publicQuestion(question) });
}

function spawn(player) {
  const position = randomPosition(player.mapId, radiusFor(1));
  player.x = position.x;
  player.y = position.y;
  player.mass = player.currentCellId === "egg" ? CELL_ABILITIES.egg.respawnMass : 1;
  player.carriedOxygen = false;
  player.alive = true;
  player.respawnAt = 0;
  send(player.socket, { type: "respawn" });
}

function handleMessage(socket, message) {
  let player = playersBySocket.get(socket);
  if (message.type === "join" && !player) {
    if (typeof message.starterCellId !== "string" || !Object.hasOwn(CELL_LINEAGES, message.starterCellId)) {
      socket.close(1008, "Choose a valid starter cell");
      return;
    }
    if (roundEnded) {
      for (const previousPlayer of players.values()) {
        previousPlayer.socket.close(1000, "A new round has started");
      }
      players.clear();
      activeQuestions.clear();
      roundEnded = false;
      roundEndsAt = 0;
    }
    if (!roundEndsAt) {
      roundEndsAt = Date.now() + ROUND_DURATION;
    }
    const id = `cell-${nextPlayerId++}`;
    const mapId = message.starterCellId === "meristem" ? "plant" : "animal";
    const map = MAPS[mapId];
    const position = randomPosition(mapId, radiusFor(1));
    const requestedName = typeof message.name === "string"
      ? message.name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 16)
      : "";
    player = {
      id,
      name: requestedName || `Cell ${nextPlayerId - 1}`,
      color: map.theme.cellColor,
      mapId,
      starterCellId: message.starterCellId,
      currentCellId: message.starterCellId,
      differentiationAvailable: false,
      differentiated: false,
      abilityCooldownUntil: 0,
      abilityActiveUntil: 0,
      nextPassiveAbilityAt: 0,
      carriedOxygen: false,
      lightOrbs: 0,
      spermEggCooldownUntil: 0,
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
    send(socket, {
      type: "welcome",
      id,
      world: { width: map.width, height: map.height },
      map: { id: map.id, name: map.name, theme: map.theme, obstacles: map.obstacles },
      roundEndsAt
    });
    broadcastSnapshots();
    return;
  }

  if (!player) {
    socket.close(1008, "Join the game first");
    return;
  }

  if (roundEnded) return;

  if (message.type === "differentiate") {
    const allowedCells = CELL_LINEAGES[player.starterCellId];
    if (!player.alive || !player.differentiationAvailable || player.differentiated ||
        typeof message.cellId !== "string" || !allowedCells.includes(message.cellId)) return;
    player.currentCellId = message.cellId;
    player.differentiationAvailable = false;
    player.differentiated = true;
    player.abilityCooldownUntil = 0;
    player.abilityActiveUntil = 0;
    player.nextPassiveAbilityAt = CELL_ABILITIES[message.cellId].scoreIntervalMs
      ? Date.now() + CELL_ABILITIES[message.cellId].scoreIntervalMs
      : 0;
    broadcastSnapshots();
    return;
  }

  if (message.type === "activate-ability") {
    const ability = CELL_ABILITIES[player.currentCellId];
    const now = Date.now();
    if (!player.alive || !ability || ability.mode !== "active") {
      send(socket, { type: "ability-result", accepted: false, reason: "This cell has no active ability." });
      return;
    }
    if (now < player.abilityCooldownUntil) {
      send(socket, { type: "ability-result", accepted: false, reason: "Your ability is recharging." });
      return;
    }
    if (player.currentCellId === "palisade") {
      if (player.lightOrbs < ability.lightOrbCost) {
        send(socket, { type: "ability-result", accepted: false, reason: `Collect ${ability.lightOrbCost - player.lightOrbs} more light orb${ability.lightOrbCost - player.lightOrbs === 1 ? "" : "s"}.` });
        return;
      }
      player.lightOrbs -= ability.lightOrbCost;
      player.mass += ability.massReward;
      player.score += ability.scoreReward;
      updateDifferentiationStatus(player);
    }
    player.abilityActiveUntil = now + ability.durationMs;
    player.abilityCooldownUntil = now + ability.cooldownMs;
    send(socket, {
      type: "ability-result",
      accepted: true,
      name: ability.name,
      activeUntil: player.abilityActiveUntil,
      cooldownUntil: player.abilityCooldownUntil
    });
    broadcastSnapshots();
    return;
  }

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

  if (message.type === "bot-quiz-answer") {
    const encounter = botEncounters.get(player.id);
    if (!encounter || encounter.question.id !== message.questionId || encounter.question.expiresAt <= Date.now()) return;
    const correct = typeof message.cellId === "string" && message.cellId === encounter.question.answerId;
    const bot = bots.find(candidate => candidate.id === encounter.botId);
    if (!correct) {
      botEncounters.delete(player.id);
      if (bot) bot.encounterCooldownUntil = Date.now() + 5000;
      send(socket, { type: "bot-quiz-ended", success: false });
      return;
    }
    if (encounter.questionIndex === 1) {
      encounter.questionIndex = 2;
      let prompt = questionDeck[questionIndex++];
      if (questionIndex >= questionDeck.length) {
        questionDeck = shuffle(QUESTION_BANK);
        questionIndex = 0;
      }
      if (!prompt) prompt = QUESTION_BANK[0];
      encounter.question = makeQuestion(prompt, Date.now());
      sendBotQuestion(player, encounter);
      return;
    }
    botEncounters.delete(player.id);
    if (bot) bot.active = false;
    player.mass += 1;
    player.score += 20;
    send(socket, { type: "bot-quiz-ended", success: true, answerName: encounter.question.answerName });
    broadcastSnapshots();
    return;
  }

  if (message.type === "quiz-answer") {
    const question = activeQuestions.get(player.id);
    if (!question || question.id !== message.questionId || question.expiresAt <= Date.now() || !player.alive) return;
    if (typeof message.cellId !== "string" ||
        !question.options.some(option => option.id === message.cellId)) return;

    activeQuestions.delete(player.id);
    const correct = message.cellId === question.answerId;
    if (correct) player.score += 50;
    else {
      player.score -= 20;
      player.mass = Math.max(0.5, player.mass * 0.88);
    }
    updateDifferentiationStatus(player);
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
        activeQuestions.delete(id);
        broadcastSnapshots();
        break;
      }
    }
  });
});

function updateWorld(now) {
  if (roundEndsAt && !roundEnded && now >= roundEndsAt) {
    roundEnded = true;
    activeQuestions.clear();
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

    const ability = CELL_ABILITIES[player.currentCellId];
    let speed = 208 / Math.pow(player.mass, 0.12);
    if (ability?.speedMultiplier) speed *= ability.speedMultiplier;
    if (player.currentCellId === "nerve" && player.abilityActiveUntil > now) {
      speed *= ability.dashSpeedMultiplier;
    }
    if (ability?.scoreIntervalMs && now >= player.nextPassiveAbilityAt) {
      player.score += ability.scorePerInterval;
      updateDifferentiationStatus(player);
      player.nextPassiveAbilityAt = now + ability.scoreIntervalMs;
    }
    const radius = radiusFor(player.mass);
    const map = MAPS[player.mapId];
    const nextX = clamp(player.x + player.input.x * speed * delta, radius, map.width - radius);
    const nextY = clamp(player.y + player.input.y * speed * delta, radius, map.height - radius);
    if (!collidesWithMap(player.mapId, nextX, nextY, radius)) {
      player.x = nextX;
      player.y = nextY;
    } else {
      if (!collidesWithMap(player.mapId, nextX, player.y, radius)) player.x = nextX;
      if (!collidesWithMap(player.mapId, player.x, nextY, radius)) player.y = nextY;
    }

    for (let i = foods.length - 1; i >= 0; i--) {
      const food = foods[i];
      if (food.mapId !== player.mapId) continue;
      let pickupRadius = radius;
      if (player.currentCellId === "root-hair") pickupRadius *= CELL_ABILITIES["root-hair"].pickupRadiusMultiplier;
      if (player.currentCellId === "ciliated" && Math.hypot(player.input.x, player.input.y) > 0.1) {
        pickupRadius *= CELL_ABILITIES.ciliated.movingPickupRadiusMultiplier;
      }
      if (Math.hypot(player.x - food.x, player.y - food.y) < pickupRadius + food.r) {
        player.mass += 0.19;
        player.score += 10 + (player.currentCellId === "red-blood" && player.abilityActiveUntil > now
          ? CELL_ABILITIES["red-blood"].foodPointBonus
          : 0);
        updateDifferentiationStatus(player);
        foods[i] = makeFood(player.mapId);
      }
    }

    if (player.mapId === "animal" && player.currentCellId === "red-blood") {
      if (!player.carriedOxygen) {
        for (const bubble of oxygenBubbles) {
          if (bubble.active && Math.hypot(player.x - bubble.x, player.y - bubble.y) < radius + 12) {
            bubble.active = false;
            bubble.respawnAt = now + OXYGEN_RESPAWN_DELAY;
            player.carriedOxygen = true;
            break;
          }
        }
      } else {
        for (const zone of OXYGEN_ZONES) {
          if (Math.hypot(player.x - zone.x, player.y - zone.y) < radius + zone.radius) {
            player.carriedOxygen = false;
            player.score += OXYGEN_SCORE;
            updateDifferentiationStatus(player);
            break;
          }
        }
      }
    }

    if (!activeQuestions.has(player.id)) {
      for (const orb of specialOrbs) {
        if (!orb.active || orb.mapId !== player.mapId || Math.hypot(player.x - orb.x, player.y - orb.y) >= radius + 10) continue;
        orb.active = false;
        orb.respawnAt = now + SPECIAL_ORB_RESPAWN_DELAY;
        beginQuestion(player, now);
        break;
      }
    }

    if (player.mapId === "plant") {
      for (const orb of plantOrbs) {
        if (!orb.active || Math.hypot(player.x - orb.x, player.y - orb.y) >= radius + 10) continue;
        if (orb.kind === "light" && player.currentCellId === "palisade") {
          player.lightOrbs = Math.min(99, player.lightOrbs + 1);
          orb.active = false;
          orb.respawnAt = now + PLANT_ORB_RESPAWN_DELAY;
        } else if (orb.kind === "water" && player.currentCellId === "root-hair") {
          player.score += 10;
          player.mass += 0.19;
          updateDifferentiationStatus(player);
          orb.active = false;
          orb.respawnAt = now + PLANT_ORB_RESPAWN_DELAY;
        }
      }
    }
  }

  for (const bubble of oxygenBubbles) {
    if (!bubble.active && now >= bubble.respawnAt) {
      Object.assign(bubble, randomPosition("animal", 12), { active: true, respawnAt: 0 });
    }
  }
  for (const orb of plantOrbs) {
    if (!orb.active && now >= orb.respawnAt) {
      Object.assign(orb, randomPosition("plant", 8), { active: true, respawnAt: 0 });
    }
  }
  for (const orb of specialOrbs) {
    if (!orb.active && now >= orb.respawnAt) {
      Object.assign(orb, randomPosition(orb.mapId, 10), { active: true, respawnAt: 0 });
    }
  }

  for (const bot of bots) {
    if (!bot.active) continue;
    const targets = Array.from(players.values()).filter(player => player.alive && player.mapId === "animal");
    if (targets.length === 0) continue;
    targets.sort((first, second) => Math.hypot(bot.x - first.x, bot.y - first.y) - Math.hypot(bot.x - second.x, bot.y - second.y));
    const target = targets[0];
    const dx = target.x - bot.x;
    const dy = target.y - bot.y;
    const distance = Math.hypot(dx, dy);
    if (distance > 0) {
      const move = 82 * delta;
      const nextX = clamp(bot.x + dx / distance * move, bot.radius, MAPS.animal.width - bot.radius);
      const nextY = clamp(bot.y + dy / distance * move, bot.radius, MAPS.animal.height - bot.radius);
      if (!collidesWithMap("animal", nextX, nextY, bot.radius)) {
        bot.x = nextX;
        bot.y = nextY;
      }
    }
    const newDistance = Math.hypot(target.x - bot.x, target.y - bot.y);
    if (target.currentCellId === "white-blood" && newDistance < bot.radius + radiusFor(target.mass)) {
      startBotEncounter(target, bot, now);
    } else if (newDistance < bot.radius + radiusFor(target.mass) && now >= bot.nextAttackAt) {
      target.score = Math.max(0, target.score - 10);
      updateDifferentiationStatus(target);
      bot.nextAttackAt = now + BOT_ATTACK_INTERVAL;
    }
  }

  for (const [playerId, encounter] of botEncounters) {
    if (now < encounter.question.expiresAt) continue;
    botEncounters.delete(playerId);
    const player = players.get(playerId);
    if (player) {
      const bot = bots.find(candidate => candidate.id === encounter.botId);
      if (bot) bot.encounterCooldownUntil = now + 5000;
      send(player.socket, { type: "bot-quiz-ended", success: false });
    }
  }

  const activePlayers = Array.from(players.values()).filter(player => player.alive);
  for (let i = 0; i < activePlayers.length; i++) {
    const first = activePlayers[i];
    if (!first.alive) continue;
    for (let j = i + 1; j < activePlayers.length; j++) {
      const second = activePlayers[j];
      if (first.mapId !== second.mapId || !second.alive ||
          Math.hypot(first.x - second.x, first.y - second.y) >= radiusFor(first.mass) + radiusFor(second.mass)) continue;

      const spermEggPair = (first.currentCellId === "sperm" && second.currentCellId === "egg") ||
        (second.currentCellId === "sperm" && first.currentCellId === "egg");
      if (spermEggPair && now >= first.spermEggCooldownUntil && now >= second.spermEggCooldownUntil) {
        first.score += SPERM_EGG_SCORE;
        second.score += SPERM_EGG_SCORE;
        first.spermEggCooldownUntil = now + 2000;
        second.spermEggCooldownUntil = now + 2000;
        updateDifferentiationStatus(first);
        updateDifferentiationStatus(second);
        const firstPosition = randomPosition(first.mapId, radiusFor(first.mass));
        const secondPosition = randomPosition(second.mapId, radiusFor(second.mass));
        Object.assign(first, firstPosition);
        Object.assign(second, secondPosition);
        continue;
      }

      let eater;
      let eaten;
      if (first.mass > second.mass * 1.2) [eater, eaten] = [first, second];
      else if (second.mass > first.mass * 1.2) [eater, eaten] = [second, first];
      else continue;

      if (eaten.currentCellId === "white-blood" && eaten.abilityActiveUntil > now) continue;

      const massGain = Math.max(1, eaten.mass * 0.65);
      eater.mass += massGain * (eater.currentCellId === "muscle" ? CELL_ABILITIES.muscle.massGainMultiplier : 1);
      eaten.alive = false;
      eaten.input = { x: 0, y: 0 };
      eaten.respawnAt = now + 2500;
      send(eaten.socket, { type: "eaten", by: eater.name });
    }
  }

  for (const [playerId, question] of activeQuestions) {
    if (now < question.expiresAt) continue;
    activeQuestions.delete(playerId);
    const player = players.get(playerId);
    if (player) send(player.socket, { type: "quiz-ended" });
  }
  if (now >= nextBroadcastAt) {
    broadcastSnapshots();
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
