const history = [];
let session = null;
let authMode = "login";

const authGate = document.getElementById("authGate");
const authForm = document.getElementById("authForm");
const authTitle = document.getElementById("authTitle");
const authDescription = document.getElementById("authDescription");
const authSubmit = document.getElementById("authSubmit");
const authModeButton = document.getElementById("authMode");
const inviteField = document.getElementById("inviteField");
const authError = document.getElementById("authError");

function showAuth(mode) {
  authMode = mode;
  const signup = mode === "signup";
  authTitle.textContent = signup ? "Einladung einlösen" : "Anmelden";
  authDescription.textContent = signup
    ? "Registriere dich mit einem noch gültigen 30-Minuten-Code."
    : "Melde dich mit deinem privaten Account an.";
  authSubmit.textContent = signup ? "Registrieren" : "Anmelden";
  authModeButton.textContent = signup
    ? "Ich habe bereits einen Account"
    : "Noch keinen Account? Einladung einlösen";
  inviteField.classList.toggle("hidden", !signup);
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
      password: document.getElementById("authPassword").value,
      inviteCode: document.getElementById("inviteCode").value.trim()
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

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}

const settings = {
  language: localStorage.getItem("sigmaLanguage") || "de",
  theme: localStorage.getItem("sigmaTheme") || "dark",
  compact: localStorage.getItem("sigmaCompact") === "true"
};

function applySettings() {
  document.documentElement.lang = settings.language;
  document.body.classList.remove("theme-midnight", "theme-light");
  if (settings.theme !== "dark") document.body.classList.add(`theme-${settings.theme}`);
  document.getElementById("languageSetting").value = settings.language;
  document.getElementById("compactSetting").checked = settings.compact;
  document.querySelectorAll("#themeSetting button").forEach(button => {
    button.classList.toggle("active", button.dataset.theme === settings.theme);
  });
  const navLabels = settings.language === "en"
    ? ["New chat", "Study plan", "Exams", "Settings"]
    : ["Neue Unterhaltung", "Lernplan", "Prüfungen", "Einstellungen"];
  document.querySelectorAll(".nav-button").forEach((button, index) => {
    const textNode = [...button.childNodes].find(node =>
      node.nodeType === Node.TEXT_NODE && node.textContent.trim()
    );
    if (textNode) textNode.textContent = ` ${navLabels[index]} `;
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
applySettings();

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

function addMessage(text, fromUser) {
  const element = document.createElement("div");
  element.className = `message ${fromUser ? "user" : "assistant"}`;
  element.textContent = text;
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

function renderExamSheet(exam, subject, topic) {
  const container = document.getElementById("examResult");
  const sheet = document.createElement("article");
  sheet.className = `exam-sheet${settings.compact ? " compact" : ""}`;

  const title = exam.title || exam.kind || "Prüfung";
  const instructions = exam.instructions || "Bearbeite die Aufgaben vollständig. Gib nachvollziehbare Antworten an.";
  const tasks = Array.isArray(exam.tasks) ? exam.tasks : [];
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
    let answer = '<div class="exam-answer-lines" aria-label="Antwortbereich"></div>';
    const options = Array.isArray(task.options) ? task.options : [];
    if (taskType.includes("multiple") || taskType.includes("choice") || options.length) {
      answer = `<div class="exam-options">${options.map((option, optionIndex) =>
        `<div class="exam-option"><i></i><span>${String.fromCharCode(65 + optionIndex)}) ${escapeHtml(String(option))}</span></div>`
      ).join("")}</div>`;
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
  container.replaceChildren(sheet);
}

function escapeHtml(value) {
  const element = document.createElement("div");
  element.textContent = String(value);
  return element.innerHTML;
}

document.getElementById("examForm").addEventListener("submit", async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  data.durationMinutes = Number(data.durationMinutes);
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
