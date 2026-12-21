const history = [];
let session = null;
let authMode = "login";

const authGate = document.getElementById("authGate");
const authForm = document.getElementById("authForm");
const authTitle = document.getElementById("authTitle");
const authDescription = document.getElementById("authDescription");
const authSubmit = document.getElementById("authSubmit");
const authModeButton = document.getElementById("authMode");
const authError = document.getElementById("authError");

function showAuth(mode) {
  authMode = mode;
  const signup = mode === "signup";
  authTitle.textContent = signup ? "Registrieren" : "Anmelden";
  authDescription.textContent = signup
    ? "Erstelle einen Account mit E-Mail und Passwort."
    : "Melde dich mit deinem privaten Account an.";
  authSubmit.textContent = signup ? "Registrieren" : "Anmelden";
  authModeButton.textContent = signup
    ? "Ich habe bereits einen Account"
    : "Noch keinen Account? Registrieren";
  document.getElementById("authPassword").autocomplete = signup ? "new-password" : "current-password";
  authError.textContent = "";
}

authModeButton.addEventListener("click", () => showAuth(authMode === "login" ? "signup" : "login"));

async function authRequest(path, body) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  const result = await response.json().catch(() => ({ error: "Ungültige Serverantwort." }));
  if (!response.ok) throw new Error(result.error || `Fehler ${response.status}`);
  return result;
}

authForm.addEventListener("submit", async event => {
  event.preventDefault();
  authError.textContent = "";
  authSubmit.disabled = true;
  try {
    const body = {
      email: document.getElementById("authEmail").value.trim(),
      password: document.getElementById("authPassword").value
    };
    const result = authMode === "signup"
      ? await authRequest("/api/auth/signup", body)
      : await authRequest("/api/auth/login", body);
    if (result.confirmationRequired) {
      throw new Error("Bitte bestätige zuerst deine E-Mail-Adresse. Danach kannst du dich anmelden.");
    }
    session = result.session || result;
    if (!session?.access_token) throw new Error("Anmeldung wurde nicht abgeschlossen.");
    localStorage.setItem("sigmaSession", JSON.stringify(session));
    authGate.classList.add("hidden");
  } catch (error) {
    authError.textContent = error.message;
  } finally {
    authSubmit.disabled = false;
  }
});

try {
  session = JSON.parse(localStorage.getItem("sigmaSession"));
} catch {
  session = null;
}
if (session?.access_token) {
  authGate.classList.add("hidden");
} else {
  showAuth("login");
}

const accountMenuButton = document.getElementById("accountMenuButton");
const accountMenu = document.getElementById("accountMenu");
accountMenuButton?.addEventListener("click", () => {
  accountMenu.hidden = !accountMenu.hidden;
  accountMenuButton.setAttribute("aria-expanded", String(!accountMenu.hidden));
});

function logoutAccount() {
  localStorage.removeItem("sigmaSession");
  session = null;
  accountMenu.hidden = true;
  accountMenuButton.setAttribute("aria-expanded", "false");
  document.getElementById("authEmail").value = "";
  document.getElementById("authPassword").value = "";
  showAuth("login");
  authGate.classList.remove("hidden");
}

document.getElementById("logoutAccount")?.addEventListener("click", logoutAccount);
document.getElementById("switchAccount")?.addEventListener("click", logoutAccount);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}

const settings = {
  language: localStorage.getItem("sigmaLanguage") || "de",
  theme: localStorage.getItem("sigmaTheme") || "dark",
  compact: localStorage.getItem("sigmaCompact") === "true",
  showExplanations: localStorage.getItem("sigmaShowExplanations") !== "false",
  reduceMotion: localStorage.getItem("sigmaReduceMotion") === "true",
  fontSize: localStorage.getItem("sigmaFontSize") || "normal",
  gamification: true
};

let deferredInstallPrompt = null;
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  const installButton = document.getElementById("installApp");
  if (installButton) installButton.hidden = false;
});
document.getElementById("installApp")?.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  document.getElementById("installApp").hidden = true;
});

function applySettings() {
  document.documentElement.lang = settings.language;
  document.body.classList.remove("theme-midnight", "theme-light");
  if (settings.theme !== "dark") document.body.classList.add(`theme-${settings.theme}`);
  document.getElementById("languageSetting").value = settings.language;
  document.getElementById("compactSetting").checked = settings.compact;
  document.getElementById("showExplanationsSetting").checked = settings.showExplanations;
  document.getElementById("reduceMotionSetting").checked = settings.reduceMotion;
  document.getElementById("fontSizeSetting").value = settings.fontSize;
  document.body.classList.remove("reduce-motion", "font-small", "font-large");
  if (settings.reduceMotion) document.body.classList.add("reduce-motion");
  if (settings.fontSize !== "normal") document.body.classList.add(`font-${settings.fontSize}`);
  document.querySelectorAll("#themeSetting button").forEach(button => {
    button.classList.toggle("active", button.dataset.theme === settings.theme);
  });
  const navLabels = settings.language === "en"
    ? { chat: "New chat", plan: "Study plan", exam: "Exams", rewards: "Sigma Rewards", settings: "Settings" }
    : { chat: "Neue Unterhaltung", plan: "Lernplan", exam: "Prüfungen", rewards: "Sigma Rewards", settings: "Einstellungen" };
  document.querySelectorAll(".nav-button").forEach(button => {
    const textNode = [...button.childNodes].find(node =>
      node.nodeType === Node.TEXT_NODE && node.textContent.trim()
    );
    if (textNode) textNode.textContent = ` ${navLabels[button.dataset.view] || button.textContent.trim()} `;
  });
  const subjectLabel = settings.language === "en" ? "Subject" : "Fach";
  const topicLabel = settings.language === "en" ? "Topic" : "Thema";
  const subjectInput = document.querySelector("#examForm [name=subject]");
  const topicInput = document.querySelector("#examForm [name=topic]");
  if (subjectInput) subjectInput.closest("label").childNodes[0].textContent = `${subjectLabel} `;
  if (topicInput) topicInput.closest("label").childNodes[0].textContent = `${topicLabel} `;
}

document.getElementById("languageSetting").addEventListener("change", event => {
  settings.language = event.target.value;
  localStorage.setItem("sigmaLanguage", settings.language);
  applySettings();
});
document.querySelectorAll("#themeSetting button").forEach(button => {
  button.addEventListener("click", () => {
    settings.theme = button.dataset.theme;
    localStorage.setItem("sigmaTheme", settings.theme);
    applySettings();
  });
});
document.getElementById("compactSetting").addEventListener("change", event => {
  settings.compact = event.target.checked;
  localStorage.setItem("sigmaCompact", String(settings.compact));
  document.getElementById("examResult").querySelector(".exam-sheet")?.classList.toggle("compact", settings.compact);
});
document.getElementById("showExplanationsSetting").addEventListener("change", event => {
  settings.showExplanations = event.target.checked;
  localStorage.setItem("sigmaShowExplanations", String(settings.showExplanations));
});
document.getElementById("reduceMotionSetting").addEventListener("change", event => {
  settings.reduceMotion = event.target.checked;
  localStorage.setItem("sigmaReduceMotion", String(settings.reduceMotion));
  applySettings();
});
document.getElementById("fontSizeSetting").addEventListener("change", event => {
  settings.fontSize = event.target.value;
  localStorage.setItem("sigmaFontSize", settings.fontSize);
  applySettings();
});
document.getElementById("resetSettings").addEventListener("click", () => {
  ["sigmaLanguage", "sigmaTheme", "sigmaCompact", "sigmaShowExplanations", "sigmaReduceMotion", "sigmaFontSize"].forEach(key => localStorage.removeItem(key));
  settings.language = "de";
  settings.theme = "dark";
  settings.compact = false;
  settings.showExplanations = true;
  settings.reduceMotion = false;
  settings.fontSize = "normal";
  applySettings();
});
applySettings();

async function loadServerPreferences() {
  if (!session?.access_token) return;
  try {
    const result = await api("/api/preferences");
    const preferences = result.preferences;
    if (!preferences) return;
    const values = {
      answerLengthSetting: preferences.answer_length,
      explanationLevelSetting: preferences.explanation_level,
      examplesRatioSetting: preferences.examples_ratio,
      profileGradeSetting: preferences.grade,
      profileStateSetting: preferences.state,
      profileSubjectsSetting: Array.isArray(preferences.subjects) ? preferences.subjects.join(", ") : ""
    };
    Object.entries(values).forEach(([id, value]) => {
      if (value !== undefined && value !== null && document.getElementById(id)) document.getElementById(id).value = value;
    });
    document.getElementById("adaptiveDifficultySetting").checked = preferences.adaptive_difficulty !== false;
    document.getElementById("remindersSetting").checked = preferences.reminders !== false;
    document.getElementById("notificationsSetting").checked = preferences.notifications !== false;
    document.getElementById("gamificationSetting").checked = preferences.gamification !== false;
    settings.gamification = preferences.gamification !== false;
  } catch {
    // Local settings remain usable if server persistence is unavailable.
  }
}

document.getElementById("saveServerSettings")?.addEventListener("click", async () => {
  const status = document.getElementById("settingsSaveStatus");
  const subjects = document.getElementById("profileSubjectsSetting").value
    .split(",").map(value => value.trim()).filter(Boolean);
  settings.gamification = document.getElementById("gamificationSetting").checked;
  try {
    await api("/api/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        answer_length: document.getElementById("answerLengthSetting").value,
        explanation_level: document.getElementById("explanationLevelSetting").value,
        examples_ratio: document.getElementById("examplesRatioSetting").value,
        adaptive_difficulty: document.getElementById("adaptiveDifficultySetting").checked,
        grade: document.getElementById("profileGradeSetting").value || null,
        state: document.getElementById("profileStateSetting").value.trim() || null,
        subjects,
        reminders: document.getElementById("remindersSetting").checked,
        notifications: document.getElementById("notificationsSetting").checked,
        gamification: document.getElementById("gamificationSetting").checked
      })
    });
    status.textContent = "Gespeichert.";
  } catch (error) {
    status.textContent = error.message;
  }
});

async function loadRewards() {
  if (!session?.access_token) return;
  try {
    const result = await api("/api/rewards");
    const rewards = result.rewards || {};
    const xp = Number(rewards.xp) || 0;
    const level = Number(rewards.level) || 1;
    document.getElementById("rewardLevel").textContent = level;
    document.getElementById("rewardXp").textContent = xp;
    const levelStart = Math.pow(level - 1, 2) * 100;
    const levelEnd = Math.pow(level, 2) * 100;
    const progress = Math.max(0, Math.min(100, ((xp - levelStart) / (levelEnd - levelStart)) * 100));
    document.getElementById("rewardProgress").style.width = `${progress}%`;
    document.getElementById("rewardNext").textContent = `${Math.max(0, levelEnd - xp)} XP zum nächsten Level`;
    const recent = Array.isArray(result.recent) ? result.recent : [];
    document.getElementById("recentRewards").innerHTML = recent.length
      ? recent.map(item => `<div class="reward-list-item"><strong>${escapeHtml(item.activity)}</strong><span>+${Number(item.xp) || 0} XP</span></div>`).join("")
      : "Noch keine Belohnungen.";
  } catch {
    // Rewards remain optional if persistence is unavailable.
  }
}

async function awardActivity(activity, idempotencyKey) {
  if (!session?.access_token || settings.gamification === false) return;
  try {
    const result = await api("/api/rewards/activity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ activity, idempotencyKey })
    });
    if (result.reward?.awarded > 0) {
      const rewardsView = document.getElementById("rewards");
      if (rewardsView) {
        rewardsView.classList.add("reward-award-pulse");
        setTimeout(() => rewardsView.classList.remove("reward-award-pulse"), 900);
      }
    }
    await loadRewards();
  } catch {
    // Reward failures must not block the underlying learning action.
  }
}

loadServerPreferences();
loadRewards();

const flashcards = JSON.parse(localStorage.getItem("sigmaFlashcards") || "[]");
let studyIndex = 0;
let studyRevealed = false;

function saveFlashcards() {
  localStorage.setItem("sigmaFlashcards", JSON.stringify(flashcards));
  renderFlashcards();
}

function renderFlashcards() {
  document.getElementById("cardDeckTitle").textContent =
    document.getElementById("cardDeckName").value.trim() || "Mein Stapel";
  document.getElementById("cardCount").textContent =
    `${flashcards.length} Karte${flashcards.length === 1 ? "" : "n"}`;
  document.getElementById("startCardStudy").disabled = flashcards.length === 0;
  document.getElementById("printCards").disabled = flashcards.length === 0;
  document.getElementById("cardList").innerHTML = flashcards.length
    ? flashcards.map((card, index) => `
      <div class="flashcard-item">
        <strong>${escapeHtml(card.front)}</strong>
        <button type="button" data-delete-card="${index}" aria-label="Karte löschen">×</button>
        <span>${escapeHtml(card.back)}</span>
      </div>
    `).join("")
    : '<span class="settings-save-status">Noch keine Karten.</span>';
  document.querySelectorAll("[data-delete-card]").forEach(button => {
    button.addEventListener("click", () => {
      flashcards.splice(Number(button.dataset.deleteCard), 1);
      saveFlashcards();
    });
  });
}

document.getElementById("cardDeckName").addEventListener("input", renderFlashcards);
document.getElementById("cardForm").addEventListener("submit", event => {
  event.preventDefault();
  const front = document.getElementById("cardFront").value.trim();
  const back = document.getElementById("cardBack").value.trim();
  if (!front || !back) return;
  flashcards.push({ front, back });
  document.getElementById("cardFront").value = "";
  document.getElementById("cardBack").value = "";
  saveFlashcards();
});

function showStudyCard() {
  if (!flashcards.length) return;
  studyRevealed = false;
  document.getElementById("studyCardSide").textContent = "Vorderseite";
  document.getElementById("studyCardText").textContent = flashcards[studyIndex].front;
  document.getElementById("studyProgress").textContent = `Karte ${studyIndex + 1} von ${flashcards.length}`;
}

document.getElementById("startCardStudy").addEventListener("click", () => {
  if (!flashcards.length) return;
  studyIndex = 0;
  document.getElementById("cardStudy").hidden = false;
  showStudyCard();
});
document.getElementById("closeCardStudy").addEventListener("click", () => {
  document.getElementById("cardStudy").hidden = true;
});
document.getElementById("studyCard").addEventListener("click", () => {
  if (!flashcards.length) return;
  studyRevealed = !studyRevealed;
  document.getElementById("studyCardSide").textContent = studyRevealed ? "Rückseite" : "Vorderseite";
  document.getElementById("studyCardText").textContent = studyRevealed ? flashcards[studyIndex].back : flashcards[studyIndex].front;
});
document.getElementById("cardAgain").addEventListener("click", () => {
  if (!flashcards.length) return;
  studyIndex = (studyIndex + 1) % flashcards.length;
  showStudyCard();
});
document.getElementById("cardKnown").addEventListener("click", () => {
  if (!flashcards.length) return;
  flashcards.push(flashcards.splice(studyIndex, 1)[0]);
  studyIndex = studyIndex % flashcards.length;
  saveFlashcards();
  showStudyCard();
});
renderFlashcards();

document.getElementById("printCards").addEventListener("click", () => {
  if (!flashcards.length) return;
  let sheet = document.querySelector(".print-card-sheet");
  if (!sheet) {
    sheet = document.createElement("div");
    sheet.className = "print-card-sheet";
    document.querySelector("#cards .tool-content").appendChild(sheet);
  }
  const deckName = document.getElementById("cardDeckName").value.trim() || "Lernkarten";
  sheet.innerHTML = `<h1 style="grid-column:1/-1">${escapeHtml(deckName)}</h1>` +
    flashcards.map(card =>
      `<article class="print-card"><strong>${escapeHtml(card.front)}</strong><span>${escapeHtml(card.back)}</span></article>`
    ).join("");
  document.body.classList.add("flashcards-printing");
  window.print();
  setTimeout(() => document.body.classList.remove("flashcards-printing"), 100);
});

addMessage("Hey! Ich bin Sigma AI. Woran möchtest du heute arbeiten?", false);

document.querySelectorAll(".nav-button").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".nav-button").forEach(item => item.classList.remove("active"));
    document.querySelectorAll(".view").forEach(item => item.classList.remove("active"));
    button.classList.add("active");
    document.getElementById(button.dataset.view).classList.add("active");
    document.querySelector(".sidebar").classList.remove("open");
  });
});

const sidebar = document.querySelector(".sidebar");
document.querySelector(".mobile-menu")?.addEventListener("click", () => sidebar.classList.toggle("open"));

async function api(path, options) {
  const headers = new Headers(options?.headers || {});
  if (session?.access_token) headers.set("Authorization", `Bearer ${session.access_token}`);
  const response = await fetch(path, { ...options, headers });
  const body = await response.json().catch(() => ({ error: "Ungültige Serverantwort." }));
  if (!response.ok) throw new Error(body.error || `Fehler ${response.status}`);
  return body;
}

fetch("/health").then(r => r.json()).then(status => {
  const label = status.aiConfigured
    ? "KI verbunden"
    : "Offline-Modus";
  document.getElementById("aiStatus").textContent = label;
  document.getElementById("statusDot").classList.toggle("online", status.aiConfigured);
}).catch(() => {
  document.getElementById("aiStatus").textContent = "Server nicht erreichbar";
});

function escapeHtml(value) {
  const element = document.createElement("div");
  element.textContent = String(value);
  return element.innerHTML;
}

function renderInlineMarkdown(value) {
  let html = escapeHtml(value);
  html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return html;
}

function isTableRow(line) {
  return line.includes("|") && line.trim().split("|").length >= 3;
}

function renderMarkdown(value) {
  const lines = String(value).replace(/\r/g, "").split("\n");
  const output = [];
  let i = 0;
  let paragraph = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    output.push(`<p>${paragraph.map(renderInlineMarkdown).join("<br>")}</p>`);
    paragraph = [];
  };

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      flushParagraph();
      i++;
      continue;
    }
    if (/^```/.test(line)) {
      flushParagraph();
      i++;
      const code = [];
      while (i < lines.length && !/^```/.test(lines[i].trim())) code.push(lines[i]);
      i++;
      output.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }
    if (/^#{1,3}\s/.test(line)) {
      flushParagraph();
      const level = line.match(/^#+/)[0].length;
      output.push(`<h${level}>${renderInlineMarkdown(line.replace(/^#{1,3}\s*/, ""))}</h${level}>`);
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      flushParagraph();
      const quote = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quote.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      output.push(`<blockquote>${quote.map(renderInlineMarkdown).join("<br>")}</blockquote>`);
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      flushParagraph();
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(`<li>${renderInlineMarkdown(lines[i].trim().replace(/^[-*]\s+/, ""))}</li>`);
        i++;
      }
      output.push(`<ul>${items.join("")}</ul>`);
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      flushParagraph();
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(`<li>${renderInlineMarkdown(lines[i].trim().replace(/^\d+\.\s+/, ""))}</li>`);
        i++;
      }
      output.push(`<ol>${items.join("")}</ol>`);
      continue;
    }
    if (isTableRow(line) && i + 1 < lines.length && /^\s*\|?\s*:?-+:?\s*\|/.test(lines[i + 1].trim())) {
      flushParagraph();
      const split = row => row.split("|").map(cell => cell.trim()).filter((cell, index, cells) =>
        !((index === 0 || index === cells.length - 1) && cell === "")
      );
      const headers = split(line);
      i += 2;
      const rows = [];
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(split(lines[i]));
        i++;
      }
      output.push(`<table><thead><tr>${headers.map(cell => `<th>${renderInlineMarkdown(cell)}</th>`).join("")}</tr></thead><tbody>${rows.map(row =>
        `<tr>${row.map(cell => `<td>${renderInlineMarkdown(cell)}</td>`).join("")}</tr>`
      ).join("")}</tbody></table>`);
      continue;
    }
    paragraph.push(line);
    i++;
  }
  flushParagraph();
  return output.join("");
}

function addMessage(text, fromUser) {
  const element = document.createElement("div");
  element.className = `message ${fromUser ? "user" : "assistant"}`;
  if (fromUser) {
    element.textContent = text;
  } else {
    element.classList.add("markdown");
    element.innerHTML = renderMarkdown(text);
  }
  document.getElementById("messages").appendChild(element);
  element.scrollIntoView({ block: "end" });
}

document.getElementById("chatForm").addEventListener("submit", async event => {
  event.preventDefault();
  const input = document.getElementById("chatInput");
  const message = input.value.trim();
  if (!message) return;
  input.value = "";
  input.style.height = "auto";
  addMessage(message, true);
  history.push({ role: "user", content: message });
  const button = event.currentTarget.querySelector("button");
  button.disabled = true;
  try {
    const result = await api("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, history: history.slice(-10) })
    });
    addMessage(result.reply, false);
    history.push({ role: "assistant", content: result.reply });
  } catch (error) {
    addMessage(error.message, false);
  } finally {
    button.disabled = false;
  }
});

const chatInput = document.getElementById("chatInput");
chatInput.addEventListener("input", () => {
  chatInput.style.height = "auto";
  chatInput.style.height = `${Math.min(chatInput.scrollHeight, 180)}px`;
});
chatInput.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    document.getElementById("chatForm").requestSubmit();
  }
});

const notesPhotoInput = document.querySelector('#examForm [name="notesPhotos"]');
notesPhotoInput?.addEventListener("change", () => {
  const preview = document.getElementById("notesPhotoPreview");
  preview.replaceChildren();
  [...notesPhotoInput.files].forEach(file => {
    const item = document.createElement("div");
    item.className = "photo-preview-item";
    const url = URL.createObjectURL(file);
    item.innerHTML = `<img alt="Mitschriften-Foto"><span>${escapeHtml(file.name)}</span>`;
    item.querySelector("img").src = url;
    item.querySelector("img").addEventListener("load", () => URL.revokeObjectURL(url), { once: true });
    preview.appendChild(item);
  });
});

document.getElementById("planForm").addEventListener("submit", async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  data.deadlineDays = Number(data.deadlineDays);
  data.minutesPerDay = Number(data.minutesPerDay);
  const container = document.getElementById("planResult");
  container.textContent = "Erstelle Plan…";
  try {
    const result = await api("/api/learning-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
    container.innerHTML = "";
    result.sessions.forEach(session => {
      const card = document.createElement("div");
      card.className = "card";
      const heading = document.createElement("strong");
      heading.textContent = `Tag ${session.day} · ${session.minutes} Min.`;
      card.append(heading, document.createElement("br"), document.createTextNode(`${session.phase}\n${session.task}`));
      container.appendChild(card);
    });
  } catch (error) {
    container.textContent = error.message;
  }
});

let examTimer = null;

async function submitExam(manual) {
  const sheet = document.querySelector(".exam-sheet");
  if (!sheet) return;
  const answers = {};
  sheet.querySelectorAll("[data-answer]").forEach(field => {
    const index = field.dataset.answer;
    if (field.type === "radio" && !field.checked) return;
    const value = field.type === "radio" ? field.value : field.value;
    answers[index] = answers[index] ? `${answers[index]} | ${value}` : value;
  });
  const submitButton = document.getElementById("submitExam");
  if (submitButton) submitButton.disabled = true;
  try {
    const result = await api("/api/exam/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ examId: sheet.dataset.examId, answers })
    });
    await awardActivity("exam_completed", `exam:${sheet.dataset.examId}`);
    let output = document.getElementById("examSubmission");
    if (!output) {
      output = document.createElement("div");
      output.id = "examSubmission";
      output.className = "exam-submission";
      sheet.appendChild(output);
    }
    const showExplanations = localStorage.getItem("sigmaShowExplanations") !== "false";
    const details = showExplanations && Array.isArray(result.results)
      ? `<div class="exam-result-details">${result.results.map(item => {
          const status = item.correct === true
            ? '<span class="result-status correct">Richtig</span>'
            : item.correct === false
              ? '<span class="result-status incorrect">Falsch / Fehlerstelle</span>'
              : '<span class="result-status review">Manuell prüfen</span>';
          const solution = item.expected ? `<p><b>Lösung:</b> ${escapeHtml(item.expected)}</p>` : "";
          const feedback = item.feedback ? `<p>${escapeHtml(item.feedback)}</p>` : "";
          return `<section class="exam-result-item">${status}<h3>Aufgabe ${item.index}</h3><p><b>Deine Antwort:</b> ${escapeHtml(item.answer || "Keine Antwort")}</p>${solution}${feedback}</section>`;
        }).join("")}</div>`
      : "";
    output.innerHTML = `<strong>${manual ? "Abgabe gespeichert" : "Zeit abgelaufen – Arbeit automatisch abgegeben"}</strong><p>${escapeHtml(result.feedback)}</p>${result.objectiveTotal ? `<p>Objektive Punkte: ${result.objectivePoints} / ${result.objectiveTotal}</p>` : ""}${details}`;
  } catch (error) {
    const output = document.getElementById("examSubmission") || document.createElement("div");
    output.className = "exam-submission";
    output.textContent = error.message;
    sheet.appendChild(output);
  }
}

function renderExamSheet(exam, subject, topic) {
  const container = document.getElementById("examResult");
  if (examTimer) clearInterval(examTimer);
  const sheet = document.createElement("article");
  sheet.className = `exam-sheet${settings.compact ? " compact" : ""}`;
  sheet.dataset.examId = exam.examId || "";

  const title = exam.title || exam.kind || "Prüfung";
  const instructions = exam.instructions || "Bearbeite die Aufgaben vollständig. Gib nachvollziehbare Antworten an.";
  const tasks = Array.isArray(exam.tasks) ? exam.tasks : [];
  const durationSeconds = (Number(exam.durationMinutes) || 30) * 60;
  container.innerHTML = `
    <div class="exam-controls">
      <div class="exam-timer" aria-live="polite"><span>Restzeit</span><strong id="examTimer">${String(Math.floor(durationSeconds / 60)).padStart(2, "0")}:00</strong></div>
      <div class="exam-actions">
        <button type="button" id="printExam" class="secondary-button">Übung drucken</button>
        <button type="button" id="submitExam" class="primary-button">Arbeit abgeben</button>
      </div>
    </div>
  `;
  container.appendChild(sheet);
  sheet.innerHTML = `
    <header class="exam-sheet-header">
      <div>
        <h1>${escapeHtml(title)}</h1>
        <p>${escapeHtml(instructions)}</p>
      </div>
      <div class="exam-meta">
        <span><b>Fach</b><b>${escapeHtml(subject)}</b></span>
        <span><b>Thema</b><b>${escapeHtml(topic)}</b></span>
        <span><b>Datum</b><b>____.__.__</b></span>
        <span><b>Zeit</b><b>${escapeHtml(exam.durationMinutes || "")} Min.</b></span>
      </div>
    </header>
    <div class="exam-student-fields">
      <span>Name: __________________________</span>
      <span>Klasse: ____________</span>
    </div>
  `;

  tasks.forEach((task, index) => {
    const taskElement = document.createElement("section");
    taskElement.className = "exam-task";
    const taskType = String(task.type || "").toLowerCase();
    const options = Array.isArray(task.options) ? task.options : [];
    let answer;
    if (taskType.includes("matching") && Array.isArray(task.pairs)) {
      answer = `<div class="exam-matching">${task.pairs.map((pair, pairIndex) => {
        const left = Array.isArray(pair) ? pair[0] : pair.left;
        const right = Array.isArray(pair) ? pair[1] : pair.right;
        return `<label class="exam-match-row"><span>${pairIndex + 1}. ${escapeHtml(String(left ?? ""))}</span><input data-answer="${index}" aria-label="Zuordnung für ${escapeHtml(String(left ?? ""))}"><span>${escapeHtml(String(right ?? ""))}</span></label>`;
      }).join("")}</div>`;
    } else if (taskType.includes("multiple") || taskType.includes("choice") || taskType.includes("true-false") || options.length) {
      answer = `<div class="exam-options">${options.map((option, optionIndex) =>
        `<label class="exam-option"><input type="radio" name="answer-${index}" value="${String.fromCharCode(65 + optionIndex)}" data-answer="${index}"><span>${String.fromCharCode(65 + optionIndex)}) ${escapeHtml(String(option))}</span></label>`
      ).join("")}</div>`;
    } else if (taskType.includes("fill") || taskType.includes("short")) {
      answer = `<label class="exam-short-answer"><span>Antwort:</span><input data-answer="${index}" autocomplete="off"></label>`;
    } else if (taskType.includes("calculation")) {
      answer = `<label class="exam-calculation"><span>Rechenweg und Ergebnis:</span><textarea data-answer="${index}" rows="5"></textarea></label>`;
    } else if (taskType.includes("essay")) {
      answer = `<textarea class="exam-essay" data-answer="${index}" rows="8" aria-label="Antwort"></textarea>`;
    } else {
      answer = `<textarea class="exam-open-answer" data-answer="${index}" rows="5" aria-label="Antwort"></textarea>`;
    }
    taskElement.innerHTML = `
      <div class="exam-task-number">${index + 1}</div>
      <div>
        <div class="exam-task-prompt">${escapeHtml(String(task.prompt || ""))}</div>
        ${answer}
      </div>
      <div class="exam-task-points">${Number(task.points) || 0} P.</div>
    `;
    sheet.appendChild(taskElement);
  });
  let remaining = durationSeconds;
  const timer = document.getElementById("examTimer");
  const submitButton = document.getElementById("submitExam");
  examTimer = setInterval(() => {
    remaining -= 1;
    const minutes = Math.floor(Math.max(0, remaining) / 60);
    const seconds = Math.max(0, remaining) % 60;
    timer.textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    if (remaining <= 0) {
      clearInterval(examTimer);
      sheet.querySelectorAll("input, textarea").forEach(field => field.disabled = true);
      submitButton.disabled = true;
      submitExam(false);
    }
  }, 1000);
  document.getElementById("printExam").addEventListener("click", () => window.print());
  submitButton.addEventListener("click", () => submitExam(true));
}

document.getElementById("examForm").addEventListener("submit", async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  data.durationMinutes = Number(data.durationMinutes);
  const photoFiles = document.querySelector('#examForm [name="notesPhotos"]')?.files;
  if (photoFiles?.length) {
    data.notePhotos = `${photoFiles.length} Mitschriften-Foto${photoFiles.length === 1 ? "" : "s"} ausgewählt.`;
  }
  const output = document.getElementById("examResult");
  output.innerHTML = '<div class="result">Prüfung wird erstellt…</div>';
  try {
    const result = await api("/api/exam", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
    renderExamSheet({ ...result, durationMinutes: data.durationMinutes }, data.subject, data.topic);
  } catch (error) {
    output.innerHTML = `<div class="result">${escapeHtml(error.message)}</div>`;
  }
});
