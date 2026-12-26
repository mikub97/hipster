package app.hipster

import android.content.Context
import androidx.core.content.edit

/** Ile utworu zagrać po skanie. */
enum class PlayLength(val limitMs: Long?) { WHOLE(null), HALF_MINUTE(30_000), MINUTE(60_000) }

data class Settings(val randomStart: Boolean = false, val length: PlayLength = PlayLength.WHOLE)

class SettingsStore(context: Context) {
    private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)

    var settings: Settings
        get() = Settings(
            randomStart = prefs.getBoolean("randomStart", false),
            length = PlayLength.entries.find { it.name == prefs.getString("length", null) } ?: PlayLength.WHOLE,
        )
        set(value) = prefs.edit { putBoolean("randomStart", value.randomStart).putString("length", value.length.name) }
}
