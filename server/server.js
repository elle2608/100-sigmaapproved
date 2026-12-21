import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";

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
const inviteAdminSecret = process.env.INVITE_ADMIN_SECRET?.trim();
const inviteCodes = new Map();
const invitedEmails = new Set(
  (process.env.INVITE_EMAILS || "").split(",").map(email => email.trim().toLowerCase()).filter(Boolean)
);

function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function createInviteCode(email) {
  let code;
  do {
    code = randomBytes(5).toString("hex").toUpperCase();
  } while (inviteCodes.has(code));
  inviteCodes.set(code, { email: normalizeEmail(email), expiresAt: Date.now() + 30 * 60 * 1000 });
  return code;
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
    const email = normalizeEmail(user.email);
    if (!invitedEmails.has(email)) {
      res.status(403).json({ error: "Diese E-Mail-Adresse ist nicht eingeladen." });
      return;
    }
    req.authUser = user;
    next();
  } catch {
    res.status(502).json({ error: "Anmeldung konnte nicht geprüft werden." });
  }
}

app.post("/api/invites", (req, res) => {
  const secret = req.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!inviteAdminSecret || secret !== inviteAdminSecret) {
    return res.status(401).json({ error: "Nicht autorisiert." });
  }
  const email = normalizeEmail(req.body?.email);
  if (!email) return res.status(400).json({ error: "E-Mail-Adresse erforderlich." });
  invitedEmails.add(email);
  const code = createInviteCode(email);
  res.json({ code, expiresInMinutes: 30, email });
});

app.post("/api/auth/signup", async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const password = req.body?.password;
  const code = typeof req.body?.inviteCode === "string" ? req.body.inviteCode.trim().toUpperCase() : "";
  const invite = inviteCodes.get(code);
  if (!invite || invite.expiresAt < Date.now()) {
    inviteCodes.delete(code);
    return res.status(403).json({ error: "Einladungscode ungültig oder abgelaufen." });
  }
  if (invite.email !== email) return res.status(403).json({ error: "Der Code gehört zu einer anderen E-Mail-Adresse." });
  if (typeof password !== "string" || password.length < 8) {
    return res.status(400).json({ error: "Das Passwort muss mindestens 8 Zeichen haben." });
  }
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/signup`, {
      method: "POST",
      headers: supabaseHeaders(),
      body: JSON.stringify({ email, password })
    });
    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.msg || data.error_description || data.message || "Registrierung fehlgeschlagen." });
    inviteCodes.delete(code);
    invitedEmails.add(email);
    res.json({ session: data.session, confirmationRequired: !data.session });
  } catch {
    res.status(502).json({ error: "Supabase ist momentan nicht erreichbar." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const password = req.body?.password;
  if (!email || typeof password !== "string") return res.status(400).json({ error: "E-Mail und Passwort erforderlich." });
  if (!invitedEmails.has(email)) return res.status(403).json({ error: "Diese E-Mail-Adresse ist nicht eingeladen." });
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
    instructions: `Bearbeite die Aufgaben in ${durationMinutes} Minuten. Offline-Modus: Diese Aufgaben sind automatisch generiert und sollten vor Verwendung fachlich geprüft werden.`,
    tasks: [
      { prompt: `Erkläre die wichtigsten Grundlagen zum Thema „${topic}“ in ${subject}.`, points: 4, type: "Freitext" },
      { prompt: `Nenne und erläutere zwei relevante Begriffe oder Zusammenhänge aus „${topic}“.`, points: 4, type: "Freitext" },
      { prompt: `Gib ein eigenes Beispiel zu „${topic}“ und wende es auf eine kurze Aufgabe an.`, points: 6, type: "Anwendung" }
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
  const systemPrompt =
    "Du bist Sigma AI, ein persönlicher Lernassistent für Schüler. " +
    "Erkläre verständlich, in Altersgruppe und Fach passend. " +
    "Arbeite Aufgaben Schritt für Schritt und offenlege Annahmen. " +
    "Wenn Informationen fehlen, stelle gezielte Rückfragen. " +
    "Nicht erfinden und Unsicherheit benennen.";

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
  const { subject, topic, kind = "Kurzer Wissenstest", durationMinutes = 30 } = req.body ?? {};
  if (typeof subject !== "string" || typeof topic !== "string" || !subject.trim() || !topic.trim()) {
    return res.status(400).json({ error: "Fach und Thema sind erforderlich." });
  }
  if (!apiKey) {
    return res.json(createOfflineExam(subject.trim(), topic.trim(), kind, Number(durationMinutes) || 30));
  }

  const prompt =
    `Erstelle eine prüfbare ${kind}-Aufgabe für Fach "${subject.trim()}", Thema "${topic.trim()}". ` +
    `Zeitlimit ${Number(durationMinutes) || 30} Minuten. Antworte ausschließlich als JSON mit ` +
    `Schlüssel "title", "instructions", "tasks" (Array aus "prompt", "points", "type").`;
  try {
    const reply = await callCompatibleApi([
      { role: "system", content: "Du erzeugst strukturierte Schulprüfungen als gültiges JSON." },
      { role: "user", content: prompt }
    ]);
    const parsed = JSON.parse(reply.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim());
    res.json(parsed);
  } catch (error) {
    res.status(error.statusCode || (error instanceof SyntaxError ? 502 : 500)).json({
      error: error instanceof SyntaxError ? "Der KI-Anbieter lieferte kein gültiges Prüfungs-JSON." : error.message
    });
  }
});

app.get("*", (_req, res) => res.sendFile(path.join(publicDir, "index.html")));

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`Sigma AI Server läuft auf http://localhost:${port}`));
