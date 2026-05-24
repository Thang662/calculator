const form = document.querySelector("#calculator-form");
const additionalBuffListEl = document.querySelector("#additional-buff-list");
const addBuffButton = document.querySelector("#add-buff");
const resultsEl = document.querySelector("#results");

const defaultAdditionalBuffs = [
  { name: "Additional buff 1", flat: 0.11, percent: 38 },
];
const gameStartTime = 60;
const attackTimeStep = 0.05;

function formatSeconds(value) {
  return `${value.toFixed(2)}s`;
}

function formatNumber(value, digits = 2) {
  return Number.isFinite(value) ? value.toFixed(digits) : "N/A";
}

function readNumber(formData, name) {
  return Number(formData.get(name));
}

function roundAttackTime(exactAttackTime) {
  return Math.ceil((exactAttackTime - Number.EPSILON) / attackTimeStep) * attackTimeStep;
}

function getAttackSpeedRange(roundedAttackTime) {
  const min = 1 / roundedAttackTime;
  const max = roundedAttackTime > attackTimeStep
    ? 1 / (roundedAttackTime - attackTimeStep)
    : Infinity;

  return { min, max };
}

function formatAttackSpeedRange(range) {
  const max = Number.isFinite(range.max) ? `<${formatNumber(range.max, 3)}` : "unbounded";
  return `${formatNumber(range.min, 3)} to ${max}`;
}

function createAdditionalBuffRow({ name = "", flat = 0, percent = 0 } = {}) {
  const row = document.createElement("div");
  row.className = "buff-row additional-buff-row";

  row.innerHTML = `
    <label>
      <span>Name</span>
      <input class="buff-name" type="text" value="${name}" aria-label="Additional buff name">
    </label>
    <label>
      <span>Flat attack speed</span>
      <input class="buff-flat" type="number" step="0.001" value="${flat}" aria-label="Additional flat attack speed buff">
    </label>
    <label>
      <span>Attack speed %</span>
      <input class="buff-percent" type="number" step="0.01" value="${percent}" aria-label="Additional attack speed percent buff">
    </label>
    <button class="icon-button" type="button" title="Remove additional buff" aria-label="Remove additional buff">x</button>
  `;

  row.querySelector("button").addEventListener("click", () => {
    row.remove();
    calculate();
  });

  additionalBuffListEl.append(row);
}

function readAdditionalBuffs() {
  return [...additionalBuffListEl.querySelectorAll(".additional-buff-row")].map((row, index) => ({
    name: row.querySelector(".buff-name").value.trim() || `Additional buff ${index + 1}`,
    flat: Number(row.querySelector(".buff-flat").value) || 0,
    percent: Number(row.querySelector(".buff-percent").value) || 0,
  }));
}

function getEffectiveStats(values, additionalBuff) {
  const flatBuff = values.baseFlatBuff + additionalBuff.flat;
  const percentBuff = values.basePercentBuff + additionalBuff.percent;
  const totalAtkSpeed = (values.baseAtkSpeed + flatBuff) * (1 + percentBuff / 100);
  const atkSpeedAfterDebuff = Math.min(totalAtkSpeed * (1 - values.spdDebuff / 100), 4);
  const manaPerAttackAfterDebuff = values.manaPerAttack - values.manaDebuff;
  const atkSpeed = Math.max(atkSpeedAfterDebuff, 0);
  const exactAttackTime = atkSpeed > 0 ? 1 / atkSpeed : Infinity;
  const roundedAttackTime = atkSpeed > 0 ? roundAttackTime(exactAttackTime) : Infinity;

  return {
    atkSpeed,
    exactAttackTime,
    manaPerAttack: manaPerAttackAfterDebuff,
    roundedAttackTime,
    sameIntervalRange: getAttackSpeedRange(roundedAttackTime),
    totalAtkSpeed,
    flatBuff,
    percentBuff,
  };
}

function leoCastTime({
  atkSpeed,
  maxMana,
  currentMana,
  manaPerAttack,
  castTime,
  castWindup,
  numberOfCasts,
  iterations,
}) {
  let currentTime = 0;
  let castNumber = 0;
  let attackNumber = 0;
  const castTimes = [];
  const events = [];

  for (let i = 0; i < iterations; i += 1) {
    if (currentMana >= maxMana) {
      currentMana -= maxMana;
      castNumber += 1;
      currentTime += castWindup;
      castTimes.push(currentTime);
      events.push({
        type: "cast",
        number: castNumber,
        time: currentTime,
        manaAfter: currentMana,
      });
      currentTime += castTime;
      currentMana += manaPerAttack;
      attackNumber += 1;
      events.push({
        type: "attack",
        number: attackNumber,
        time: currentTime,
        manaAfter: currentMana,
        immediateAfterCast: true,
      });
    } else {
      currentTime += roundAttackTime(1 / atkSpeed);
      currentMana += manaPerAttack;
      attackNumber += 1;
      events.push({
        type: "attack",
        number: attackNumber,
        time: currentTime,
        manaAfter: currentMana,
      });
    }
  }

  const durations = [];
  for (let i = 0; i < castTimes.length - numberOfCasts; i += 1) {
    const startTime = castTimes[i];
    const endTime = castTimes[i + numberOfCasts - 1];
    durations.push({
      window: `${i + 1}-${i + numberOfCasts}`,
      start: startTime,
      end: endTime,
      duration: endTime - startTime,
    });
  }

  const maxDuration = durations.length
    ? Math.max(...durations.map((item) => item.duration))
    : null;

  return {
    castTimes,
    durations,
    events,
    maxDuration,
    totalAttacks: attackNumber,
    totalCasts: castNumber,
    totalTime: currentTime,
  };
}

function makeMetric(label, value) {
  const article = document.createElement("article");
  const span = document.createElement("span");
  const strong = document.createElement("strong");
  span.textContent = label;
  strong.textContent = value;
  article.append(span, strong);
  return article;
}

function renderTimeline(result) {
  const timeline = document.createElement("div");
  timeline.className = "timeline";

  if (!result.castTimes.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No casts happened during this simulation.";
    timeline.append(empty);
    return timeline;
  }

  const track = document.createElement("div");
  track.className = "timeline-track";
  const maxTime = Math.max(result.totalTime, result.castTimes.at(-1), 1);

  result.castTimes.forEach((time, index) => {
    const dot = document.createElement("span");
    dot.className = "cast-dot";
    dot.style.left = `${(time / maxTime) * 100}%`;
    dot.dataset.label = index + 1;
    dot.title = `Cast ${index + 1}: ${formatSeconds(time)} (${formatSeconds(gameStartTime - time)} in game)`;
    track.append(dot);
  });

  const meta = document.createElement("div");
  meta.className = "timeline-meta";
  meta.innerHTML = `<span>0.00s</span><span>${formatSeconds(maxTime)}</span>`;

  timeline.append(track, meta);
  return timeline;
}

function renderDurationRows(result) {
  const tbody = document.createElement("tbody");

  if (!result.durations.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = 5;
    cell.className = "empty-state";
    cell.textContent = "Increase simulation steps or lower the cast window to produce duration results.";
    row.append(cell);
    tbody.append(row);
    return tbody;
  }

  result.durations.forEach((item) => {
    const row = document.createElement("tr");
    if (item.duration === result.maxDuration) {
      row.className = "best-row";
    }

    [
      item.window,
      formatSeconds(item.start),
      formatSeconds(item.end),
      formatSeconds(gameStartTime - item.end),
      formatSeconds(item.duration),
    ]
      .forEach((value) => {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.append(cell);
      });

    tbody.append(row);
  });

  return tbody;
}

function renderResultWindow({ values, additionalBuff, effectiveStats, result }) {
  const panel = document.createElement("article");
  panel.className = "result-window";

  const header = document.createElement("div");
  header.className = "result-window-heading";
  const headerText = document.createElement("div");
  const eyebrow = document.createElement("p");
  const title = document.createElement("h2");
  const meta = document.createElement("span");
  eyebrow.className = "eyebrow";
  eyebrow.textContent = "Additional buff";
  title.textContent = additionalBuff.name;
  meta.textContent = `${result.events.length} steps, uncapped speed ${formatNumber(effectiveStats.totalAtkSpeed, 3)}`;
  headerText.append(eyebrow, title);
  header.append(headerText, meta);

  const summary = document.createElement("div");
  summary.className = "summary-grid";
  summary.append(
    makeMetric("Maximum duration", result.maxDuration === null ? "N/A" : formatSeconds(result.maxDuration)),
    makeMetric("Final attack speed", formatNumber(effectiveStats.atkSpeed, 3)),
    makeMetric("Exact attack time", formatSeconds(effectiveStats.exactAttackTime)),
    makeMetric("Rounded attack time", formatSeconds(effectiveStats.roundedAttackTime)),
    makeMetric("Same time AS range", formatAttackSpeedRange(effectiveStats.sameIntervalRange)),
    makeMetric("Total casts", result.totalCasts),
    makeMetric("Mana after debuff", formatNumber(effectiveStats.manaPerAttack, 2)),
    makeMetric("Flat buff total", formatNumber(effectiveStats.flatBuff, 3)),
    makeMetric("AS% buff total", `${formatNumber(effectiveStats.percentBuff, 2)}%`),
    makeMetric("Speed debuff", `${formatNumber(values.spdDebuff, 2)}%`),
    makeMetric("Total attacks", result.totalAttacks),
  );

  const timelinePanel = document.createElement("div");
  timelinePanel.className = "timeline-panel";
  const timelineHeading = document.createElement("div");
  const timelineTitle = document.createElement("h2");
  const timelineName = document.createElement("span");
  timelineHeading.className = "panel-heading";
  timelineTitle.textContent = "Cast timeline";
  timelineName.textContent = additionalBuff.name;
  timelineHeading.append(timelineTitle, timelineName);
  timelinePanel.append(timelineHeading);
  timelinePanel.append(renderTimeline(result));

  const tablePanel = document.createElement("div");
  tablePanel.className = "table-panel";
  tablePanel.innerHTML = `
    <h2>Duration windows</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Window</th>
            <th>Start</th>
            <th>End</th>
            <th>Cast time in game</th>
            <th>Duration</th>
          </tr>
        </thead>
      </table>
    </div>
  `;
  tablePanel.querySelector("table").append(renderDurationRows(result));

  panel.append(header, summary, timelinePanel, tablePanel);
  return panel;
}

function renderInvalidWindow({ values, additionalBuff, effectiveStats }) {
  const result = {
    castTimes: [],
    durations: [],
    events: [],
    maxDuration: null,
    totalAttacks: 0,
    totalCasts: 0,
    totalTime: 0,
  };
  const panel = renderResultWindow({ values, additionalBuff, effectiveStats, result });
  panel.querySelector(".result-window-heading span").textContent = "Invalid effective stats";
  return panel;
}

function calculate() {
  const formData = new FormData(form);
  const values = {
    baseAtkSpeed: readNumber(formData, "baseAtkSpeed"),
    baseFlatBuff: readNumber(formData, "baseFlatBuff"),
    basePercentBuff: readNumber(formData, "basePercentBuff"),
    spdDebuff: readNumber(formData, "spdDebuff"),
    manaDebuff: readNumber(formData, "manaDebuff"),
    maxMana: readNumber(formData, "maxMana"),
    currentMana: readNumber(formData, "currentMana"),
    manaPerAttack: readNumber(formData, "manaPerAttack"),
    castTime: readNumber(formData, "castTime"),
    castWindup: readNumber(formData, "castWindup"),
    numberOfCasts: readNumber(formData, "numberOfCasts"),
    iterations: readNumber(formData, "iterations"),
  };
  const additionalBuffs = readAdditionalBuffs();

  resultsEl.replaceChildren();

  if (!additionalBuffs.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state result-empty";
    empty.textContent = "Add an additional buff to calculate a separate window.";
    resultsEl.append(empty);
    return;
  }

  additionalBuffs.forEach((additionalBuff) => {
    const effectiveStats = getEffectiveStats(values, additionalBuff);

    if (effectiveStats.atkSpeed <= 0 || effectiveStats.manaPerAttack < 0) {
      resultsEl.append(renderInvalidWindow({ values, additionalBuff, effectiveStats }));
      return;
    }

    const result = leoCastTime({
      ...values,
      atkSpeed: effectiveStats.atkSpeed,
      manaPerAttack: effectiveStats.manaPerAttack,
    });

    resultsEl.append(renderResultWindow({ values, additionalBuff, effectiveStats, result }));
  });
}

addBuffButton.addEventListener("click", () => {
  createAdditionalBuffRow({ name: `Additional buff ${readAdditionalBuffs().length + 1}` });
  calculate();
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  calculate();
});

form.addEventListener("input", calculate);

defaultAdditionalBuffs.forEach(createAdditionalBuffRow);
calculate();
