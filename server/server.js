import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

dotenv.config();

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "public");

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(express.static(publicDir));

const apiKey = process.env.AI_API_KEY?.trim();
const apiBaseUrl = (process.env.AI_API_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
const model = process.env.AI_MODEL || "gpt-4o-mini";
const supabaseUrl = (process.env.SUPABASE_URL || "https://nxotggneplpuarorljcg.supabase.co").replace(/\/$/, "");
const supabaseKey = (process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_e2unQMPAcaC9NNSgsQj43Q_Uh2JAHpY").trim();
const createdExams = new Map();
const inviteAdminSecret = process.env.INVITE_ADMIN_SECRET?.trim();
function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function supabaseHeaders(accessToken) {
  return {
    apikey: supabaseKey,
    Authorization: `Bearer ${accessToken || supabaseKey}`,
    "Content-Type": "application/json"
  };
}

async function requireSupabaseAuth(req, res, next) {
  const authorization = req.get("authorization") || "";
  const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!accessToken) {
    res.status(401).json({ error: "Bitte anmelden." });
    return;
  }
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: supabaseHeaders(accessToken) });
    const user = await response.json();
    if (!response.ok || !user?.email) {
      res.status(401).json({ error: "Anmeldung ungültig oder abgelaufen." });
      return;
    }
    req.authUser = user;
    req.accessToken = accessToken;
    next();
  } catch {
    res.status(502).json({ error: "Anmeldung konnte nicht geprüft werden." });
  }
}

app.get("/api/preferences", requireSupabaseAuth, async (req, res) => {
  try {
    const response = await fetch(
      `${supabaseUrl}/rest/v1/user_preferences?user_id=eq.${encodeURIComponent(req.authUser.id)}&select=*`,
      { headers: supabaseHeaders(req.accessToken) }
    );
    const rows = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: rows.message || "Einstellungen konnten nicht geladen werden." });
    res.json({ preferences: rows[0] || null });
  } catch {
    res.status(502).json({ error: "Einstellungen konnten nicht geladen werden." });
  }
});

app.put("/api/preferences", requireSupabaseAuth, async (req, res) => {
  const allowed = [
    "answer_length", "explanation_level", "examples_ratio", "adaptive_difficulty",
    "grade", "state", "subjects", "reminders", "notifications", "gamification"
  ];
  const preferences = { user_id: req.authUser.id };
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(req.body || {}, key)) preferences[key] = req.body[key];
  }
  preferences.updated_at = new Date().toISOString();
  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/user_preferences`, {
      method: "POST",
      headers: { ...supabaseHeaders(req.accessToken), Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify(preferences)
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.message || "Einstellungen konnten nicht gespeichert werden." });
    res.json({ preferences: Array.isArray(data) ? data[0] : data });
  } catch {
    res.status(502).json({ error: "Einstellungen konnten nicht gespeichert werden." });
  }
});

app.get("/api/rewards", requireSupabaseAuth, async (req, res) => {
  try {
    const [rewardResponse, eventResponse] = await Promise.all([
      fetch(`${supabaseUrl}/rest/v1/user_rewards?user_id=eq.${encodeURIComponent(req.authUser.id)}&select=*`, {
        headers: supabaseHeaders(req.accessToken)
      }),
      fetch(`${supabaseUrl}/rest/v1/reward_events?user_id=eq.${encodeURIComponent(req.authUser.id)}&select=activity,xp,created_at&order=created_at.desc&limit=10`, {
        headers: supabaseHeaders(req.accessToken)
      })
    ]);
    const rewards = await rewardResponse.json();
    const events = await eventResponse.json();
    if (!rewardResponse.ok) return res.status(rewardResponse.status).json({ error: rewards.message || "Belohnungen konnten nicht geladen werden." });
    if (!eventResponse.ok) return res.status(eventResponse.status).json({ error: events.message || "Belohnungen konnten nicht geladen werden." });
    res.json({ rewards: rewards[0] || { xp: 0, level: 1, current_streak: 0, longest_streak: 0 }, recent: events });
  } catch {
    res.status(502).json({ error: "Belohnungen konnten nicht geladen werden." });
  }
});

app.post("/api/rewards/activity", requireSupabaseAuth, async (req, res) => {
  const activity = req.body?.activity;
  const idempotencyKey = req.body?.idempotencyKey;
  if (!activity || !idempotencyKey) return res.status(400).json({ error: "Aktivität und idempotencyKey sind erforderlich." });
  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/apply_reward`, {
      method: "POST",
      headers: { ...supabaseHeaders(req.accessToken), Prefer: "return=representation" },
      body: JSON.stringify({ p_activity: activity, p_idempotency_key: idempotencyKey })
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.message || "Belohnung konnte nicht verbucht werden." });
    res.json({ reward: Array.isArray(data) ? data[0] : data });
  } catch {
    res.status(502).json({ error: "Belohnung konnte nicht verbucht werden." });
  }
});

app.post("/api/auth/signup", async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const password = req.body?.password;
  if (!email || typeof password !== "string" || password.length < 8) {
    return res.status(400).json({ error: "Gültige E-Mail und mindestens 8 Zeichen Passwort erforderlich." });
  }
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/signup`, {
      method: "POST",
      headers: supabaseHeaders(),
      body: JSON.stringify({ email, password })
    });
    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data.msg || data.error_description || data.message || "Registrierung fehlgeschlagen."
      });
    }
    res.json({ session: data.session, confirmationRequired: !data.session });
  } catch {
    res.status(502).json({ error: "Supabase ist momentan nicht erreichbar." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const password = req.body?.password;
  if (!email || typeof password !== "string") return res.status(400).json({ error: "E-Mail und Passwort erforderlich." });
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: supabaseHeaders(),
      body: JSON.stringify({ email, password })
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.error_description || data.msg || "Anmeldung fehlgeschlagen." });
    res.json({ session: data });
  } catch {
    res.status(502).json({ error: "Supabase ist momentan nicht erreichbar." });
  }
});

app.get("/health", (_req, res) => {
  res.json({ ok: true, app: "Sigma AI Server", aiConfigured: Boolean(apiKey), offlineMode: true });
});

function createOfflineReply(message, subject, topic) {
  const context = subject || topic
    ? `Für ${[subject, topic].filter(Boolean).join(" – ")}`
    : "Für dein Thema";
  return `${context} können wir so vorgehen:\n\n1. Formuliere in einem Satz, was du bereits verstanden hast.\n2. Nenne die Stelle oder Aufgabe, an der du festhängst.\n3. Teile mir eine konkrete Frage oder eine Aufgabe mit dem vollständigen Wortlaut mit.\n\nIch arbeite dann zunächst mit dir die Grundlagen und einen Lösungsschritt heraus. Ohne externes KI-Modell kann ich keine verlässliche Fachantwort garantieren; bei Prüfungsinhalten solltest du sie mit deinem Unterrichtsmaterial prüfen.`;
}

function createOfflineExam(subject, topic, kind, durationMinutes) {
  return {
    title: `${kind}: ${topic}`,
    instructions: `Bearbeite die Aufgaben in ${durationMinutes} Minuten. Gib alle Lösungen nachvollziehbar an. Offline-Modus: Diese Aufgaben sind automatisch generiert und sollten vor Verwendung fachlich geprüft werden.`,
    tasks: [
      { prompt: `Welche zwei zentralen Aussagen kennzeichnest du aus dem Thema „${topic}“ in ${subject}?`, points: 4, type: "short-answer" },
      { prompt: `Ordne zwei passende Begriffe oder Zusammenhänge aus „${topic}“ einander zu.`, points: 4, type: "matching", pairs: ["Begriff – passende Erklärung", "Beispiel – passender Zusammenhang"] },
      { prompt: `Welche Aussage zu „${topic}“ ist richtig?`, points: 3, type: "multiple-choice", options: ["Aussage A", "Aussage B", "Aussage C", "Aussage D"] },
      { prompt: `Ergänze die fehlenden Inhalte zu „${topic}“: ____ beschreibt einen wesentlichen Zusammenhang.`, points: 3, type: "fill-in-the-blank" },
      { prompt: `Bearbeite eine kurze Anwendung oder Rechen-/Transferaufgabe zu „${topic}“ mit vollständigem Lösungsweg.`, points: 6, type: "calculation" }
    ],
    offlineMode: true
  };
}

async function callCompatibleApi(messages) {
  if (!apiKey) {
    const error = new Error("KI noch nicht eingerichtet.");
    error.statusCode = 503;
    throw error;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  let response;
  try {
    response = await fetch(`${apiBaseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({ model, messages, temperature: 0.4 }),
      signal: controller.signal
    });
  } catch (error) {
    if (error.name === "AbortError") {
      const timeoutError = new Error("Der KI-Anbieter hat zu lange gebraucht.");
      timeoutError.statusCode = 504;
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  const body = await response.text();
  let parsed;
  try {
    parsed = body ? JSON.parse(body) : {};
  } catch {
    parsed = { error: { message: body || "Ungültige Antwort des KI-Anbieters." } };
  }

  if (!response.ok) {
    const error = new Error(parsed.error?.message || `KI-Anbieter antwortete mit ${response.status}.`);
    error.statusCode = 502;
    throw error;
  }

  const reply = parsed.choices?.[0]?.message?.content?.trim();
  if (!reply) {
    const error = new Error("Der KI-Anbieter hat keine Antwort geliefert.");
    error.statusCode = 502;
    throw error;
  }
  return reply;
}

app.post("/api/chat", requireSupabaseAuth, async (req, res) => {
  const { message, subject, topic, history = [] } = req.body ?? {};
  if (typeof message !== "string" || !message.trim()) {
    return res.status(400).json({ error: "Bitte eine Nachricht senden." });
  }

  const recentHistory = Array.isArray(history)
    ? history.filter(item => item && typeof item.role === "string" && typeof item.content === "string").slice(-10)
    : [];
  let preferences = null;
  try {
    const prefResponse = await fetch(
      `${supabaseUrl}/rest/v1/user_preferences?user_id=eq.${encodeURIComponent(req.authUser.id)}&select=*`,
      { headers: supabaseHeaders(req.accessToken) }
    );
    const prefRows = await prefResponse.json();
    preferences = Array.isArray(prefRows) ? prefRows[0] || null : null;
  } catch {
    preferences = null;
  }
  const answerLength = preferences?.answer_length === "short"
    ? "Antworte kurz und prägnant."
    : preferences?.answer_length === "long"
      ? "Antworte ausführlich und strukturiert."
      : "Antworte in normaler Länge.";
  const explanationLevel = preferences?.explanation_level === "basic"
    ? "Erkläre grundlegend und vereinfacht."
    : preferences?.explanation_level === "advanced"
      ? "Erkläre vertieft und präzise."
      : "Erkläre auf Standardniveau.";
  const examplesRatio = preferences?.examples_ratio === "examples"
    ? "Nutze mehrere passende Beispiele."
    : preferences?.examples_ratio === "theory"
      ? "Lege einen stärkeren Schwerpunkt auf Theorie und Prinzipien."
      : "Nutze Theorie und Beispiele ausgewogen.";
  const systemPrompt =
    "Du bist Sigma AI, ein persönlicher Lernassistent für Schüler. " +
    "Erkläre verständlich, in Altersgruppe und Fach passend. " +
    "Arbeite Aufgaben Schritt für Schritt und offenlege Annahmen. " +
    "Wenn Informationen fehlen, stelle gezielte Rückfragen. " +
    "Nicht erfinden und Unsicherheit benennen. " +
    `${answerLength} ${explanationLevel} ${examplesRatio}`;

  try {
    const context = subject || topic
      ? `Lernkontext: Fach=${subject || "nicht angegeben"}, Thema=${topic || "nicht angegeben"}.`
      : "Lernkontext: nicht angegeben.";
    const reply = apiKey
      ? await callCompatibleApi([
          { role: "system", content: systemPrompt },
          ...recentHistory,
          { role: "user", content: `${context}\n\n${message.trim()}` }
        ])
      : createOfflineReply(message, subject, topic);
    res.json({ reply });
  } catch (error) {
    res.status(error.statusCode || 500).json({ error: error.message || "Unbekannter Serverfehler." });
  }
});

app.post("/api/learning-plan", requireSupabaseAuth, (req, res) => {
  const { goal, deadlineDays, minutesPerDay = 45 } = req.body ?? {};
  if (typeof goal !== "string" || !goal.trim()) {
    return res.status(400).json({ error: "Bitte ein Lernziel angeben." });
  }
  const days = Number(deadlineDays);
  if (!Number.isInteger(days) || days < 1 || days > 365) {
    return res.status(400).json({ error: "deadlineDays muss eine ganze Zahl von 1 bis 365 sein." });
  }
  const dailyMinutes = Number(minutesPerDay);
  if (!Number.isFinite(dailyMinutes) || dailyMinutes < 10 || dailyMinutes > 300) {
    return res.status(400).json({ error: "minutesPerDay muss zwischen 10 und 300 liegen." });
  }

  const sessions = Array.from({ length: days }, (_, index) => {
    const phase = index < Math.ceil(days * 0.55)
      ? "Aufbau"
      : index < Math.ceil(days * 0.85) ? "Übung" : "Wiederholung";
    return {
      day: index + 1,
      minutes: dailyMinutes,
      phase,
      task: index === days - 1
        ? "Abschlusstest und Fehleranalyse"
        : `${phase}: ${goal.trim()}`
    };
  });
  res.json({ goal: goal.trim(), deadlineDays: days, sessions });
});

app.post("/api/exam", requireSupabaseAuth, async (req, res) => {
  const { subject, topic, grade = "", difficulty = "standard", kind = "Kurzer Wissenstest", durationMinutes = 30, notes = "", notePhotos = "" } = req.body ?? {};
  if (typeof subject !== "string" || typeof topic !== "string" || !subject.trim() || !topic.trim()) {
    return res.status(400).json({ error: "Fach und Thema sind erforderlich." });
  }
  if (!grade) return res.status(400).json({ error: "Klassenstufe ist erforderlich." });
  const minutes = Number(durationMinutes) || 30;
  if (!apiKey) {
    const exam = createOfflineExam(subject.trim(), topic.trim(), kind, minutes);
    const examId = randomUUID();
    createdExams.set(examId, { ...exam, durationMinutes: minutes });
    const { tasks = [], ...metadata } = exam;
    return res.json({ examId, ...metadata, durationMinutes: minutes, tasks: tasks.map(({ answerKey, ...task }) => task) });
  }

  const prompt =
    `Erstelle eine prüfbare ${kind}-Aufgabe für Fach "${subject.trim()}", Thema "${topic.trim()}", für "${grade}" und Schwierigkeit "${difficulty}". ` +
    `Passe Sprache, Umfang, Vokabular und kognitive Anforderungen altersgerecht an diese Klassenstufe an. ` +
    `Hinweis zu Mitschriften-Fotos: ${notePhotos ? String(notePhotos).slice(0, 300) : "keine Fotos angegeben"}; Fotos werden in dieser Anfrage noch nicht als Bilddaten/OCR übertragen. ` +
    `Zeitlimit ${minutes} Minuten. ${notes ? `Berücksichtige diese Aufzeichnungen/Stichpunkte: ${String(notes).slice(0, 1500)}.` : ""} ` +
    `Passe die Aufgabenanzahl und Gesamtpunkte grob an das Zeitlimit an: ` +
    `kurz 15-20 Minuten 4-6 Aufgaben, mittel 30-45 Minuten 6-10 Aufgaben, länger 60+ Minuten 10-14 Aufgaben. ` +
    `Nutze abwechslungsreiche Aufgabentypen, fachlich passend: multiple-choice, true-false, short-answer, fill-in-the-blank, matching, calculation oder essay. ` +
    `Bei Mathematik/Naturwissenschaften müssen reale Rechen- oder Lösungsaufgaben enthalten sein; bei Deutsch/Sprache sollen neben Aufsatzanteilen auch Grammatik, Wortwahl, Textanalyse, Zuordnung oder Lückentexte vorkommen. ` +
    `Passe Leistungskontrollen (kurz/eingegrenzt), Lernkontrollen (gemischt/lernorientiert) und Klassenarbeiten/Prüfungen (umfangreich/zeitlich gegliedert) an die gewählte Art an. ` +
    `Bei Prüfungsvorlagen sollen Aufgaben klar nummeriert und Punkte realistisch sein. ` +
    `Antworte ausschließlich als gültiges JSON mit den Schlüssel "title", "instructions", "durationMinutes", "tasks". ` +
    `Jeder task enthält "prompt", "points", "type", "answerKey" und, je nach Typ, "options", "pairs" oder "items". ` +
    `multiple-choice benötigt options (4 Einträge). true-false benötigt eine Aussage und options ["Wahr","Falsch"]. matching benötigt pairs als Array aus [links, rechts]. ` +
    `answerKey enthält die richtige Lösung bzw. Leitpunkte. Gib answerKey nicht in der sichtbaren Aufgabenansicht aus.`;
  try {
    const reply = await callCompatibleApi([
      { role: "system", content: "Du erzeugst strukturierte Schulprüfungen als gültiges JSON." },
      { role: "user", content: prompt }
    ]);
    const parsed = JSON.parse(reply.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim());
    const examId = randomUUID();
    createdExams.set(examId, { ...parsed, durationMinutes: minutes });
    const { tasks = [], ...metadata } = parsed;
    res.json({ examId, ...metadata, durationMinutes: minutes, tasks: tasks.map(({ answerKey, ...task }) => task) });
  } catch (error) {
    res.status(error.statusCode || (error instanceof SyntaxError ? 502 : 500)).json({
      error: error instanceof SyntaxError ? "Der KI-Anbieter lieferte kein gültiges Prüfungs-JSON." : error.message
    });
  }
});

app.post("/api/exam/submit", requireSupabaseAuth, async (req, res) => {
  const { examId, answers = {} } = req.body ?? {};
  const exam = createdExams.get(examId);
  if (!exam) return res.status(404).json({ error: "Prüfung nicht gefunden oder Server neu gestartet." });
  const tasks = Array.isArray(exam.tasks) ? exam.tasks : [];
  const results = tasks.map((task, index) => {
    const answer = String(answers[index] ?? "").trim();
    const type = String(task.type || "").toLowerCase();
    const key = task.answerKey;
    const expected = typeof key === "string" ? key : key?.answer;
    let correct = null;
    if (type.includes("multiple") || type.includes("choice") || type.includes("true-false")) {
      correct = Boolean(expected) && answer.toLowerCase() === String(expected).trim().toLowerCase();
    } else if (typeof key === "string" && key.trim()) {
      correct = answer.toLowerCase().includes(key.trim().toLowerCase());
    }
    return { index: index + 1, prompt: task.prompt, answer, correct, expected: expected ? String(expected) : null, points: Number(task.points) || 0 };
  });
  if (apiKey) {
    const openTasks = tasks.map((task, index) => ({
      index: index + 1,
      prompt: task.prompt,
      answerKey: task.answerKey,
      answer: String(answers[index] ?? "").trim(),
      points: Number(task.points) || 0
    })).filter(task => {
      const type = String(tasks[task.index - 1]?.type || "").toLowerCase();
      return !type.includes("multiple") && !type.includes("choice") && !type.includes("true-false");
    });
    if (openTasks.length) {
      try {
        const gradingReply = await callCompatibleApi([
          { role: "system", content: "Du bewertest Schülerantworten sachlich, knapp und fair. Antworte ausschließlich als gültiges JSON mit einem Array unter dem Schlüssel \"grades\". Jedes Element enthält \"index\", \"pointsAwarded\", \"feedback\"." },
          { role: "user", content: JSON.stringify({ tasks: openTasks }) }
        ]);
        const grading = JSON.parse(gradingReply.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim());
        const grades = Array.isArray(grading.grades) ? grading.grades : [];
        for (const grade of grades) {
          const result = results.find(item => item.index === Number(grade.index));
          if (result) {
            result.pointsAwarded = Math.min(result.points, Math.max(0, Number(grade.pointsAwarded) || 0));
            result.feedback = String(grade.feedback || "");
          }
        }
      } catch {
        // Offene Aufgaben bleiben bei einem Bewertungsfehler zur manuellen Prüfung markiert.
      }
    }
  }
  const objectivePoints = results.filter(result => result.correct === true).reduce((sum, result) => sum + result.points, 0);
  const openPoints = results.reduce((sum, result) => sum + (Number.isFinite(result.pointsAwarded) ? result.pointsAwarded : 0), 0);
  const objectiveTotal = results.filter(result => result.correct !== null).reduce((sum, result) => sum + result.points, 0);
  res.json({
    submitted: true,
    objectivePoints: objectivePoints + openPoints,
    objectiveTotal,
    results,
    feedback: objectiveTotal
      ? "Objektive Aufgaben wurden ausgewertet. Offene Aufgaben benötigen eine fachliche Prüfung."
      : "Offene Aufgaben wurden abgegeben und benötigen eine fachliche Prüfung."
  });
});

app.get("*", (_req, res) => res.sendFile(path.join(publicDir, "index.html")));

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`Sigma AI Server läuft auf http://localhost:${port}`));
