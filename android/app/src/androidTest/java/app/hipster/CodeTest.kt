package app.hipster

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith

/** Czytnik kodów działa na telefonie bez internetu i czyta kartę taką, jaką widzi aparat. */
@RunWith(AndroidJUnit4::class)
class CodeTest {
    private val scanner = BarcodeScanning.getClient(BarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).build())
    private val card = InstrumentationRegistry.getInstrumentation().context.assets.open("karta.png").use(BitmapFactory::decodeStream)

    @Test fun readsCardFromVariousDistancesAndAngles() {
        for (size in listOf(640f, 300f, 180f)) for (angle in listOf(0f, 20f, 90f, 180f)) {
            val codes = Tasks.await(scanner.process(InputImage.fromBitmap(photo(size, angle), 0))).mapNotNull { it.rawValue }
            assertEquals("karta $size px, obrót $angle°", listOf("spotify:track:5ghIJDpPoe3CfHMGu71E6T"), codes.mapNotNull(::trackUri))
        }
    }

    /** Klatka z aparatu: karta danej wielkości leży pod kątem na szarym stole. */
    private fun photo(size: Float, angle: Float): Bitmap = Bitmap.createBitmap(1280, 720, Bitmap.Config.ARGB_8888).also { frame ->
        val scale = size / card.width
        val place = Matrix().apply {
            postTranslate(-card.width / 2f, -card.height / 2f)
            postScale(scale, scale)
            postRotate(angle)
            postTranslate(640f, 360f)
        }
        Canvas(frame).apply {
            drawColor(Color.rgb(120, 110, 100))
            drawBitmap(card, place, Paint(Paint.FILTER_BITMAP_FLAG))
        }
    }
}
