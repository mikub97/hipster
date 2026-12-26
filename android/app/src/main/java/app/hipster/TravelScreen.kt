package app.hipster

import android.Manifest.permission.ACCESS_LOCAL_NETWORK
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.graphics.Color
import android.os.Build
import android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS
import android.provider.Settings.ACTION_WIRELESS_SETTINGS
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.app.ActivityCompat.shouldShowRequestPermissionRationale
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LifecycleStartEffect

/** Gra bez kart. Planszę rysuje ta sama strona, którą widzą pozostali gracze, więc wszędzie wygląda i działa tak samo. */
@Composable
fun TravelScreen(model: GameViewModel, onFix: (Fix) -> Unit, onBack: () -> Unit) {
    var leaving by rememberSaveable { mutableStateOf(false) }
    val travel = model.travel
    val close = {
        model.closeTable()
        onBack()
    }
    when {
        !networkAllowed(onBack) -> Unit
        travel == null -> {
            BackHandler(onBack = close)
            var interrupted by remember { mutableStateOf(model.interruptedGame()) }
            val saved = interrupted
            if (model.tableFailed) Screen {
                Message("Nie udało się przygotować stołu. Zamknij Hipstera i otwórz go ponownie.", Modifier.weight(1f))
                SecondButton("Cofnij", close)
            } else if (saved != null) Screen {
                Message("Ta gra została przerwana.\n\n${saved.summary()}", Modifier.weight(1f))
                BigButton("Wróć do gry", { model.openTable(saved) })
                SecondButton("Zacznij nową", { interrupted = null })
            } else LaunchedEffect(Unit) { model.openTable(null) }
        }
        else -> {
            val state = model.state
            BackHandler { if (travel.hasGuests) leaving = true else close() }
            Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) { Board(travel.hostUrl) }
            // Te ekrany zasłaniają planszę, a nie zastępują, więc pod spodem DJ cały czas jest przy stole.
            if (leaving) Screen {
                BackHandler { leaving = false }
                Message("Zakończyć grę? Wszyscy odejdą od stołu.", Modifier.weight(1f))
                BigButton("Gramy dalej", { leaving = false })
                SecondButton("Zakończ", close)
            } else if (state is GameState.Failed) PlayerScreen(
                state = state,
                onToggle = model.game::toggle,
                onRestart = model.game::restart,
                onNext = travel::replaceSong,
                onRetry = model.game::retry,
                onFix = onFix,
                nextLabel = "Weź inną kartę",
            )
        }
    }
}

/** Od Androida 17 telefony obok mogą się połączyć z apką dopiero po zgodzie. Bez niej pokazuje prośbę zamiast stołu. */
@Composable
private fun networkAllowed(onBack: () -> Unit): Boolean {
    if (Build.VERSION.SDK_INT < 37) return true
    val activity = LocalActivity.current
    val context = LocalContext.current
    fun check() = ContextCompat.checkSelfPermission(context, ACCESS_LOCAL_NETWORK) == PERMISSION_GRANTED
    var allowed by remember { mutableStateOf(check()) }
    // Po drugiej odmowie Android już nie pyta i zostają ustawienia telefonu.
    var refusedForGood by remember { mutableStateOf(false) }
    val permission = rememberLauncherForActivityResult(RequestPermission()) { granted ->
        allowed = granted
        refusedForGood = !granted && activity != null && !shouldShowRequestPermissionRationale(activity, ACCESS_LOCAL_NETWORK)
    }
    LaunchedEffect(Unit) { if (!allowed) permission.launch(ACCESS_LOCAL_NETWORK) }
    LifecycleStartEffect(Unit) {
        allowed = check()
        onStopOrDispose { }
    }
    if (!allowed) Screen {
        BackHandler(onBack = onBack)
        Message("Telefony graczy łączą się z tym telefonem przez Wi-Fi, więc apka potrzebuje dostępu do urządzeń w pobliżu.", Modifier.weight(1f))
        BigButton(if (refusedForGood) "Otwórz ustawienia apki" else "Zezwól", {
            if (refusedForGood) context.openFirst(Intent(ACTION_APPLICATION_DETAILS_SETTINGS, packageUri(context.packageName)))
            else permission.launch(ACCESS_LOCAL_NETWORK)
        })
        SecondButton("Cofnij", onBack)
    }
    return allowed
}

@Composable
private fun Message(text: String, modifier: Modifier) = Box(modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
    Text(text, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
}

@SuppressLint("SetJavaScriptEnabled") // Pokazuje tylko planszę z tej apki.
@Composable
private fun Board(url: String) = AndroidView(
    factory = { context ->
        WebView(context).apply {
            // Bez tego strona uważa, że ekran ma zerową wysokość.
            layoutParams = ViewGroup.LayoutParams(MATCH_PARENT, MATCH_PARENT)
            setBackgroundColor(Color.TRANSPARENT)
            settings.javaScriptEnabled = true
            // Plansza zapamiętuje imię DJ-a na następny raz.
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    if (request.url.scheme == "hipster" && request.url.host == "hotspot") context.openHotspot()
                    return true
                }
            }
            loadUrl(url)
        }
    },
    modifier = Modifier.fillMaxSize().safeDrawingPadding(),
    onRelease = WebView::destroy,
)

/** Ekran hotspotu nie ma oficjalnego adresu, ale jest na prawie każdym telefonie. */
private fun Context.openHotspot() = openFirst(
    Intent("android.settings.TETHER_SETTINGS"),
    Intent().setClassName("com.android.settings", "com.android.settings.TetherSettings"),
    Intent(ACTION_WIRELESS_SETTINGS),
)
