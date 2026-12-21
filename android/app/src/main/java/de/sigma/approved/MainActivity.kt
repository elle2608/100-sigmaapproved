package de.sigma.approved

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Send
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

private val Bg = Color(0xFF0D1117)
private val Panel = Color(0xFF171E28)
private val Accent = Color(0xFF9B7BFF)

data class ChatMessage(val text: String, val fromUser: Boolean)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { SigmaApp() }
    }
}

private const val SERVER_URL = "http://10.0.2.2:3000"

private val httpClient = OkHttpClient.Builder()
    .connectTimeout(15, TimeUnit.SECONDS)
    .readTimeout(90, TimeUnit.SECONDS)
    .build()

private suspend fun postJson(path: String, json: JSONObject): JSONObject = withContext(Dispatchers.IO) {
    val body = json.toString().toRequestBody("application/json; charset=utf-8".toMediaType())
    val request = Request.Builder().url(SERVER_URL + path).post(body).build()
    httpClient.newCall(request).execute().use { response ->
        val text = response.body?.string().orEmpty()
        val parsed = runCatching { JSONObject(text) }.getOrElse {
            throw IllegalStateException("Ungültige Antwort des Servers.")
        }
        if (!response.isSuccessful) {
            throw IllegalStateException(parsed.optString("error", "Serverfehler (${response.code})."))
        }
        parsed
    }
}

@Composable
fun SigmaApp() {
    var tab by remember { mutableStateOf(0) }
    MaterialTheme(
        colorScheme = darkColorScheme(
            background = Bg,
            surface = Panel,
            primary = Accent,
            onBackground = Color.White,
            onSurface = Color.White
        )
    ) {
        Column(Modifier.fillMaxSize().background(Bg).padding(18.dp)) {
            Text("100% SIGMA APPROVED", color = Color.White, fontSize = 19.sp, fontWeight = FontWeight.Black)
            Text("Dein persönlicher Lernassistent", color = Color.LightGray, fontSize = 12.sp)
            Row(Modifier.fillMaxWidth().padding(vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("KI-Tutor", "Lernplan", "Prüfung").forEachIndexed { index, label ->
                    FilterChip(selected = tab == index, onClick = { tab = index }, label = { Text(label) })
                }
            }
            when (tab) {
                0 -> ChatScreen()
                1 -> PlanScreen()
                2 -> ExamScreen()
            }
        }
    }
}

@Composable
private fun ChatScreen() {
    val messages = remember {
        mutableStateListOf(ChatMessage("Hey! Ich bin Sigma AI. Was möchtest du heute lernen?", false))
    }
    val history = remember { mutableStateListOf<JSONObject>() }
    val scope = rememberCoroutineScope()
    var input by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize()) {
        LazyColumn(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            items(messages) { msg ->
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = if (msg.fromUser) Arrangement.End else Arrangement.Start
                ) {
                    Surface(
                        color = if (msg.fromUser) Color(0xFF302653) else Panel,
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.widthIn(max = 300.dp)
                    ) {
                        Text(msg.text, Modifier.padding(14.dp), color = Color.White)
                    }
                }
            }
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.fillMaxWidth().background(Panel, RoundedCornerShape(18.dp)).padding(8.dp)
        ) {
            OutlinedTextField(
                value = input,
                onValueChange = { input = it },
                modifier = Modifier.weight(1f),
                placeholder = { Text("Frag Sigma AI …") },
                enabled = !busy
            )
            IconButton(enabled = !busy && input.isNotBlank(), onClick = {
                val question = input.trim()
                input = ""
                messages.add(ChatMessage(question, true))
                busy = true
                scope.launch {
                    try {
                        val requestHistory = JSONArrayFrom(history)
                        val response = postJson(
                            "/api/chat",
                            JSONObject().put("message", question).put("history", requestHistory)
                        )
                        val reply = response.optString("reply", "Keine Antwort erhalten.")
                        messages.add(ChatMessage(reply, false))
                        history.add(JSONObject().put("role", "user").put("content", question))
                        history.add(JSONObject().put("role", "assistant").put("content", reply))
                    } catch (error: Exception) {
                        messages.add(ChatMessage(error.message ?: "Verbindungsfehler.", false))
                    } finally {
                        busy = false
                    }
                }
            }) { Icon(Icons.Default.Send, contentDescription = "Senden", tint = Accent) }
        }
    }
}

private fun JSONArrayFrom(items: List<JSONObject>) =
    org.json.JSONArray(items.map { it.toString() }.map { org.json.JSONObject(it) })

@Composable
private fun PlanScreen() {
    val scope = rememberCoroutineScope()
    var goal by remember { mutableStateOf("") }
    var days by remember { mutableStateOf("14") }
    var minutes by remember { mutableStateOf("45") }
    var result by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        OutlinedTextField(goal, { goal = it }, Modifier.fillMaxWidth(), label = { Text("Lernziel") })
        OutlinedTextField(days, { days = it }, Modifier.fillMaxWidth(), label = { Text("Tage bis zur Prüfung") })
        OutlinedTextField(minutes, { minutes = it }, Modifier.fillMaxWidth(), label = { Text("Minuten pro Tag") })
        Button(enabled = !busy && goal.isNotBlank(), onClick = {
            busy = true
            result = ""
            scope.launch {
                try {
                    val response = postJson(
                        "/api/learning-plan",
                        JSONObject()
                            .put("goal", goal)
                            .put("deadlineDays", days.toIntOrNull())
                            .put("minutesPerDay", minutes.toIntOrNull())
                    )
                    val sessions = response.optJSONArray("sessions")
                    val text = buildString {
                        for (i in 0 until (sessions?.length() ?: 0)) {
                            val session = sessions!!.getJSONObject(i)
                            append("Tag ${session.optInt("day")} · ${session.optInt("minutes")} Min.\n")
                            append("${session.optString("phase")}: ${session.optString("task")}\n\n")
                        }
                    }
                    result = text.ifBlank { "Keine Plan-Einträge erhalten." }
                } catch (error: Exception) {
                    result = error.message ?: "Fehler beim Erstellen des Plans."
                } finally {
                    busy = false
                }
            }
        }) { Text(if (busy) "Erstelle…" else "Plan erstellen") }
        if (result.isNotBlank()) Text(result)
    }
}

@Composable
private fun ExamScreen() {
    val scope = rememberCoroutineScope()
    var subject by remember { mutableStateOf("") }
    var topic by remember { mutableStateOf("") }
    var duration by remember { mutableStateOf("30") }
    var result by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        OutlinedTextField(subject, { subject = it }, Modifier.fillMaxWidth(), label = { Text("Fach") })
        OutlinedTextField(topic, { topic = it }, Modifier.fillMaxWidth(), label = { Text("Thema") })
        OutlinedTextField(duration, { duration = it }, Modifier.fillMaxWidth(), label = { Text("Minuten") })
        Button(enabled = !busy && subject.isNotBlank() && topic.isNotBlank(), onClick = {
            busy = true
            result = ""
            scope.launch {
                try {
                    val response = postJson(
                        "/api/exam",
                        JSONObject()
                            .put("subject", subject)
                            .put("topic", topic)
                            .put("durationMinutes", duration.toIntOrNull())
                    )
                    result = response.toString(2)
                } catch (error: Exception) {
                    result = error.message ?: "Fehler beim Erstellen der Prüfung."
                } finally {
                    busy = false
                }
            }
        }) { Text(if (busy) "Erstelle…" else "Mit KI erstellen") }
        Box(Modifier.weight(1f).fillMaxWidth()) {
            Text(result)
        }
    }
}
