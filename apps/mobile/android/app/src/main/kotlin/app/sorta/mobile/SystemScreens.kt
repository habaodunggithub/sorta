package app.sorta.mobile

import android.app.Activity
import android.content.Intent
import android.content.IntentSender
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import java.util.concurrent.CompletableFuture

/**
 * The system's own screens (permissions, pickers, the Trash confirmation), one at a
 * time. Calls block the worker thread they come from, never the main thread.
 */
class SystemScreens(private val activity: ComponentActivity) {
    private val main = Handler(Looper.getMainLooper())

    @Volatile
    private var waiting: CompletableFuture<Any?>? = null

    private val permissions = activity.registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { answer(it) }

    private val tree = activity.registerForActivityResult(
        ActivityResultContracts.OpenDocumentTree(),
    ) { answer(it) }

    private val document = activity.registerForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { answer(it) }

    private val confirmation = activity.registerForActivityResult(
        ActivityResultContracts.StartIntentSenderForResult(),
    ) { answer(it.resultCode == Activity.RESULT_OK) }

    private val visit = activity.registerForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { answer(Unit) }

    private fun answer(value: Any?) {
        waiting?.complete(value)
    }

    @Synchronized
    private fun ask(open: () -> Unit): Any? {
        val future = CompletableFuture<Any?>()
        waiting = future
        main.post {
            try {
                open()
            } catch (error: Exception) {
                future.completeExceptionally(error)
            }
        }
        return future.get()
    }

    fun requestPermissions(names: Array<String>) {
        ask { permissions.launch(names) }
    }

    fun pickTree(): Uri? = ask { tree.launch(null) } as Uri?

    fun pickDocument(types: Array<String>): Uri? = ask { document.launch(types) } as Uri?

    /** A settings screen; returns when the user comes back. */
    fun visit(intent: Intent) {
        ask { visit.launch(intent) }
    }

    /** True when the user agreed. */
    fun confirm(sender: IntentSender): Boolean =
        ask { confirmation.launch(IntentSenderRequest.Builder(sender).build()) } as Boolean

    /** False when nothing on the device can show it. */
    fun start(intent: Intent): Boolean {
        val future = CompletableFuture<Boolean>()
        main.post {
            future.complete(runCatching { activity.startActivity(intent) }.isSuccess)
        }
        return future.get()
    }
}
