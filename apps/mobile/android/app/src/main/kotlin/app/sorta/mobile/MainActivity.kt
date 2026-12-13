package app.sorta.mobile

import android.content.pm.ApplicationInfo
import android.graphics.Color
import android.os.Bundle
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewCompat
import org.json.JSONObject
import kotlin.math.roundToInt

private const val MAX_TEXT = 1.15f

/** The window: one web view showing the bundled interface, and the bridge behind it. */
class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private lateinit var bridge: Bridge

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val registry = Registry(applicationContext)
        val screens = SystemScreens(this)
        web = WebView(this)
        web.setBackgroundColor(Color.parseColor("#e6ebdf"))
        bridge = Bridge(this, web, registry, screens)

        // The margin makes room for the keyboard; the system bars are handled by the page.
        val root = FrameLayout(this)
        root.addView(web, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        setContentView(root)

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            // Files are only served through WebContent, never read by the page itself.
            allowFileAccess = false
            allowContentAccess = false
            setSupportZoom(false)
            // Follows the system's text size, as far as the screens still fit.
            textZoom = (resources.configuration.fontScale.coerceIn(1f, MAX_TEXT) * 100).roundToInt()
        }
        web.isVerticalScrollBarEnabled = false
        web.overScrollMode = WebView.OVER_SCROLL_NEVER
        web.webViewClient = WebContent(applicationContext, registry)
        WebViewCompat.addWebMessageListener(web, "SortaNative", setOf(WebContent.ORIGIN), bridge)
        val debuggable = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE
        WebView.setWebContentsDebuggingEnabled(debuggable != 0)

        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
            )
            val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
            (web.layoutParams as FrameLayout.LayoutParams).bottomMargin = keyboard
            web.requestLayout()
            val density = resources.displayMetrics.density
            fun dp(px: Int) = (px / density).roundToInt()
            bridge.setInsets(
                JSONObject()
                    .put("top", dp(bars.top))
                    .put("bottom", if (keyboard > 0) 0 else dp(bars.bottom))
                    .put("left", dp(bars.left))
                    .put("right", dp(bars.right)),
            )
            WindowInsetsCompat.CONSUMED
        }

        // The page decides what "back" means: close a dialog, leave a screen, or leave the app.
        onBackPressedDispatcher.addCallback(this) { bridge.emit("back", JSONObject()) }

        web.loadUrl("${WebContent.ORIGIN}/index.html")
    }

    override fun onStop() {
        // Nothing keeps playing once the app is out of sight; the page is not told.
        web.evaluateJavascript(
            "document.querySelectorAll('video, audio').forEach((media) => media.pause())",
            null,
        )
        super.onStop()
    }

    override fun onDestroy() {
        bridge.close()
        web.destroy()
        super.onDestroy()
    }
}
