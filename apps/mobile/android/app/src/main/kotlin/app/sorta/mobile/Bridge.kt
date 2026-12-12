package app.sorta.mobile

import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.HapticFeedbackConstants
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.core.view.WindowCompat
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * The only way the page reaches the device, and only from the bundled origin.
 * Requests are {id, method, params}; answers are {id, result} or {id, error};
 * events are {event, data}. See src/native.ts for the other side.
 */
class Bridge(
    private val activity: ComponentActivity,
    private val web: WebView,
    private val registry: Registry,
    screens: SystemScreens,
) : WebViewCompat.WebMessageListener {
    private val main = Handler(Looper.getMainLooper())
    private val workers = Executors.newFixedThreadPool(4)
    private val cancelScan = AtomicBoolean(false)

    private val sources = Sources(activity, registry, screens)
    private val trash = Trash(activity, registry, screens)
    private val content = Content(activity, registry, screens)

    @Volatile
    private var page: JavaScriptReplyProxy? = null
    private var insets = JSONObject()

    override fun onPostMessage(
        view: WebView,
        message: WebMessageCompat,
        sourceOrigin: Uri,
        isMainFrame: Boolean,
        replyProxy: JavaScriptReplyProxy,
    ) {
        if (!isMainFrame) return
        page = replyProxy
        val request = JSONObject(message.data ?: return)
        val id = request.getInt("id")
        val method = request.getString("method")
        val params = request.optJSONObject("params") ?: JSONObject()

        // These only touch the window, and must not wait behind a running scan.
        when (method) {
            "cancelScan" -> {
                cancelScan.set(true)
                return reply(id, null)
            }
            "insets" -> return reply(id, insets)
            "theme" -> {
                val light = !params.getBoolean("dark")
                WindowCompat.getInsetsController(activity.window, web).apply {
                    isAppearanceLightStatusBars = light
                    isAppearanceLightNavigationBars = light
                }
                return reply(id, null)
            }
            "haptic" -> {
                web.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK)
                return reply(id, null)
            }
            "exit" -> {
                activity.moveTaskToBack(true)
                return reply(id, null)
            }
        }

        workers.execute {
            try {
                reply(id, handle(method, params))
            } catch (error: Exception) {
                Log.w(TAG, "$method failed", error)
                fail(id, error.message ?: error.javaClass.simpleName)
            }
        }
    }

    private fun handle(method: String, params: JSONObject): Any? = when (method) {
        "state" -> sources.state()
        "requestAccess" -> sources.requestAccess()
        "requestAllFiles" -> sources.requestAllFiles()
        "albums" -> sources.albums()
        "pickFolder" -> sources.pickFolder()
        "releaseFolder" -> sources.releaseFolder(params.getString("treeUri"))
        "forget" -> registry.replace("${params.getString("sourceId")}/", emptyList())
        "scan" -> {
            cancelScan.set(false)
            sources.scan(params.getJSONArray("sources"), cancelScan) { found, total ->
                emit("scanProgress", JSONObject().put("found", found).put("total", total))
            }
        }
        "canTrash" -> trash.canTrash(params.getJSONArray("ids"))
        "trash" -> trash.trash(params.getJSONArray("items")) { done, total ->
            emit("removalProgress", JSONObject().put("done", done).put("total", total))
        }
        "text" -> content.text(params.getString("id"), params.getInt("limit"))
        "sha256" -> content.sha256(params.getString("id"))
        "fileSize" -> content.size(params.getString("handle"))
        "readRange" -> content.readRange(
            params.getString("handle"),
            params.getLong("offset"),
            params.getInt("length"),
        )
        "pickContainer" -> content.pickContainer(params.getString("type"))
        "open" -> content.open(params.getString("id"))
        "reveal" -> content.reveal(params.getString("id"))
        "clearCache" -> Pictures.clear(activity)
        else -> throw IllegalArgumentException("Unknown request")
    }

    fun emit(event: String, data: JSONObject) {
        send(JSONObject().put("event", event).put("data", data))
    }

    fun setInsets(value: JSONObject) {
        insets = value
        emit("insets", value)
    }

    fun close() {
        cancelScan.set(true)
        page = null
        workers.shutdown()
    }

    private fun reply(id: Int, result: Any?) {
        val value = when (result) {
            null, Unit -> JSONObject.NULL
            is Map<*, *> -> JSONObject(result)
            is List<*> -> JSONArray(result)
            else -> result
        }
        send(JSONObject().put("id", id).put("result", value))
    }

    private fun fail(id: Int, reason: String) {
        send(JSONObject().put("id", id).put("error", reason))
    }

    private fun send(message: JSONObject) {
        val text = message.toString()
        main.post { page?.postMessage(text) }
    }

    private companion object {
        const val TAG = "Sorta"
    }
}
