const canvas = document.getElementById("world");
const ctx = canvas.getContext("2d");

const previewCanvases = {
  "cam-1": document.getElementById("cam-north"),
  "cam-2": document.getElementById("cam-east"),
  "cam-3": document.getElementById("cam-overview"),
};

const world = {
  width: canvas.width,
  height: canvas.height,
  roadWidth: 180,
  minGap: 50,
};

world.centerX = world.width / 2;
world.centerY = world.height / 2;
world.intersectionZone = {
  x: world.centerX - 90,
  y: world.centerY - 90,
  width: 180,
  height: 180,
};

const lanes = {
  horizontalTop: { axis: "x", direction: 1, y: world.centerY - 38 },
  horizontalBottom: { axis: "x", direction: -1, y: world.centerY + 38 },
  verticalLeft: { axis: "y", direction: 1, x: world.centerX - 40 },
  verticalRight: { axis: "y", direction: -1, x: world.centerX + 40 },
  backgroundLeftToRight: { axis: "x", direction: 1, y: world.centerY + 64 },
  backgroundRightToLeft: { axis: "x", direction: -1, y: world.centerY - 64 },
  backgroundTopToBottom: { axis: "y", direction: 1, x: world.centerX + 64 },
  backgroundBottomToTop: { axis: "y", direction: -1, x: world.centerX - 64 },
};

const cameras = [
  {
    id: "cam-1",
    name: "Top View",
    viewport: { x: 0, y: 0, width: world.width, height: world.height },
    previewLabel: "Camera 01",
    seesAccident: false,
  },
  {
    id: "cam-2",
    name: "Zoomed Left",
    viewport: { x: 0, y: world.centerY - 160, width: 420, height: 320 },
    previewLabel: "Camera 02",
    seesAccident: false,
  },
  {
    id: "cam-3",
    name: "Zoomed Top",
    viewport: { x: world.centerX - 180, y: 0, width: 360, height: 320 },
    previewLabel: "Camera 03",
    seesAccident: false,
  },
];

const backgroundSchedule = [
  { laneId: "backgroundLeftToRight", delay: 0.8, interval: 8.4, speed: 98, color: "#10b981" },
  { laneId: "backgroundRightToLeft", delay: 2.1, interval: 8.9, speed: 94, color: "#f59e0b" },
  { laneId: "backgroundTopToBottom", delay: 3.4, interval: 9.1, speed: 90, color: "#8b5cf6" },
  { laneId: "backgroundBottomToTop", delay: 4.8, interval: 9.6, speed: 92, color: "#ef4444" },
];

const state = {
  accident: false,
  paused: false,
  lastTime: 0,
  elapsed: 0,
  activeCameraId: "cam-1",
  collisionElapsed: 0,
  hasLoggedApproach: false,
  hasLoggedTruckEntry: false,
  logs: [],
  vehicles: [],
  nextSpawnAt: {},
};

function createVehicle(config) {
  return {
    id: config.id,
    type: config.type,
    role: config.role,
    laneId: config.laneId,
    x: config.x,
    y: config.y,
    width: config.width,
    height: config.height,
    speedX: config.speedX,
    speedY: config.speedY,
    baseSpeedX: config.speedX,
    baseSpeedY: config.speedY,
    color: config.color,
  };
}

function createMainTruck() {
  return createVehicle({
    id: "truck",
    type: "truck",
    role: "primary",
    laneId: "verticalLeft",
    x: lanes.verticalLeft.x - 17,
    y: -110,
    width: 34,
    height: 88,
    speedX: 0,
    speedY: 120,
    color: "#8b5a2b",
  });
}

function createMainCar() {
  return createVehicle({
    id: "main-car",
    type: "car",
    role: "primary",
    laneId: "horizontalTop",
    x: -120,
    y: lanes.horizontalTop.y - 14,
    width: 56,
    height: 28,
    speedX: 160,
    speedY: 0,
    color: "#2563eb",
  });
}

function createBackgroundVehicle(laneId, color, speed, sequence) {
  const lane = lanes[laneId];
  const horizontal = lane.axis === "x";
  const width = horizontal ? 46 : 24;
  const height = horizontal ? 24 : 46;

  return createVehicle({
    id: `bg-${laneId}-${sequence}`,
    type: "car",
    role: "background",
    laneId,
    x: horizontal ? (lane.direction === 1 ? -100 : world.width + 100) : lane.x - width / 2,
    y: horizontal ? lane.y - height / 2 : (lane.direction === 1 ? -100 : world.height + 100),
    width,
    height,
    speedX: horizontal ? speed * lane.direction : 0,
    speedY: horizontal ? 0 : speed * lane.direction,
    color,
  });
}

function getTruck() {
  return state.vehicles.find((vehicle) => vehicle.id === "truck");
}

function getMainCar() {
  return state.vehicles.find((vehicle) => vehicle.id === "main-car");
}

function resetSimulation() {
  state.accident = false;
  state.paused = false;
  state.lastTime = 0;
  state.elapsed = 0;
  state.collisionElapsed = 0;
  state.hasLoggedApproach = false;
  state.hasLoggedTruckEntry = false;
  state.logs = [];
  state.vehicles = [createMainTruck(), createMainCar()];
  state.nextSpawnAt = {};

  for (const entry of backgroundSchedule) {
    state.nextSpawnAt[entry.laneId] = entry.delay;
  }

  logEvent("Simulation start");
  updateCameraVisibility();
  updateEventLog();
}

function update(deltaTime) {
  if (state.paused) {
    updateCameraVisibility();
    updateDashboard();
    return;
  }

  state.elapsed += deltaTime;

  if (state.accident) {
    state.collisionElapsed += deltaTime;
  }

  spawnBackgroundVehicles();
  moveVehicles(deltaTime);
  removeOffscreenVehicles();
  maybeLogApproachEvents();
  detectPrimaryCollision();
  updateCameraVisibility();
  updateDashboard();
}

function moveVehicles(deltaTime) {
  for (const vehicle of state.vehicles) {
    alignVehicleToLane(vehicle);
    restoreDesiredSpeed(vehicle);
  }

  handleIntersectionControl();
  maintainDistance();

  for (const vehicle of state.vehicles) {
    vehicle.x += vehicle.speedX * deltaTime;
    vehicle.y += vehicle.speedY * deltaTime;
  }
}

function alignVehicleToLane(vehicle) {
  const lane = lanes[vehicle.laneId];
  if (lane.axis === "x") {
    vehicle.y = lane.y - vehicle.height / 2;
  } else {
    vehicle.x = lane.x - vehicle.width / 2;
  }
}

function restoreDesiredSpeed(vehicle) {
  if (state.accident && vehicle.role === "primary") {
    vehicle.speedX = 0;
    vehicle.speedY = 0;
    return;
  }

  vehicle.speedX = vehicle.baseSpeedX;
  vehicle.speedY = vehicle.baseSpeedY;
}

function maintainDistance() {
  const vehiclesByLane = groupVehiclesByLane();

  for (const [laneId, laneVehicles] of vehiclesByLane.entries()) {
    const lane = lanes[laneId];
    const sortedVehicles = [...laneVehicles].sort((a, b) => getProgressAlongLane(b, lane) - getProgressAlongLane(a, lane));

    for (let i = 1; i < sortedVehicles.length; i += 1) {
      const leader = sortedVehicles[i - 1];
      const follower = sortedVehicles[i];
      const gap = measureGap(leader, follower, lane);

      if (gap < world.minGap) {
        follower.speedX = 0;
        follower.speedY = 0;
      }
    }
  }
}

function groupVehiclesByLane() {
  const map = new Map();

  for (const vehicle of state.vehicles) {
    if (!map.has(vehicle.laneId)) {
      map.set(vehicle.laneId, []);
    }
    map.get(vehicle.laneId).push(vehicle);
  }

  return map;
}

function getProgressAlongLane(vehicle, lane) {
  if (lane.axis === "x") {
    return lane.direction === 1 ? vehicle.x : world.width - vehicle.x;
  }

  return lane.direction === 1 ? vehicle.y : world.height - vehicle.y;
}

function measureGap(leader, follower, lane) {
  if (lane.axis === "x") {
    if (lane.direction === 1) {
      return leader.x - (follower.x + follower.width);
    }
    return follower.x - (leader.x + leader.width);
  }

  if (lane.direction === 1) {
    return leader.y - (follower.y + follower.height);
  }
  return follower.y - (leader.y + leader.height);
}

function handleIntersectionControl() {
  for (const vehicle of state.vehicles) {
    if (vehicle.role === "primary") {
      continue;
    }

    if (isNearIntersection(vehicle)) {
      vehicle.speedX = 0;
      vehicle.speedY = 0;
    }
  }
}

function isNearIntersection(vehicle) {
  const margin = 18;
  const stopZone = {
    x: world.intersectionZone.x - margin,
    y: world.intersectionZone.y - margin,
    width: world.intersectionZone.width + margin * 2,
    height: world.intersectionZone.height + margin * 2,
  };

  return rectsOverlap(stopZone, vehicle);
}

function spawnBackgroundVehicles() {
  for (const entry of backgroundSchedule) {
    if (state.elapsed < state.nextSpawnAt[entry.laneId]) {
      continue;
    }

    const laneVehicles = state.vehicles.filter((vehicle) => vehicle.laneId === entry.laneId);
    const edgeClear = laneVehicles.every((vehicle) => distanceFromSpawn(vehicle, lanes[entry.laneId]) > world.minGap + 20);

    if (!edgeClear) {
      continue;
    }

    state.vehicles.push(createBackgroundVehicle(entry.laneId, entry.color, entry.speed, Math.floor(state.elapsed * 10)));
    state.nextSpawnAt[entry.laneId] = state.elapsed + entry.interval;
  }
}

function distanceFromSpawn(vehicle, lane) {
  if (lane.axis === "x") {
    return lane.direction === 1 ? vehicle.x : world.width - vehicle.x;
  }
  return lane.direction === 1 ? vehicle.y : world.height - vehicle.y;
}

function removeOffscreenVehicles() {
  state.vehicles = state.vehicles.filter((vehicle) => {
    if (vehicle.role === "primary") {
      return true;
    }

    return !isOffscreen(vehicle);
  });
}

function isOffscreen(vehicle) {
  return (
    vehicle.x > world.width + 120 ||
    vehicle.x + vehicle.width < -120 ||
    vehicle.y > world.height + 120 ||
    vehicle.y + vehicle.height < -120
  );
}

function detectPrimaryCollision() {
  if (state.accident) {
    return;
  }

  const truck = getTruck();
  const car = getMainCar();

  if (!truck || !car) {
    return;
  }

  if (detectCollision(truck, car)) {
    truck.speedX = 0;
    truck.speedY = 0;
    truck.baseSpeedX = 0;
    truck.baseSpeedY = 0;
    car.speedX = 0;
    car.speedY = 0;
    car.baseSpeedX = 0;
    car.baseSpeedY = 0;
    state.accident = true;
    state.collisionElapsed = 0;
    logEvent("Collision detected between Truck and Car");
  }
}

function detectCollision(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function updateCameraVisibility() {
  const accidentBox = getAccidentBounds();

  for (const camera of cameras) {
    camera.seesAccident = Boolean(accidentBox && rectsOverlap(camera.viewport, accidentBox));
  }
}

function getAccidentBounds() {
  if (!state.accident) {
    return null;
  }

  const truck = getTruck();
  const car = getMainCar();
  if (!truck || !car) {
    return null;
  }

  const x = Math.min(truck.x, car.x);
  const y = Math.min(truck.y, car.y);

  return {
    x,
    y,
    width: Math.max(truck.x + truck.width, car.x + car.width) - x,
    height: Math.max(truck.y + truck.height, car.y + car.height) - y,
  };
}

function rectsOverlap(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function draw() {
  drawScene(ctx, getActiveCamera(), { showOverlay: true });
  drawPreviews();
}

function drawScene(targetCtx, camera, options = {}) {
  targetCtx.clearRect(0, 0, targetCtx.canvas.width, targetCtx.canvas.height);

  targetCtx.save();
  targetCtx.beginPath();
  targetCtx.rect(0, 0, targetCtx.canvas.width, targetCtx.canvas.height);
  targetCtx.clip();

  const scaleX = targetCtx.canvas.width / camera.viewport.width;
  const scaleY = targetCtx.canvas.height / camera.viewport.height;
  targetCtx.scale(scaleX, scaleY);
  targetCtx.translate(-camera.viewport.x, -camera.viewport.y);

  drawBackground(targetCtx);
  drawRoads(targetCtx);
  drawIntersectionMarkings(targetCtx);
  drawVehicles(targetCtx);

  if (state.accident) {
    drawAccidentMarker(targetCtx);
  }

  targetCtx.restore();

  if (options.showOverlay) {
    drawStatus(targetCtx, camera);
  } else {
    drawPreviewOverlay(targetCtx, camera);
  }
}

function drawPreviews() {
  for (const camera of cameras) {
    const previewCanvas = previewCanvases[camera.id];
    if (!previewCanvas) {
      continue;
    }

    drawScene(previewCanvas.getContext("2d"), camera, { showOverlay: false });
  }
}

function drawBackground(targetCtx) {
  targetCtx.fillStyle = "#dbe7d3";
  targetCtx.fillRect(0, 0, world.width, world.height);
}

function drawRoads(targetCtx) {
  const halfRoad = world.roadWidth / 2;

  targetCtx.fillStyle = "#374151";
  targetCtx.fillRect(world.centerX - halfRoad, 0, world.roadWidth, world.height);
  targetCtx.fillRect(0, world.centerY - halfRoad, world.width, world.roadWidth);

  targetCtx.strokeStyle = "#d1d5db";
  targetCtx.lineWidth = 4;
  targetCtx.setLineDash([18, 14]);

  targetCtx.beginPath();
  targetCtx.moveTo(world.centerX, 0);
  targetCtx.lineTo(world.centerX, world.height);
  targetCtx.stroke();

  targetCtx.beginPath();
  targetCtx.moveTo(0, world.centerY);
  targetCtx.lineTo(world.width, world.centerY);
  targetCtx.stroke();

  targetCtx.setLineDash([]);
}

function drawIntersectionMarkings(targetCtx) {
  targetCtx.strokeStyle = "rgba(255, 255, 255, 0.7)";
  targetCtx.lineWidth = 3;
  targetCtx.strokeRect(
    world.intersectionZone.x,
    world.intersectionZone.y,
    world.intersectionZone.width,
    world.intersectionZone.height
  );
}

function drawVehicles(targetCtx) {
  for (const vehicle of state.vehicles) {
    drawVehicle(targetCtx, vehicle);
  }
}

function drawVehicle(targetCtx, vehicle) {
  targetCtx.fillStyle = vehicle.color;
  targetCtx.fillRect(vehicle.x, vehicle.y, vehicle.width, vehicle.height);

  targetCtx.strokeStyle = "rgba(15, 23, 42, 0.28)";
  targetCtx.lineWidth = 2;
  targetCtx.strokeRect(vehicle.x, vehicle.y, vehicle.width, vehicle.height);
}

function drawAccidentMarker(targetCtx) {
  const accidentBox = getAccidentBounds();
  if (!accidentBox) {
    return;
  }

  targetCtx.strokeStyle = "#dc2626";
  targetCtx.lineWidth = 4;
  targetCtx.strokeRect(accidentBox.x - 4, accidentBox.y - 4, accidentBox.width + 8, accidentBox.height + 8);
}

function drawStatus(targetCtx, camera) {
  targetCtx.fillStyle = "rgba(255, 255, 255, 0.92)";
  targetCtx.fillRect(18, 18, 300, 92);

  targetCtx.fillStyle = "#0f172a";
  targetCtx.font = '600 16px Inter, sans-serif';
  targetCtx.fillText(`View: ${camera.name}`, 32, 44);
  targetCtx.fillText("2D Intersection Simulation", 32, 68);

  targetCtx.font = '500 14px Inter, sans-serif';
  targetCtx.fillStyle = state.accident && camera.seesAccident ? "#dc2626" : "#475569";
  targetCtx.fillText(
    state.accident ? (camera.seesAccident ? "Accident visible: YES" : "Accident visible: NO") : "Accident: FALSE",
    32,
    94
  );
}

function drawPreviewOverlay(targetCtx, camera) {
  targetCtx.fillStyle = "rgba(15, 23, 42, 0.72)";
  targetCtx.fillRect(0, targetCtx.canvas.height - 24, targetCtx.canvas.width, 24);
  targetCtx.fillStyle = "#ffffff";
  targetCtx.font = '500 11px "IBM Plex Mono", monospace';
  const visibilityText = state.accident ? (camera.seesAccident ? "VISIBLE" : "OUT OF VIEW") : "CLEAR";
  targetCtx.fillText(`${camera.previewLabel} ${visibilityText}`, 10, targetCtx.canvas.height - 8);
}

function updateDashboard() {
  const vehicleCount = document.getElementById("vehicle-count");
  const incidentCount = document.getElementById("incident-count");
  const decisionBadge = document.getElementById("decision-badge");
  const confidenceScore = document.getElementById("confidence-score");
  const reasonList = document.getElementById("reason-list");
  const statusPill = document.getElementById("status-pill");
  const eventLog = document.getElementById("event-log");

  if (vehicleCount) {
    vehicleCount.textContent = String(state.vehicles.length);
  }

  if (incidentCount) {
    incidentCount.textContent = state.accident ? "1" : "0";
  }

  const activeCamera = getActiveCamera();
  const visibleIn = cameras.filter((camera) => camera.seesAccident).map((camera) => camera.name);
  const reasoningState = getReasoningState();

  if (decisionBadge) {
    decisionBadge.textContent = reasoningState.decision;
    decisionBadge.className = `decision ${reasoningState.decision === "Accident" ? "alert" : "safe"}`;
  }

  if (confidenceScore) {
    confidenceScore.textContent = reasoningState.confidence;
  }

  if (reasonList) {
    reasonList.innerHTML = [
      reasoningState.explanation,
      visibleIn.length
        ? `Accident visibility: ${visibleIn.join(", ")}.`
        : "Accident visibility: not inside any current camera viewport.",
      `Active camera: ${activeCamera.name}.`,
    ]
      .map((reason) => `<li>${reason}</li>`)
      .join("");
  }

  if (statusPill) {
    statusPill.textContent = state.accident
      ? activeCamera.seesAccident
        ? "Accident visible in active camera"
        : "Accident outside active camera"
      : `Active view: ${activeCamera.name}`;
    statusPill.className = `status-pill ${reasoningState.decision === "Accident" && activeCamera.seesAccident ? "alert" : ""}`;
  }

  if (eventLog && !eventLog.childElementCount) {
    updateEventLog();
  }
}

function getReasoningState() {
  if (!state.accident) {
    return {
      decision: "No accident",
      confidence: "18%",
      explanation: "Vehicles are approaching but no overlap detected.",
    };
  }

  if (state.collisionElapsed < 1.2) {
    return {
      decision: "Accident",
      confidence: "91%",
      explanation: "Bounding boxes overlap at intersection. Sudden stop detected.",
    };
  }

  return {
    decision: "Accident",
    confidence: "97%",
    explanation: "Confirmed collision. Vehicles stationary in impact zone.",
  };
}

function maybeLogApproachEvents() {
  const truck = getTruck();
  const car = getMainCar();
  if (!truck || !car) {
    return;
  }

  const truckFrontY = truck.y + truck.height;
  const truckEnteringIntersection = truckFrontY >= world.intersectionZone.y;
  const carNearIntersection = car.x + car.width >= world.intersectionZone.x - 40;

  if (!state.hasLoggedTruckEntry && truckEnteringIntersection) {
    state.hasLoggedTruckEntry = true;
    logEvent("Truck entered intersection");
  }

  if (!state.hasLoggedApproach && carNearIntersection) {
    state.hasLoggedApproach = true;
    logEvent("Car approaching");
  }
}

function logEvent(message) {
  state.logs.unshift({
    timestamp: formatTime(new Date()),
    message,
  });
  state.logs = state.logs.slice(0, 12);
  updateEventLog();
}

function updateEventLog() {
  const eventLog = document.getElementById("event-log");
  if (!eventLog) {
    return;
  }

  const lines = [...state.logs];
  if (state.accident) {
    lines.push({
      message: "Vehicles involved: Truck vs Car",
      meta: true,
    });
  }

  eventLog.innerHTML = lines
    .map((entry) =>
      entry.meta
        ? `<div class="event-item"><strong>${entry.message}</strong></div>`
        : `<div class="event-item">[${entry.timestamp}] ${entry.message}</div>`
    )
    .join("");
}

function formatTime(date) {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}

function getActiveCamera() {
  return cameras.find((camera) => camera.id === state.activeCameraId) ?? cameras[0];
}

function setActiveCamera(cameraId) {
  state.activeCameraId = cameraId;
  updateActiveCameraButtons();
  updateDashboard();
}

function updateActiveCameraButtons() {
  const buttons = document.querySelectorAll("[data-camera-id]");
  for (const button of buttons) {
    button.setAttribute("aria-pressed", String(button.dataset.cameraId === state.activeCameraId));
  }
}

function animate(timestamp) {
  if (!state.lastTime) {
    state.lastTime = timestamp;
  }

  const deltaTime = (timestamp - state.lastTime) / 1000;
  state.lastTime = timestamp;

  update(deltaTime);
  draw();
  requestAnimationFrame(animate);
}

const startButton = document.getElementById("start-sim");
const pauseButton = document.getElementById("toggle-sim");
const resetButton = document.getElementById("reset-sim");
const replayButton = document.getElementById("spawn-risk");

if (startButton) {
  startButton.addEventListener("click", () => {
    state.paused = false;
    if (state.accident || state.vehicles.length === 0) {
      resetSimulation();
    }
  });
}

if (pauseButton) {
  pauseButton.addEventListener("click", () => {
    state.paused = !state.paused;
    pauseButton.textContent = state.paused ? "Resume" : "Pause";
  });
}

if (resetButton) {
  resetButton.addEventListener("click", () => {
    resetSimulation();
    pauseButton.textContent = "Pause";
  });
}

if (replayButton) {
  replayButton.addEventListener("click", () => {
    resetSimulation();
    pauseButton.textContent = "Pause";
  });
}

for (const button of document.querySelectorAll("[data-camera-id]")) {
  button.addEventListener("click", () => {
    setActiveCamera(button.dataset.cameraId);
  });
}

resetSimulation();
updateActiveCameraButtons();
updateDashboard();
draw();
requestAnimationFrame(animate);
