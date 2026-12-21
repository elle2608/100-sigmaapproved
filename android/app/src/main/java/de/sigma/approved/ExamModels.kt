package de.sigma.approved

enum class ExamType { MINI_QUIZ, TEST, LERNKONTROLLE, KLASSENARBEIT, WIEDERHOLUNG }

data class ExamSettings(
    val subject: String,
    val topic: String,
    val type: ExamType,
    val timeLimitMinutes: Int?,
    val includeSolutionsAfterSubmission: Boolean = true
)

data class ExamResult(
    val settings: ExamSettings,
    val earnedPoints: Int,
    val totalPoints: Int,
    val feedback: String
) {
    val percentage: Int
        get() = if (totalPoints <= 0) 0 else (earnedPoints * 100 / totalPoints).coerceIn(0, 100)
}
