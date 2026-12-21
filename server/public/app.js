const history = [];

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
  const response = await fetch(path, options);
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

document.getElementById("examForm").addEventListener("submit", async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  data.durationMinutes = Number(data.durationMinutes);
  const output = document.getElementById("examResult");
  output.textContent = "Prüfung wird erstellt…";
  try {
    const result = await api("/api/exam", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
    output.textContent = JSON.stringify(result, null, 2);
  } catch (error) {
    output.textContent = error.message;
  }
});
