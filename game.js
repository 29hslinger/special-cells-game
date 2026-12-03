(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const welcome = document.getElementById("welcome-screen");
  const learnScreen = document.getElementById("learn-screen");
  const quizScreen = document.getElementById("quiz-screen");
  const hud = document.getElementById("hud");
  const worldLabel = document.getElementById("world-label");
  const growthValue = document.getElementById("growth-value");
  const growthProgress = document.getElementById("growth-progress");
  const growthCaption = document.getElementById("growth-caption");
  const timer = document.getElementById("timer");
  const nearbyList = document.getElementById("nearby-list");
  const connectionStatus = document.getElementById("connection-status");
  const leaveButton = document.getElementById("leave-game");
  const timedQuiz = document.getElementById("timed-quiz");
  const timedQuizTitle = document.getElementById("timed-quiz-title");
  const timedQuizKicker = document.getElementById("timed-quiz-kicker");
  const quizCountdown = document.getElementById("quiz-countdown");
  const botQuestionCount = document.getElementById("bot-question-count");
  const timedQuizDescription = document.getElementById("timed-quiz-description");
  const questionImage = document.getElementById("question-image");
  const typedAnswerForm = document.getElementById("typed-answer-form");
  const typedAnswerInput = document.getElementById("typed-answer");
  const timedQuizOptions = document.getElementById("timed-quiz-options");
  const timedQuizFeedback = document.getElementById("timed-quiz-feedback");
  const quizDescription = document.getElementById("quiz-description");
  const quizCounter = document.getElementById("quiz-counter");
  const quizScoreLabel = document.getElementById("quiz-score");
  const quizOptions = document.getElementById("match-options");
  const quizFeedback = document.getElementById("quiz-feedback");
  const quizNext = document.getElementById("quiz-next");
  const playerNameInput = document.getElementById("player-name");
  const roundEnd = document.getElementById("round-end");
  const roundEndSummary = document.getElementById("round-end-summary");
  const finalLeaderboardList = document.getElementById("final-leaderboard-list");

  const CELL_FACTS = window.CELL_FACTS;
  const WORLD = { width: 2800, height: 1900 };
  const TAU = Math.PI * 2;
  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let socket = null;
  let myId = null;
  let players = new Map();
  let foods = [];
  let bots = [];
  let pointer = { x: 0, y: 0, active: false };
  let keys = new Set();
  let gameActive = false;
  let intentionalDisconnect = false;
  let roundEndsAt = 0;
  let currentQuestionId = null;
  let currentQuestionScope = "round";
  let currentEncounterId = null;
  let questionCountdownTimer = 0;
  let quizQuestions = [];
  let quizIndex = 0;
  let quizScore = 0;
  let quizAnswered = false;
  let frameId = 0;
  let lastHudUpdate = 0;

  function resize() {
    const bounds = canvas.getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    if (!pointer.active) pointer = { x: width / 2, y: height / 2, active: false };
  }

  function random(min, max) { return min + Math.random() * (max - min); }
  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
  function radiusFor(mass) { return 13 + Math.sqrt(mass) * 4.2; }
  function distance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  function showHome() {
    welcome.hidden = false;
    learnScreen.hidden = true;
    quizScreen.hidden = true;
  }

  function renderCellGuide() {
    const library = document.getElementById("cell-library");
    for (const cell of CELL_FACTS) {
      const card = document.createElement("article");
      const title = document.createElement("h3");
      const description = document.createElement("p");
      const feature = document.createElement("p");
      card.className = "cell-card";
      title.textContent = cell.name;
      description.textContent = cell.description;
      feature.textContent = cell.feature;
      feature.className = "cell-feature";
      card.append(title, description, feature);
      library.append(card);
    }
  }

  function shuffled(items) {
    const result = items.slice();
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  function startPracticeQuiz() {
    quizQuestions = shuffled(CELL_FACTS);
    quizIndex = 0;
    quizScore = 0;
    renderPracticeQuestion();
  }

  function renderPracticeQuestion() {
    quizAnswered = false;
    quizFeedback.textContent = "";
    quizFeedback.className = "quiz-feedback";
    quizNext.hidden = true;
    quizOptions.replaceChildren();
    quizOptions.hidden = false;

    if (quizIndex >= quizQuestions.length) {
      quizCounter.textContent = "CHALLENGE COMPLETE";
      quizScoreLabel.textContent = `SCORE ${quizScore} / ${quizQuestions.length}`;
      quizDescription.textContent = `You matched ${quizScore} out of ${quizQuestions.length} cells.`;
      quizFeedback.textContent = quizScore === quizQuestions.length
        ? "Perfect score! You know your specialised cells."
        : "Great exploring! Read the field guide and try again.";
      quizNext.textContent = "PLAY AGAIN";
      quizNext.hidden = false;
      quizOptions.hidden = true;
      return;
    }

    const answer = quizQuestions[quizIndex];
    quizCounter.textContent = `QUESTION ${quizIndex + 1} OF ${quizQuestions.length}`;
    quizScoreLabel.textContent = `SCORE ${quizScore}`;
    quizDescription.textContent = answer.description;
    quizNext.textContent = quizIndex === quizQuestions.length - 1 ? "SEE RESULTS" : "NEXT QUESTION";

    const distractors = shuffled(CELL_FACTS.filter(cell => cell !== answer)).slice(0, 3);
    for (const cell of shuffled([answer, ...distractors])) {
      const option = document.createElement("button");
      option.className = "quiz-option";
      option.type = "button";
      option.textContent = cell.name;
      option.addEventListener("click", () => selectPracticeAnswer(option, cell, answer));
      quizOptions.append(option);
    }
  }

  function selectPracticeAnswer(selectedButton, selectedCell, answer) {
    if (quizAnswered) return;
    quizAnswered = true;
    const correct = selectedCell === answer;
    if (correct) quizScore++;
    for (const option of quizOptions.querySelectorAll(".quiz-option")) {
      option.disabled = true;
      if (option.textContent === answer.name) option.classList.add("correct");
    }
    if (!correct) selectedButton.classList.add("incorrect");
    quizScoreLabel.textContent = `SCORE ${quizScore}`;
    quizFeedback.textContent = correct ? "Correct! Nice cell-ebration." : `Not quite — that was the ${answer.name.toLowerCase()}.`;
    quizFeedback.classList.add(correct ? "correct" : "incorrect");
    quizNext.hidden = false;
  }

  function connectToGame() {
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;
    const playerName = playerNameInput.value.trim();
    if (!playerName) {
      playerNameInput.setCustomValidity("Enter a name for your cell.");
      playerNameInput.reportValidity();
      return;
    }
    playerNameInput.setCustomValidity("");
    if (!window.location.host) {
      connectionStatus.textContent = "START THE GAME SERVER TO PLAY";
      return;
    }

    intentionalDisconnect = false;
    connectionStatus.textContent = "CONNECTING...";
    const connection = new WebSocket(`${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}`);
    socket = connection;

    connection.addEventListener("open", () => {
      connectionStatus.textContent = "JOINING MULTIPLAYER...";
      connection.send(JSON.stringify({ type: "join", name: playerName }));
    });
    connection.addEventListener("message", event => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch (error) {
        console.error("Could not read the multiplayer update:", error);
        return;
      }
      handleServerMessage(message);
    });
    connection.addEventListener("close", () => {
      if (socket !== connection) return;
      gameActive = false;
      timedQuiz.hidden = true;
      hud.hidden = true;
      worldLabel.hidden = true;
      leaveButton.hidden = true;
      roundEnd.hidden = true;
      showHome();
      if (!intentionalDisconnect) connectionStatus.textContent = "CONNECTION LOST — CLICK TO RETRY";
      socket = null;
    });
    connection.addEventListener("error", () => {
      if (socket !== connection) return;
      connectionStatus.textContent = "COULD NOT CONNECT — IS THE SERVER RUNNING?";
    });
  }

  function handleServerMessage(message) {
    if (message.type === "welcome") {
      myId = message.id;
      WORLD.width = message.world.width;
      WORLD.height = message.world.height;
      roundEndsAt = message.roundEndsAt;
      gameActive = true;
      roundEnd.hidden = true;
      welcome.hidden = true;
      learnScreen.hidden = true;
      quizScreen.hidden = true;
      hud.hidden = false;
      worldLabel.hidden = false;
      leaveButton.hidden = false;
      connectionStatus.textContent = "MULTIPLAYER LIVE";
      return;
    }
    if (message.type === "state") {
      players = new Map(message.players.map(player => [player.id, player]));
      foods = message.foods;
      bots = message.bots || [];
      return;
    }
    if (message.type === "question") {
      if (message.scope !== "bot" && currentQuestionScope === "bot") return;
      showTimedQuestion(message);
      return;
    }
    if (message.type === "quiz-result") {
      window.clearInterval(questionCountdownTimer);
      questionCountdownTimer = 0;
      const me = players.get(myId);
      if (me) {
        me.mass = message.mass;
        me.score = message.score;
      }
      timedQuizFeedback.textContent = message.correct
        ? `Correct! ${message.answerName}. No size penalty.`
        : `Not quite — ${message.answerName}. Your cell shrank a little.`;
      timedQuizFeedback.className = `quiz-feedback ${message.correct ? "correct" : "incorrect"}`;
      for (const option of timedQuizOptions.querySelectorAll(".quiz-option")) option.disabled = true;
      window.setTimeout(() => {
        if (currentQuestionId === null) timedQuiz.hidden = true;
      }, 2400);
      return;
    }
    if (message.type === "bot-result") {
      window.clearInterval(questionCountdownTimer);
      questionCountdownTimer = 0;
      currentQuestionId = null;
      currentEncounterId = null;
      currentQuestionScope = "round";
      const me = players.get(myId);
      if (me) {
        me.mass = message.mass;
        me.score = message.score;
      }
      timedQuizFeedback.textContent = message.correct
        ? "Both answers correct! You ate the bot and earned 40 points."
        : `Bot challenge over — your cell shrank and you lost ${message.penalty} points.`;
      timedQuizFeedback.className = `quiz-feedback ${message.correct ? "correct" : "incorrect"}`;
      for (const option of timedQuizOptions.querySelectorAll(".quiz-option")) option.disabled = true;
      typedAnswerInput.disabled = true;
      typedAnswerForm.querySelector("button").disabled = true;
      window.setTimeout(() => {
        if (currentQuestionId === null) timedQuiz.hidden = true;
      }, 2800);
      return;
    }
    if (message.type === "bot-cancelled") {
      window.clearInterval(questionCountdownTimer);
      questionCountdownTimer = 0;
      currentQuestionId = null;
      currentEncounterId = null;
      currentQuestionScope = "round";
      timedQuiz.hidden = true;
      return;
    }
    if (message.type === "quiz-ended") {
      if (currentQuestionScope === "bot") return;
      window.clearInterval(questionCountdownTimer);
      questionCountdownTimer = 0;
      currentQuestionId = null;
      timedQuiz.hidden = true;
      return;
    }
    if (message.type === "round-ended") {
      gameActive = false;
      roundEnd.hidden = false;
      timedQuiz.hidden = true;
      window.clearInterval(questionCountdownTimer);
      questionCountdownTimer = 0;
      renderLeaderboard(message.leaderboard, finalLeaderboardList);
      const me = message.leaderboard.find(player => player.id === myId);
      roundEndSummary.textContent = me
        ? `You finished with ${me.score} points and ${Math.floor(me.mass)} mass.`
        : "See how the players ranked this round.";
      return;
    }
    if (message.type === "eaten") {
      connectionStatus.textContent = `EATEN BY ${message.by.toUpperCase()} — REGROWING`;
      return;
    }
    if (message.type === "respawn") {
      connectionStatus.textContent = "BACK IN THE ARENA";
      window.setTimeout(() => {
        if (gameActive) connectionStatus.textContent = "MULTIPLAYER LIVE";
      }, 1800);
    }
  }

  function showTimedQuestion(question) {
    window.clearInterval(questionCountdownTimer);
    currentQuestionId = question.id;
    currentQuestionScope = question.scope || "round";
    currentEncounterId = question.encounterId || null;
    const hasDeadline = Number.isFinite(question.expiresAt);
    if (hasDeadline) {
      const updateCountdown = () => {
        const secondsLeft = Math.max(0, Math.ceil((question.expiresAt - Date.now()) / 1000));
        quizCountdown.textContent = `TIME LEFT: ${secondsLeft}s`;
        if (secondsLeft === 0) {
          window.clearInterval(questionCountdownTimer);
          questionCountdownTimer = 0;
        }
      };
      updateCountdown();
      questionCountdownTimer = window.setInterval(updateCountdown, 250);
    } else {
      quizCountdown.textContent = "";
    }
    timedQuizKicker.textContent = currentQuestionScope === "bot"
      ? "BOT CHALLENGE — ANSWER BOTH QUESTIONS"
      : "CELL CHECK — ANSWER BEFORE TIME RUNS OUT";
    timedQuizTitle.textContent = question.mode === "image" ? "Name that cell" : "Which cell is it?";
    botQuestionCount.hidden = currentQuestionScope !== "bot";
    if (currentQuestionScope === "bot") {
      botQuestionCount.textContent = `QUESTION ${question.step} OF ${question.total}`;
    }
    quizCountdown.hidden = !hasDeadline;
    timedQuizDescription.textContent = question.description;
    timedQuizDescription.hidden = question.mode === "image";
    questionImage.hidden = question.mode !== "image";
    if (question.mode === "image") {
      questionImage.src = question.image;
      questionImage.alt = "Cell illustration to identify";
    } else {
      questionImage.removeAttribute("src");
    }
    timedQuizFeedback.textContent = question.feedback || "";
    timedQuizFeedback.className = `quiz-feedback${question.feedback ? (question.feedbackCorrect ? " correct" : " incorrect") : ""}`;
    typedAnswerForm.hidden = question.mode !== "image";
    typedAnswerInput.value = "";
    typedAnswerInput.disabled = false;
    typedAnswerForm.querySelector("button").disabled = false;
    timedQuizOptions.replaceChildren();
    timedQuizOptions.hidden = question.mode !== "choice";
    timedQuiz.hidden = false;
    if (question.mode === "image") {
      typedAnswerInput.focus();
    }
    for (const cell of question.options || []) {
      const option = document.createElement("button");
      option.className = "quiz-option";
      option.type = "button";
      option.textContent = cell.name;
      option.addEventListener("click", () => submitQuizAnswer({ cellId: cell.id }));
      timedQuizOptions.append(option);
    }
  }

  function submitQuizAnswer(answer) {
    if (!socket || socket.readyState !== WebSocket.OPEN || currentQuestionId === null) return;
    const type = currentQuestionScope === "bot" ? "bot-answer" : "quiz-answer";
    socket.send(JSON.stringify({
      type,
      questionId: currentQuestionId,
      ...(currentEncounterId ? { encounterId: currentEncounterId } : {}),
      ...answer
    }));
    currentQuestionId = null;
    for (const button of timedQuizOptions.querySelectorAll(".quiz-option")) button.disabled = true;
    typedAnswerInput.disabled = true;
    typedAnswerForm.querySelector("button").disabled = true;
    timedQuizFeedback.textContent = "Answer submitted...";
    timedQuizFeedback.className = "quiz-feedback";
  }

  typedAnswerForm.addEventListener("submit", event => {
    event.preventDefault();
    const answer = typedAnswerInput.value.trim();
    if (answer) submitQuizAnswer({ answer });
  });

  function leaveGame() {
    window.clearInterval(questionCountdownTimer);
    questionCountdownTimer = 0;
    intentionalDisconnect = true;
    gameActive = false;
    currentQuestionId = null;
    timedQuiz.hidden = true;
    hud.hidden = true;
    worldLabel.hidden = true;
    leaveButton.hidden = true;
    roundEnd.hidden = true;
    if (socket) socket.close();
    showHome();
    connectionStatus.textContent = "CELL EXPLORER";
  }

  function getMovementInput() {
    let x = 0;
    let y = 0;
    if (keys.has("a") || keys.has("arrowleft")) x -= 1;
    if (keys.has("d") || keys.has("arrowright")) x += 1;
    if (keys.has("w") || keys.has("arrowup")) y -= 1;
    if (keys.has("s") || keys.has("arrowdown")) y += 1;

    if (!x && !y && pointer.active) {
      x = pointer.x - width / 2;
      y = pointer.y - height / 2;
      if (Math.hypot(x, y) < 12) return { x: 0, y: 0 };
    }

    const magnitude = Math.hypot(x, y);
    if (magnitude > 1) {
      x /= magnitude;
      y /= magnitude;
    }
    return { x, y };
  }

  function sendMovement() {
    if (!gameActive || !socket || socket.readyState !== WebSocket.OPEN) return;
    const input = getMovementInput();
    socket.send(JSON.stringify({ type: "input", x: input.x, y: input.y }));
  }

  function lighten(hex, amount = 32) {
    const number = parseInt(hex.slice(1), 16);
    const r = Math.min(255, ((number >> 16) & 255) + amount);
    const g = Math.min(255, ((number >> 8) & 255) + amount);
    const b = Math.min(255, (number & 255) + amount);
    return `rgb(${r}, ${g}, ${b})`;
  }

  function drawCell(cell, x, y, radius, isSelf = false) {
    const bob = Math.sin(Date.now() / 430 + x * 0.01) * radius * 0.025;
    const centerY = y + bob;
    const color = cell.color || "#efa982";
    const edge = lighten(color, -24);
    const nucleus = "#76577b";
    const gradient = ctx.createRadialGradient(
      x - radius * 0.38, centerY - radius * 0.42, radius * 0.08,
      x, centerY, radius * 1.15
    );
    gradient.addColorStop(0, lighten(color, 65));
    gradient.addColorStop(0.7, color);
    gradient.addColorStop(1, edge);

    ctx.save();
    ctx.shadowColor = `${color}66`;
    ctx.shadowBlur = isSelf ? 24 : 10;
    ctx.beginPath();
    ctx.arc(x, centerY, radius, 0, TAU);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = isSelf ? 2 : 1.3;
    ctx.strokeStyle = "#fff4d888";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + radius * 0.08, centerY, radius * 0.32, 0, TAU);
    ctx.fillStyle = nucleus;
    ctx.fill();

    const eyeY = centerY - radius * 0.15;
    ctx.fillStyle = "#283b3c";
    ctx.beginPath();
    ctx.arc(x - radius * 0.42, eyeY, Math.max(1.4, radius * 0.055), 0, TAU);
    ctx.arc(x - radius * 0.16, eyeY - radius * 0.025, Math.max(1.4, radius * 0.055), 0, TAU);
    ctx.fill();

    if (radius > 16 || isSelf) {
      ctx.font = `${isSelf ? "600" : "500"} ${clamp(radius * 0.35, 10, 14)}px "DM Sans", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#071d23c9";
      ctx.strokeText(cell.name, x, centerY + radius + 7);
      ctx.fillStyle = "#eff8e9";
      ctx.fillText(cell.name, x, centerY + radius + 7);
    }
    ctx.restore();
  }

  function drawBackground(cameraX, cameraY) {
    ctx.fillStyle = "#09262d";
    ctx.fillRect(0, 0, width, height);
    const glow = ctx.createRadialGradient(width * 0.48, height * 0.48, 80, width * 0.5, height * 0.5, Math.max(width, height) * 0.75);
    glow.addColorStop(0, "#18403b");
    glow.addColorStop(0.7, "#103239");
    glow.addColorStop(1, "#0a242d");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    const gridSize = 100;
    const startX = -((cameraX - width / 2) % gridSize);
    const startY = -((cameraY - height / 2) % gridSize);
    ctx.beginPath();
    for (let x = startX; x < width; x += gridSize) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
    }
    for (let y = startY; y < height; y += gridSize) {
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
    }
    ctx.strokeStyle = "#d5f6d508";
    ctx.lineWidth = 1;
    ctx.stroke();

    for (let i = 0; i < 30; i++) {
      const x = ((i * 197 + 41) % WORLD.width) - cameraX + width / 2;
      const y = ((i * 311 + 88) % WORLD.height) - cameraY + height / 2;
      ctx.beginPath();
      ctx.arc(x, y, 1 + (i % 3), 0, TAU);
      ctx.fillStyle = "#d5f6d523";
      ctx.fill();
    }
  }

  function drawWorld() {
    const me = players.get(myId);
    const cameraX = me ? me.x : WORLD.width / 2;
    const cameraY = me ? me.y : WORLD.height / 2;
    drawBackground(cameraX, cameraY);
    if (!gameActive) return;

    const left = cameraX - width / 2 - 60;
    const right = cameraX + width / 2 + 60;
    const top = cameraY - height / 2 - 60;
    const bottom = cameraY + height / 2 + 60;

    ctx.save();
    ctx.strokeStyle = "#f3d9a540";
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 12]);
    ctx.strokeRect(-cameraX + width / 2, -cameraY + height / 2, WORLD.width, WORLD.height);
    ctx.setLineDash([]);

    for (const food of foods) {
      if (food.x < left || food.x > right || food.y < top || food.y > bottom) continue;
      const x = food.x - cameraX + width / 2;
      const y = food.y - cameraY + height / 2;
      const pulse = 1 + Math.sin(Date.now() / 500 + food.x) * 0.1;
      ctx.beginPath();
      ctx.arc(x, y, food.r * pulse, 0, TAU);
      ctx.fillStyle = food.color;
      ctx.shadowColor = food.color;
      ctx.shadowBlur = 9;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    const visiblePlayers = Array.from(players.values())
      .filter(player => player.alive && player.x > left && player.x < right && player.y > top && player.y < bottom)
      .map(player => ({
        player,
        x: player.x - cameraX + width / 2,
        y: player.y - cameraY + height / 2,
        radius: radiusFor(player.mass)
      }))
      .sort((a, b) => a.radius - b.radius);
    for (const bot of bots) {
      if (!bot.active || bot.x < left || bot.x > right || bot.y < top || bot.y > bottom) continue;
      drawCell(bot, bot.x - cameraX + width / 2, bot.y - cameraY + height / 2, bot.radius);
    }
    for (const entry of visiblePlayers) drawCell(entry.player, entry.x, entry.y, entry.radius, entry.player.id === myId);
    ctx.restore();
  }

  function updateHud() {
    const me = players.get(myId);
    if (!me) return;
    growthValue.textContent = String(Math.floor(me.mass));
    growthProgress.style.width = `${(me.mass % 20) / 20 * 100}%`;
    growthCaption.textContent = `${me.score} CELL QUIZ POINT${me.score === 1 ? "" : "S"}`;
    const secondsLeft = Math.max(0, Math.ceil((roundEndsAt - Date.now()) / 1000));
    timer.textContent = `${String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:${String(secondsLeft % 60).padStart(2, "0")}`;

    const leaders = Array.from(players.values())
      .sort((a, b) => b.score - a.score || b.mass - a.mass)
      .slice(0, 10);
    renderLeaderboard(leaders, nearbyList);
  }

  function renderLeaderboard(leaders, list) {
    list.replaceChildren();
    for (const leader of leaders) {
      const item = document.createElement("li");
      const name = document.createElement("span");
      const stats = document.createElement("span");
      name.textContent = leader.name;
      stats.textContent = `${leader.score} pt · ${Math.floor(leader.mass)} mass`;
      item.append(name, stats);
      list.append(item);
    }
  }

  function playAgain() {
    if (socket) {
      socket.close();
      socket = null;
    }
    myId = null;
    players = new Map();
    roundEnd.hidden = true;
    connectToGame();
  }

  function frame(now) {
    drawWorld();
    if (now - lastHudUpdate > 250) {
      updateHud();
      lastHudUpdate = now;
    }
    frameId = requestAnimationFrame(frame);
  }

  document.getElementById("multiplayer-mode").addEventListener("click", connectToGame);
  document.querySelectorAll("[data-home]").forEach(button => button.addEventListener("click", showHome));
  quizNext.addEventListener("click", () => {
    if (quizIndex >= quizQuestions.length) {
      startPracticeQuiz();
      return;
    }
    quizIndex++;
    renderPracticeQuestion();
  });
  leaveButton.addEventListener("click", leaveGame);
  document.getElementById("play-again").addEventListener("click", playAgain);
  playerNameInput.addEventListener("input", () => playerNameInput.setCustomValidity(""));
  window.addEventListener("resize", resize);
  window.addEventListener("keydown", event => {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
    keys.add(key);
  });
  window.addEventListener("keyup", event => keys.delete(event.key.toLowerCase()));
  window.addEventListener("blur", () => {
    keys.clear();
    pointer.active = false;
  });
  canvas.addEventListener("pointermove", event => {
    const bounds = canvas.getBoundingClientRect();
    pointer = { x: event.clientX - bounds.left, y: event.clientY - bounds.top, active: true };
  });
  canvas.addEventListener("pointerdown", event => {
    if (event.pointerType === "touch") {
      const bounds = canvas.getBoundingClientRect();
      pointer = { x: event.clientX - bounds.left, y: event.clientY - bounds.top, active: true };
    }
  });
  canvas.addEventListener("pointerleave", event => {
    if (event.pointerType !== "touch") pointer.active = false;
  });

  renderCellGuide();
  resize();
  frameId = requestAnimationFrame(frame);
  const movementTimer = window.setInterval(sendMovement, 50);
  window.addEventListener("beforeunload", () => {
    window.clearInterval(movementTimer);
    cancelAnimationFrame(frameId);
    if (socket) socket.close();
  });
})();
