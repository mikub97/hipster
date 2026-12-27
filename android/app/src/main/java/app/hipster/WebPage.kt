package app.hipster

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.view.ViewGroup
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import java.io.IOException

/** Pod tą nazwą nie ma niczego w internecie, bo Android rezerwuje ją dla plików z apek. */
private const val ASSETS_HOST = "appassets.androidplatform.net"

/** Instrukcja gry na kartkach, zbudowana razem z planszą do gry w podróży. */
const val GUIDE_URL = "https://$ASSETS_HOST/jak-grac.html"

/**
 * Strona zbudowana z web/src/table: plansza od [TableServer] albo instrukcja z plików apki.
 * Naciśnięcie linku hipster://nazwa woła [onLink] z tą nazwą, a inne linki nic nie robią.
 */
@SuppressLint("SetJavaScriptEnabled") // Pokazuje tylko strony z tej apki.
@Composable
fun WebPage(url: String, onLink: (String) -> Unit) {
    val currentOnLink by rememberUpdatedState(onLink)
    AndroidView(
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
                        if (request.url.scheme == "hipster") currentOnLink(request.url.host.orEmpty())
                        return true
                    }

                    override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
                        if (request.url.host == ASSETS_HOST) context.page(request.url.path.orEmpty().drop(1)) else null
                }
                loadUrl(url)
            }
        },
        modifier = Modifier.fillMaxSize().safeDrawingPadding(),
        onRelease = WebView::destroy,
    )
}

private fun Context.page(name: String) = try {
    WebResourceResponse(TableServer.typeOf(name).substringBefore(';'), "utf-8", assets.open("table/$name"))
} catch (_: IOException) {
    WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), null)
}
