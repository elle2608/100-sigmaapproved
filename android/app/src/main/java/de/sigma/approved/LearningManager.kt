package de.sigma.approved

/**
 * Einfache, lokale Startlogik. Später wird sie mit echten Antworten und gespeicherten
 * Lernverläufen verbunden. Keine Note wird automatisch als Schulnote ausgegeben.
 */
data class TopicProgress(
    val topic: String,
    val correctRate: Double, // 0.0 bis 1.0
    val lastPracticedDaysAgo: Int,
    val attempts: Int
)

data class StudyRecommendation(
    val topic: String,
    val minutes: Int,
    val reason: String
)

object LearningManager {
    fun recommend(progress: TopicProgress): StudyRecommendation {
        val accuracy = progress.correctRate.coerceIn(0.0, 1.0)
        val minutes = when {
            accuracy < 0.45 -> 20
            accuracy < 0.70 -> 15
            accuracy < 0.88 -> 10
            else -> 6
        }
        val reason = when {
            accuracy < 0.70 -> "Hier brauchst du noch Übung."
            progress.lastPracticedDaysAgo >= 5 -> "Zeit für eine Wiederholung."
            else -> "Kurze Festigung, damit du es behältst."
        }
        return StudyRecommendation(progress.topic, minutes, reason)
    }
}
