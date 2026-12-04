(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const welcome = document.getElementById("welcome-screen");
  const starterCellInputs = document.querySelectorAll('input[name="starter-cell"]');
  const learnScreen = document.getElementById("learn-screen");
  const quizScreen = document.getElementById("quiz-screen");
  const differentiationScreen = document.getElementById("differentiation-screen");
  const differentiationIntro = document.getElementById("differentiation-intro");
  const differentiationOptions = document.getElementById("differentiation-options");
  const hud = document.getElementById("hud");
  const worldLabel = document.getElementById("world-label");
  const worldLabelText = document.getElementById("world-label-text");
  const growthValue = document.getElementById("growth-value");
  const growthProgress = document.getElementById("growth-progress");
  const growthCaption = document.getElementById("growth-caption");
  const currentCellLabel = document.getElementById("current-cell");
  const abilityButton = document.getElementById("ability-button");
  const abilityButtonLabel = document.getElementById("ability-button-label");
  const abilityStatus = document.getElementById("ability-status");
  const abilityDescription = document.getElementById("ability-description");
  const timer = document.getElementById("timer");
  const nearbyList = document.getElementById("nearby-list");
  const connectionStatus = document.getElementById("connection-status");
  const leaveButton = document.getElementById("leave-game");
  const timedQuiz = document.getElementById("timed-quiz");
  const timedQuizTitle = document.getElementById("timed-quiz-title");
  const timedQuizKicker = document.getElementById("timed-quiz-kicker");
  const quizCountdown = document.getElementById("quiz-countdown");
  const timedQuizDescription = document.getElementById("timed-quiz-description");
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
  const CELL_LINEAGES = window.CELL_LINEAGES;
  const CELL_ABILITIES = window.CELL_ABILITIES;
  const WORLD = { width: 2800, height: 1900 };
  const DEFAULT_THEME = {
    base: "#09262d",
    center: "#18403b",
    middle: "#103239",
    edge: "#0a242d",
    grid: "#d5f6d508",
    detail: "#d5f6d523",
    boundary: "#f3d9a540"
  };
  const TAU = Math.PI * 2;
  const DIFFERENTIATION_THRESHOLD = 100;
  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let socket = null;
  let myId = null;
  let players = new Map();
  let foods = [];
  let bots = [];
  let oxygenBubbles = [];
  let oxygenZones = [];
  let plantOrbs = [];
  let specialOrbs = [];
  let currentMap = null;
  let pointer = { x: 0, y: 0, active: false };
  let keys = new Set();
  let gameActive = false;
  let intentionalDisconnect = false;
  let roundEndsAt = 0;
  let currentQuestionId = null;
  let currentBotQuestionId = null;
  let botQuestionCountdownTimer = 0;
  let questionCountdownTimer = 0;
  let quizQuestions = [];
  let quizIndex = 0;
  let quizScore = 0;
  let quizAnswered = false;
  let frameId = 0;
  let lastHudUpdate = 0;
  let differentiationRenderedFor = null;
  let differentiationSubmitted = false;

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
    const starterCell = document.querySelector('input[name="starter-cell"]:checked');
    if (!starterCell) {
      starterCellInputs[0].reportValidity();
      connectionStatus.textContent = "CHOOSE A STARTER CELL FIRST";
      return;
    }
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
      connection.send(JSON.stringify({ type: "join", name: playerName, starterCellId: starterCell.value }));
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
      differentiationScreen.hidden = true;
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
      differentiationRenderedFor = null;
      differentiationSubmitted = false;
      differentiationOptions.replaceChildren();
      WORLD.width = message.world.width;
      WORLD.height = message.world.height;
      currentMap = message.map;
      worldLabelText.textContent = currentMap.name.toUpperCase();
      roundEndsAt = message.roundEndsAt;
      gameActive = true;
      roundEnd.hidden = true;
      differentiationScreen.hidden = true;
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
      foods = message.foods || [];
      bots = message.bots || [];
      oxygenBubbles = message.oxygenBubbles || [];
      oxygenZones = message.oxygenZones || [];
      plantOrbs = message.plantOrbs || [];
      specialOrbs = message.specialOrbs || [];
      maybeShowDifferentiation();
      return;
    }
    if (message.type === "question") {
      showTimedQuestion(message);
      return;
    }
    if (message.type === "quiz-result") {
      window.clearInterval(questionCountdownTimer);
      questionCountdownTimer = 0;
      currentQuestionId = null;
      timedQuiz.hidden = true;
      const me = players.get(myId);
      if (me) {
        me.mass = message.mass;
        me.score = message.score;
      }
      maybeShowDifferentiation();
      return;
    }
    if (message.type === "bot-question") {
      showBotQuestion(message);
      return;
    }
    if (message.type === "bot-quiz-ended") {
      window.clearInterval(botQuestionCountdownTimer);
      botQuestionCountdownTimer = 0;
      currentBotQuestionId = null;
      timedQuiz.hidden = true;
      connectionStatus.textContent = message.success ? "BOT REMOVED — WHITE BLOOD CELL VICTORY" : "BOT ENCOUNTER ENDED";
      return;
    }
    if (message.type === "ability-result") {
      abilityStatus.textContent = message.accepted ? `${message.name.toUpperCase()} ACTIVE` : message.reason.toUpperCase();
      return;
    }
    if (message.type === "quiz-ended") {
      window.clearInterval(questionCountdownTimer);
      questionCountdownTimer = 0;
      currentQuestionId = null;
      timedQuiz.hidden = true;
      maybeShowDifferentiation();
      return;
    }
    if (message.type === "round-ended") {
      gameActive = false;
      roundEnd.hidden = false;
      timedQuiz.hidden = true;
      differentiationScreen.hidden = true;
      window.clearInterval(questionCountdownTimer);
      questionCountdownTimer = 0;
      renderLeaderboard(message.leaderboard, finalLeaderboardList);
      const me = message.leaderboard.find(player => player.id === myId);
      const winner = message.leaderboard[0];
      document.getElementById("round-end-title").textContent = winner ? `${winner.name} wins!` : "Round complete";
      roundEndSummary.textContent = winner && me?.id === winner.id
        ? `You finished first with ${me.score} points and ${Math.floor(me.mass)} mass.`
        : winner
          ? `${winner.name} wins with ${winner.score} points. ${me ? `You finished with ${me.score} points and ${Math.floor(me.mass)} mass.` : ""}`
          : "No players completed the round.";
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
    differentiationScreen.hidden = true;
    window.clearInterval(questionCountdownTimer);
    currentQuestionId = question.id;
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
    timedQuizKicker.textContent = "CELL CHECK — ANSWER BEFORE TIME RUNS OUT";
    timedQuizTitle.textContent = "Which cell is it?";
    quizCountdown.hidden = false;
    timedQuizDescription.textContent = question.description;
    timedQuizDescription.hidden = false;
    timedQuizFeedback.textContent = question.feedback || "";
    timedQuizFeedback.className = `quiz-feedback${question.feedback ? (question.feedbackCorrect ? " correct" : " incorrect") : ""}`;
    timedQuizOptions.replaceChildren();
    timedQuizOptions.hidden = false;
    timedQuiz.hidden = false;
    for (const cell of question.options || []) {
      const option = document.createElement("button");
      option.className = "quiz-option";
      option.type = "button";
      option.textContent = cell.name;
      option.addEventListener("click", () => submitQuizAnswer(cell.id));
      timedQuizOptions.append(option);
    }
  }

  function maybeShowDifferentiation() {
    const me = players.get(myId);
    if (!me || !me.alive || !me.differentiationAvailable || me.differentiated ||
        currentQuestionId !== null || !timedQuiz.hidden || !roundEnd.hidden) {
      differentiationScreen.hidden = true;
      return;
    }

    if (differentiationRenderedFor !== me.starterCellId) {
      differentiationOptions.replaceChildren();
      const starter = CELL_FACTS.find(cell => cell.id === me.starterCellId);
      differentiationIntro.textContent = `${starter.name} can develop into one of these cells. Choose your specialization.`;
      for (const cellId of CELL_LINEAGES[me.starterCellId]) {
        const cell = CELL_FACTS.find(candidate => candidate.id === cellId);
        const option = document.createElement("button");
        const name = document.createElement("strong");
        const description = document.createElement("small");
        option.className = "differentiation-choice";
        option.type = "button";
        name.textContent = cell.name;
        description.textContent = cell.description;
        option.append(name, description);
        option.addEventListener("click", () => submitDifferentiation(cell.id));
        differentiationOptions.append(option);
      }
      differentiationRenderedFor = me.starterCellId;
      differentiationSubmitted = false;
    }
    differentiationScreen.hidden = false;
  }

  function submitDifferentiation(cellId) {
    if (differentiationSubmitted || !socket || socket.readyState !== WebSocket.OPEN) return;
    differentiationSubmitted = true;
    for (const option of differentiationOptions.querySelectorAll("button")) option.disabled = true;
    differentiationIntro.textContent = "Your cell is specializing...";
    socket.send(JSON.stringify({ type: "differentiate", cellId }));
  }

  function showBotQuestion(question) {
    window.clearInterval(botQuestionCountdownTimer);
    currentBotQuestionId = question.id;
    const updateCountdown = () => {
      const secondsLeft = Math.max(0, Math.ceil((question.expiresAt - Date.now()) / 1000));
      quizCountdown.textContent = `WHITE BLOOD CHALLENGE ${question.questionIndex}/2 · ${secondsLeft}s`;
    };
    updateCountdown();
    botQuestionCountdownTimer = window.setInterval(updateCountdown, 250);
    timedQuizKicker.textContent = "IMMUNE CHALLENGE — ANSWER BOTH QUESTIONS";
    timedQuizTitle.textContent = "Name the cell to fight the bot!";
    timedQuizDescription.textContent = question.description;
    timedQuizOptions.replaceChildren();
    timedQuizFeedback.textContent = "";
    timedQuizFeedback.className = "quiz-feedback";
    timedQuiz.hidden = false;
    for (const cell of question.options || []) {
      const option = document.createElement("button");
      option.className = "quiz-option";
      option.type = "button";
      option.textContent = cell.name;
      option.addEventListener("click", () => submitBotQuizAnswer(cell.id));
      timedQuizOptions.append(option);
    }
  }

  function submitBotQuizAnswer(cellId) {
    if (!socket || socket.readyState !== WebSocket.OPEN || currentBotQuestionId === null) return;
    socket.send(JSON.stringify({
      type: "bot-quiz-answer",
      questionId: currentBotQuestionId,
      cellId
    }));
  }

  function submitQuizAnswer(cellId) {
    if (!socket || socket.readyState !== WebSocket.OPEN || currentQuestionId === null) return;
    socket.send(JSON.stringify({
      type: "quiz-answer",
      questionId: currentQuestionId,
      cellId
    }));
    currentQuestionId = null;
    window.clearInterval(questionCountdownTimer);
    questionCountdownTimer = 0;
    timedQuiz.hidden = true;
    maybeShowDifferentiation();
  }

  function activateAbility() {
    if (!gameActive || !socket || socket.readyState !== WebSocket.OPEN || abilityButton.disabled) return;
    socket.send(JSON.stringify({ type: "activate-ability" }));
  }

  function leaveGame() {
    window.clearInterval(questionCountdownTimer);
    questionCountdownTimer = 0;
    intentionalDisconnect = true;
    gameActive = false;
    currentQuestionId = null;
    timedQuiz.hidden = true;
    differentiationScreen.hidden = true;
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

    if (cell.abilityActiveUntil > Date.now()) {
      const auraColor = cell.currentCellId === "nerve" ? "#d8c6ff"
        : cell.currentCellId === "red-blood" ? "#ffb1bd"
          : "#d7f0dc";
      ctx.beginPath();
      ctx.arc(x, centerY, radius * 1.32, 0, TAU);
      ctx.strokeStyle = `${auraColor}bb`;
      ctx.lineWidth = Math.max(2, radius * 0.08);
      ctx.shadowColor = auraColor;
      ctx.shadowBlur = 14;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    const cellType = cell.currentCellId || cell.id;
    if (cellType === "embryonic-stem" || cellType === "egg") {
      ctx.beginPath();
      ctx.arc(x, centerY, radius * 0.72, 0, TAU);
      ctx.strokeStyle = cellType === "egg" ? "#fff0bd99" : "#ffffff75";
      ctx.lineWidth = Math.max(1.5, radius * 0.045);
      ctx.stroke();
    } else if (cellType === "somatic-stem") {
      ctx.fillStyle = "#f6dfbd";
      for (const angle of [0.35, 2.45, 4.45]) {
        ctx.beginPath();
        ctx.arc(x + Math.cos(angle) * radius * 0.62, centerY + Math.sin(angle) * radius * 0.62, radius * 0.07, 0, TAU);
        ctx.fill();
      }
    } else if (cellType === "muscle") {
      ctx.strokeStyle = "#fff0d990";
      ctx.lineWidth = Math.max(1, radius * 0.045);
      for (const offset of [-0.28, 0, 0.28]) {
        ctx.beginPath();
        ctx.moveTo(x - radius * 0.62, centerY + radius * offset);
        ctx.lineTo(x + radius * 0.62, centerY + radius * offset);
        ctx.stroke();
      }
    } else if (cellType === "nerve") {
      ctx.strokeStyle = "#f4e3b9";
      ctx.lineWidth = Math.max(1.5, radius * 0.055);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, centerY + radius * 0.48);
      ctx.lineTo(x, centerY + radius * 1.18);
      ctx.moveTo(x, centerY - radius * 0.32);
      ctx.lineTo(x - radius * 0.45, centerY - radius * 0.78);
      ctx.moveTo(x, centerY - radius * 0.25);
      ctx.lineTo(x + radius * 0.5, centerY - radius * 0.8);
      ctx.stroke();
    } else if (cellType === "sperm") {
      ctx.strokeStyle = "#fff0c9";
      ctx.lineWidth = Math.max(1.5, radius * 0.06);
      ctx.beginPath();
      ctx.moveTo(x - radius * 0.35, centerY + radius * 0.1);
      ctx.bezierCurveTo(x - radius * 0.85, centerY + radius * 0.4, x - radius * 0.75, centerY + radius, x - radius * 1.25, centerY + radius * 1.1);
      ctx.stroke();
    } else if (cellType === "red-blood") {
      ctx.beginPath();
      ctx.ellipse(x, centerY, radius * 0.48, radius * 0.18, 0, 0, TAU);
      ctx.fillStyle = "#7f354340";
      ctx.fill();
    } else if (cellType === "white-blood") {
      ctx.fillStyle = "#b7a3d8";
      for (const offset of [-0.12, 0, 0.12]) {
        ctx.beginPath();
        ctx.arc(x + radius * offset, centerY, radius * 0.17, 0, TAU);
        ctx.fill();
      }
    } else if (cellType === "ciliated") {
      ctx.strokeStyle = "#fff0c9";
      ctx.lineWidth = Math.max(1, radius * 0.04);
      for (let index = 0; index < 12; index++) {
        const angle = index / 12 * TAU;
        const startX = x + Math.cos(angle) * radius * 0.94;
        const startY = centerY + Math.sin(angle) * radius * 0.94;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(startX + Math.cos(angle) * radius * 0.17, startY + Math.sin(angle) * radius * 0.17);
        ctx.stroke();
      }
    } else if (cellType === "root-hair") {
      ctx.strokeStyle = "#e4f4c9";
      ctx.lineWidth = Math.max(2, radius * 0.08);
      ctx.beginPath();
      ctx.moveTo(x + radius * 0.65, centerY);
      ctx.lineTo(x + radius * 1.25, centerY);
      ctx.stroke();
    } else if (cellType === "palisade" || cellType === "meristem") {
      ctx.fillStyle = "#568d5a";
      for (const [offsetX, offsetY] of [[-0.44, -0.28], [0.45, -0.25], [-0.42, 0.34], [0.43, 0.35]]) {
        ctx.beginPath();
        ctx.ellipse(x + radius * offsetX, centerY + radius * offsetY, radius * 0.12, radius * 0.07, offsetY, 0, TAU);
        ctx.fill();
      }
    }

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

  function drawBackground(cameraX, cameraY, map) {
    const theme = map?.theme || DEFAULT_THEME;
    ctx.fillStyle = theme.base;
    ctx.fillRect(0, 0, width, height);
    const glow = ctx.createRadialGradient(width * 0.48, height * 0.48, 80, width * 0.5, height * 0.5, Math.max(width, height) * 0.75);
    glow.addColorStop(0, theme.center);
    glow.addColorStop(0.7, theme.middle);
    glow.addColorStop(1, theme.edge);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);

    const gridSize = map?.id === "plant" ? 118 : 82;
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
    ctx.strokeStyle = theme.grid;
    ctx.lineWidth = 1;
    ctx.stroke();

    for (let i = 0; i < 30; i++) {
      const x = ((i * 197 + 41) % WORLD.width) - cameraX + width / 2;
      const y = ((i * 311 + 88) % WORLD.height) - cameraY + height / 2;
      ctx.beginPath();
      ctx.arc(x, y, 1 + (i % 3), 0, TAU);
      ctx.fillStyle = theme.detail;
      ctx.fill();
    }
  }

  function drawMapObstacles(map, cameraX, cameraY) {
    if (!map) return;
    const theme = map.theme;
    for (const obstacle of map.obstacles) {
      const x = obstacle.x - cameraX + width / 2;
      const y = obstacle.y - cameraY + height / 2;
      ctx.fillStyle = theme.structure;
      ctx.strokeStyle = theme.structureEdge;
      ctx.lineWidth = 3;
      if (obstacle.radius) {
        ctx.beginPath();
        ctx.arc(x, y, obstacle.radius, 0, TAU);
        ctx.fill();
        ctx.stroke();
        if (map.id === "plant") {
          for (let index = 0; index < 5; index++) {
            const angle = index / 5 * TAU;
            ctx.beginPath();
            ctx.ellipse(
              x + Math.cos(angle) * obstacle.radius * 0.45,
              y + Math.sin(angle) * obstacle.radius * 0.45,
              obstacle.radius * 0.22,
              obstacle.radius * 0.08,
              angle,
              0,
              TAU
            );
            ctx.fillStyle = theme.accent;
            ctx.fill();
          }
        } else {
          ctx.beginPath();
          ctx.arc(x, y, obstacle.radius * 0.55, 0, TAU);
          ctx.strokeStyle = theme.accent;
          ctx.lineWidth = 5;
          ctx.stroke();
        }
      } else {
        ctx.fillRect(x, y, obstacle.width, obstacle.height);
        ctx.strokeRect(x, y, obstacle.width, obstacle.height);
        ctx.beginPath();
        if (obstacle.width > obstacle.height) {
          ctx.moveTo(x + 12, y + obstacle.height / 2);
          ctx.lineTo(x + obstacle.width - 12, y + obstacle.height / 2);
        } else {
          ctx.moveTo(x + obstacle.width / 2, y + 12);
          ctx.lineTo(x + obstacle.width / 2, y + obstacle.height - 12);
        }
        ctx.strokeStyle = theme.accent;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }
  }

  function drawWorld() {
    const me = players.get(myId);
    const cameraX = me ? me.x : WORLD.width / 2;
    const cameraY = me ? me.y : WORLD.height / 2;
    drawBackground(cameraX, cameraY, currentMap);
    if (!gameActive) return;

    const left = cameraX - width / 2 - 60;
    const right = cameraX + width / 2 + 60;
    const top = cameraY - height / 2 - 60;
    const bottom = cameraY + height / 2 + 60;

    ctx.save();
    ctx.strokeStyle = currentMap?.theme.boundary || DEFAULT_THEME.boundary;
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 12]);
    ctx.strokeRect(-cameraX + width / 2, -cameraY + height / 2, WORLD.width, WORLD.height);
    ctx.setLineDash([]);
    drawMapObstacles(currentMap, cameraX, cameraY);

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

    for (const zone of oxygenZones) {
      if (zone.x < left || zone.x > right || zone.y < top || zone.y > bottom) continue;
      const x = zone.x - cameraX + width / 2;
      const y = zone.y - cameraY + height / 2;
      ctx.beginPath();
      ctx.arc(x, y, zone.radius, 0, TAU);
      ctx.fillStyle = "#9ed8df18";
      ctx.strokeStyle = "#bfeef1aa";
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 8]);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    }

    for (const bubble of oxygenBubbles) {
      if (bubble.x < left || bubble.x > right || bubble.y < top || bubble.y > bottom) continue;
      const x = bubble.x - cameraX + width / 2;
      const y = bubble.y - cameraY + height / 2;
      ctx.beginPath();
      ctx.arc(x, y, 12, 0, TAU);
      ctx.fillStyle = "#aeeeff";
      ctx.shadowColor = "#7cdde9";
      ctx.shadowBlur = 16;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(x - 4, y - 4, 4, 0, TAU);
      ctx.fillStyle = "#efffff";
      ctx.fill();
    }

    for (const orb of specialOrbs) {
      if (orb.x < left || orb.x > right || orb.y < top || orb.y > bottom) continue;
      const x = orb.x - cameraX + width / 2;
      const y = orb.y - cameraY + height / 2;
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, TAU);
      ctx.fillStyle = "#f4a261";
      ctx.shadowColor = "#ffe08a";
      ctx.shadowBlur = 20;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, TAU);
      ctx.fillStyle = "#fff3b0";
      ctx.fill();
    }

    for (const orb of plantOrbs) {
      if (orb.x < left || orb.x > right || orb.y < top || orb.y > bottom) continue;
      const x = orb.x - cameraX + width / 2;
      const y = orb.y - cameraY + height / 2;
      ctx.beginPath();
      ctx.arc(x, y, orb.kind === "light" ? 14 : 10, 0, TAU);
      ctx.fillStyle = orb.kind === "light" ? "#ffd95a" : "#62cde0";
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 18;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    for (const bot of bots) {
      if (bot.x < left || bot.x > right || bot.y < top || bot.y > bottom) continue;
      const x = bot.x - cameraX + width / 2;
      const y = bot.y - cameraY + height / 2;
      ctx.beginPath();
      ctx.arc(x, y, bot.radius, 0, TAU);
      ctx.fillStyle = "#6d263b";
      ctx.shadowColor = "#d45a73";
      ctx.shadowBlur = 14;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#f8a1b2";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#f4cfda";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "700 12px sans-serif";
      ctx.fillText("BOT", x, y);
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
    for (const entry of visiblePlayers) drawCell(entry.player, entry.x, entry.y, entry.radius, entry.player.id === myId);
    ctx.restore();
  }

  function updateHud() {
    const me = players.get(myId);
    if (!me) return;
    growthValue.textContent = String(Math.floor(me.mass));
    const currentCell = CELL_FACTS.find(cell => cell.id === me.currentCellId);
    currentCellLabel.textContent = currentCell ? currentCell.name : "Unknown cell";
    const ability = CELL_ABILITIES[me.currentCellId];
    const now = Date.now();
    const cooldownSeconds = Math.max(0, Math.ceil((me.abilityCooldownUntil - now) / 1000));
    const activeSeconds = Math.max(0, Math.ceil((me.abilityActiveUntil - now) / 1000));
    abilityButton.hidden = ability?.mode !== "active";
    abilityButtonLabel.textContent = ability?.name || "ABILITY";
    abilityButton.disabled = !me.alive || cooldownSeconds > 0 || activeSeconds > 0;
    if (me.currentCellId === "palisade") {
      abilityDescription.textContent = `${ability.description} Light orbs: ${me.lightOrbs || 0}/3.`;
    } else if (me.currentCellId === "red-blood" && me.carriedOxygen) {
      abilityDescription.textContent = "Oxygen carried — reach a glowing delivery zone.";
    } else {
      abilityDescription.textContent = ability?.description || "Specialize to unlock an ability.";
    }
    abilityStatus.textContent = !ability
      ? "NO SPECIALIST ABILITY"
      : ability.mode === "passive"
        ? `PASSIVE · ${ability.name.toUpperCase()}`
        : activeSeconds > 0
          ? `ACTIVE · ${activeSeconds}s`
          : cooldownSeconds > 0
            ? `RECHARGING · ${cooldownSeconds}s`
            : "READY · PRESS E";
    growthProgress.style.width = `${clamp(me.score, 0, DIFFERENTIATION_THRESHOLD) / DIFFERENTIATION_THRESHOLD * 100}%`;
    growthCaption.textContent = me.differentiated
      ? "SPECIALIZED"
      : me.differentiationAvailable
        ? "CHOOSE YOUR SPECIALIZATION"
        : `${Math.max(0, me.score)} / ${DIFFERENTIATION_THRESHOLD} POINTS`;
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
  abilityButton.addEventListener("click", activateAbility);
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
    if (key === "e" && !event.repeat) activateAbility();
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
