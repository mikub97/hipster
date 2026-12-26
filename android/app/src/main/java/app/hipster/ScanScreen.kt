package app.hipster

import android.Manifest.permission.CAMERA
import android.content.Intent
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.os.SystemClock
import android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS
import android.util.Size
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.mlkit.vision.MlKitAnalyzer
import androidx.camera.view.CameraController
import androidx.camera.view.CameraController.COORDINATE_SYSTEM_VIEW_REFERENCED
import androidx.camera.view.LifecycleCameraController
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.app.ActivityCompat.shouldShowRequestPermissionRationale
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import kotlinx.coroutines.delay

@Composable
fun ScanScreen(lastCard: String?, onCard: (String) -> Unit, onSettings: () -> Unit, onBack: () -> Unit) = Screen {
    val activity = LocalActivity.current
    val context = LocalContext.current
    fun allowed() = ContextCompat.checkSelfPermission(context, CAMERA) == PERMISSION_GRANTED
    var cameraAllowed by remember { mutableStateOf(allowed()) }
    // Po drugiej odmowie Android już nie pyta i zostają ustawienia telefonu.
    var refusedForGood by remember { mutableStateOf(false) }
    val permission = rememberLauncherForActivityResult(RequestPermission()) { granted ->
        cameraAllowed = granted
        refusedForGood = !granted && activity != null && !shouldShowRequestPermissionRationale(activity, CAMERA)
    }
    LaunchedEffect(Unit) { if (!cameraAllowed) permission.launch(CAMERA) }
    LifecycleStartEffect(Unit) {
        cameraAllowed = allowed()
        onStopOrDispose { }
    }

    // Wygląda jak przód karty: aparat jest w miejscu kodu, a pod nim wąs.
    Column(Modifier.weight(1f)) {
        Spacer(Modifier.weight(1f))
        Box(
            Modifier.fillMaxWidth().aspectRatio(1f, matchHeightConstraintsFirst = false)
                .background(MaterialTheme.colorScheme.surface, RoundedCornerShape(32.dp)).padding(14.dp),
            contentAlignment = Alignment.Center,
        ) {
            if (cameraAllowed) CardCamera(lastCard, onCard)
            else Text(
                "Apka skanuje kody z kart, więc potrzebuje aparatu. Obraz nie opuszcza telefonu.",
                style = MaterialTheme.typography.bodyLarge,
                textAlign = TextAlign.Center,
            )
        }
        // Margines u góry równoważy odstęp nad przyciskami, więc wąs jest w połowie drogi do nich.
        Box(Modifier.weight(1f).fillMaxWidth().padding(top = 12.dp), contentAlignment = Alignment.Center) {
            Image(painterResource(R.drawable.moustache), contentDescription = null)
        }
    }
    if (!cameraAllowed) BigButton(
        if (refusedForGood) "Otwórz ustawienia apki" else "Zezwól na aparat",
        {
            if (refusedForGood) context.openFirst(Intent(ACTION_APPLICATION_DETAILS_SETTINGS, packageUri(context.packageName)))
            else permission.launch(CAMERA)
        },
    )
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        SecondButton("Cofnij", onBack, Modifier.weight(1f))
        SecondButton("Ustawienia", onSettings, Modifier.weight(1f))
    }
}

@Composable
private fun CardCamera(lastCard: String?, onCard: (String) -> Unit) {
    val context = LocalContext.current
    val owner = LocalLifecycleOwner.current
    val currentOnCard by rememberUpdatedState(onCard)
    val reader = remember { CardReader(lastCard, SystemClock.uptimeMillis()) }
    var hint by remember { mutableStateOf<String?>(null) }
    // Liczy, ile razy podpowiedź się pojawiła, żeby każda kolejna była widoczna przez pełny czas.
    var hintShown by remember { mutableStateOf(0L) }
    val view = remember {
        PreviewView(context).apply {
            // Tylko ten tryb pozwala zaokrąglić rogi obrazu.
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
        }
    }

    DisposableEffect(owner) {
        val scanner = BarcodeScanning.getClient(BarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).build())
        val executor = ContextCompat.getMainExecutor(context)
        val controller = LifecycleCameraController(context)
        controller.setEnabledUseCases(CameraController.IMAGE_ANALYSIS)
        // Domyślne 640 × 480 to za mało, żeby odczytać kartę z drugiej strony stołu.
        controller.imageAnalysisResolutionSelector = ResolutionSelector.Builder()
            .setResolutionStrategy(ResolutionStrategy(Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER))
            .build()
        controller.setImageAnalysisAnalyzer(executor, MlKitAnalyzer(listOf(scanner), COORDINATE_SYSTEM_VIEW_REFERENCED, executor) { result ->
            // Aparat widzi więcej, niż pokazuje ekran. Liczą się tylko kody widoczne na ekranie.
            val codes = result.getValue(scanner).orEmpty()
                .filter { code -> code.boundingBox?.let { it.centerX() in 0..view.width && it.centerY() in 0..view.height } == true }
                .mapNotNull { it.rawValue }
            when (val read = reader.read(codes, SystemClock.uptimeMillis())) {
                CardReader.Result.Nothing -> Unit
                CardReader.Result.NotACard -> { hint = "To nie jest karta z tej gry"; hintShown = SystemClock.uptimeMillis() }
                CardReader.Result.TwoCards -> { hint = "Widzę więcej niż jedną kartę"; hintShown = SystemClock.uptimeMillis() }
                is CardReader.Result.Card -> currentOnCard(read.uri)
            }
        })
        controller.bindToLifecycle(owner)
        view.controller = controller
        onDispose {
            view.controller = null
            controller.unbind()
            scanner.close()
        }
    }
    LaunchedEffect(hintShown) {
        delay(2_000)
        hint = null
    }

    Box(Modifier.fillMaxSize().clip(RoundedCornerShape(20.dp)), contentAlignment = Alignment.BottomCenter) {
        AndroidView({ view }, Modifier.fillMaxSize())
        Text(
            hint ?: "Pokaż kod z karty",
            modifier = Modifier.padding(12.dp).background(MaterialTheme.colorScheme.primary, RoundedCornerShape(16.dp))
                .padding(horizontal = 16.dp, vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
            color = MaterialTheme.colorScheme.onPrimary,
            style = MaterialTheme.typography.titleMedium,
        )
    }
}
