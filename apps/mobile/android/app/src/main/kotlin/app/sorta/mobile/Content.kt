package app.sorta.mobile

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.system.Os
import android.util.Base64
import android.webkit.MimeTypeMap
import org.json.JSONArray
import org.json.JSONObject
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

private const val MAX_ENTRIES = 50_000
private const val MAX_READ = 32 * 1024 * 1024

/** Types a phone may install or run instead of showing. */
private val RUNNABLE = setOf("apk", "apks", "apkm", "xapk", "aab", "dex", "jar", "sh", "so", "exe")

/** Reading files: previews, hashes, containers, and handing a file to another app. */
class Content(
    private val context: Context,
    private val registry: Registry,
    private val screens: SystemScreens,
) {
    private val resolver = context.contentResolver

    /** Containers picked only to look inside; never part of the library. */
    private val picked = ConcurrentHashMap<String, Uri>()

    private fun uriOf(handle: String): Uri =
        picked[handle] ?: registry[handle]?.uri ?: throw IllegalArgumentException("Unknown file")

    fun text(id: String, limit: Int): String {
        val entry = registry[id] ?: return ""
        return resolver.openInputStream(entry.uri)?.use { input ->
            val buffer = ByteArray(limit)
            var length = 0
            while (length < limit) {
                val read = input.read(buffer, length, limit - length)
                if (read < 0) break
                length += read
            }
            String(buffer, 0, length, Charsets.UTF_8)
        }.orEmpty()
    }

    fun sha256(id: String): String? {
        val entry = registry[id] ?: return null
        val digest = MessageDigest.getInstance("SHA-256")
        val input = resolver.openInputStream(entry.uri) ?: return null
        input.use {
            val buffer = ByteArray(1 shl 16)
            while (true) {
                val read = it.read(buffer)
                if (read < 0) break
                digest.update(buffer, 0, read)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    fun size(handle: String): Long =
        resolver.openFileDescriptor(uriOf(handle), "r")!!.use { Os.fstat(it.fileDescriptor).st_size }

    /** Part of a file, for reading a ZIP's directory without loading the archive. */
    fun readRange(handle: String, offset: Long, length: Int): String {
        require(offset >= 0 && length in 0..MAX_READ) { "Range too large" }
        val buffer = ByteBuffer.allocate(length)
        resolver.openFileDescriptor(uriOf(handle), "r")!!.use { descriptor ->
            FileInputStream(descriptor.fileDescriptor).channel.use { channel ->
                var at = offset
                while (buffer.hasRemaining()) {
                    val read = channel.read(buffer, at)
                    if (read < 0) break
                    at += read
                }
            }
        }
        return Base64.encodeToString(buffer.array(), 0, buffer.position(), Base64.NO_WRAP)
    }

    /** A folder or ZIP the user picks, read-only. */
    fun pickContainer(type: String): JSONObject? {
        if (type == "zip") {
            val uri = screens.pickDocument(arrayOf("application/zip")) ?: return null
            val handle = "picked:${picked.size}"
            picked[handle] = uri
            return JSONObject().put("name", nameOf(uri)).put("handle", handle)
        }
        val tree = screens.pickTree() ?: return null
        if (tree.authority != LOCAL_STORAGE) {
            return JSONObject().put("name", "Folder").put("entries", JSONArray())
                .put("note", "Only folders on this device can be listed.")
        }
        return listTree(tree)
    }

    private fun nameOf(uri: Uri): String =
        resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
            if (it.moveToFirst()) it.getString(0) else null
        } ?: "Archive"

    private fun listTree(tree: Uri): JSONObject {
        val entries = JSONArray()
        var skipped = false
        val columns = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE,
        )
        val root = DocumentsContract.getTreeDocumentId(tree)
        val pending = ArrayDeque<Pair<String, String>>()
        pending.add(root to "")
        while (pending.isNotEmpty() && entries.length() < MAX_ENTRIES) {
            val (documentId, below) = pending.removeFirst()
            val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, documentId)
            resolver.query(children, columns, null, null, null)?.use { row ->
                while (row.moveToNext() && entries.length() < MAX_ENTRIES) {
                    val name = row.getString(1) ?: continue
                    if (isHidden(name)) {
                        skipped = true
                        continue
                    }
                    val path = if (below.isEmpty()) name else "$below/$name"
                    val directory = row.getString(2) == DocumentsContract.Document.MIME_TYPE_DIR
                    if (directory) pending.add(row.getString(0) to path)
                    entries.put(
                        JSONObject().put("path", path).put("directory", directory)
                            .put("size", if (directory) 0 else row.getLong(3)),
                    )
                }
            }
        }
        val notes = listOfNotNull(
            "Hidden items are not listed.".takeIf { skipped },
            "Only the first $MAX_ENTRIES entries are listed.".takeIf { entries.length() >= MAX_ENTRIES },
        )
        return JSONObject()
            .put("name", root.substringAfter(':').substringAfterLast('/').ifEmpty { "Storage" })
            .put("entries", entries)
            .put("note", notes.joinToString(" "))
    }

    /** Offers the file to other apps. Returns why it was not, or null. */
    fun open(id: String): String? {
        val entry = registry[id] ?: return "This file is no longer there"
        if (registry.current(entry) == null) return "This file is no longer there"
        if (isRunnable(entry)) return "Sorta does not run programs. Use Show in folder."
        val extension = entry.name.substringAfterLast('.', "").lowercase()
        val type = entry.mime?.takeIf { it != "application/octet-stream" }
            ?: MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension)
            ?: "*/*"
        val view = Intent(Intent.ACTION_VIEW)
            .setDataAndType(entry.uri, type)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        val chooser = Intent.createChooser(view, "Open with")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        return if (screens.start(chooser)) null else "No app can open this file"
    }

    /** By name, by declared type and by what the file starts with. */
    private fun isRunnable(entry: Entry): Boolean {
        if (entry.name.substringAfterLast('.', "").lowercase() in RUNNABLE) return true
        if (entry.mime == "application/vnd.android.package-archive") return true
        val head = ByteArray(4)
        val length = resolver.openInputStream(entry.uri)?.use { it.read(head) } ?: 0
        if (length >= 2 && head[0] == '#'.code.toByte() && head[1] == '!'.code.toByte()) return true
        return length == 4 && head.contentEquals(byteArrayOf(0x7f, 'E'.code.toByte(), 'L'.code.toByte(), 'F'.code.toByte()))
    }

    /** Opens the folder of a file in the system's Files app. */
    fun reveal(id: String): Boolean {
        val entry = registry[id] ?: return false
        if (registry.current(entry) == null) return false
        val folder = DocumentsContract.buildDocumentUri(
            LOCAL_STORAGE,
            "${storageId(entry.volume)}:${entry.directory}",
        )
        val view = Intent(Intent.ACTION_VIEW)
            .setDataAndType(folder, DocumentsContract.Document.MIME_TYPE_DIR)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        return screens.start(view)
    }
}
