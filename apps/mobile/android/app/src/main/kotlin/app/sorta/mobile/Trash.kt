package app.sorta.mobile

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.provider.MediaStore.Files.FileColumns
import android.system.Os
import org.json.JSONArray
import org.json.JSONObject

/** The request travels through a binder transaction, which is limited in size. */
private const val BATCH = 500

/**
 * The only code that changes anything on the device, and only by moving files to
 * the system Trash. There is no delete here, on purpose.
 *
 * Photos, videos and audio go through Android's own confirmation dialog. Android
 * offers that dialog for media only: other files can be moved only when the user
 * has allowed "All files access", and are left alone otherwise.
 */
class Trash(
    private val context: Context,
    private val registry: Registry,
    private val screens: SystemScreens,
) {
    private val resolver = context.contentResolver

    /** A file's record in the media library; only a record can be moved to Trash. */
    private class Record(
        /** What the Trash request or update is made for. */
        val uri: Uri,
        /** Where the record can be read: a document's grant covers this one only. */
        val readable: Uri,
        val media: Boolean,
    )

    private fun record(entry: Entry): Record? {
        if (entry.library) {
            return Record(entry.uri, entry.uri, entry.mediaType != FileColumns.MEDIA_TYPE_NONE)
        }
        // A document in a picked folder: find what the library calls it.
        val found = runCatching { MediaStore.getMediaUri(context, entry.uri) }.getOrNull()
            ?: return null
        val collection = when (query(found, FileColumns.MEDIA_TYPE)?.toIntOrNull()) {
            FileColumns.MEDIA_TYPE_IMAGE -> MediaStore.Images.Media.getContentUri(entry.volume)
            FileColumns.MEDIA_TYPE_VIDEO -> MediaStore.Video.Media.getContentUri(entry.volume)
            FileColumns.MEDIA_TYPE_AUDIO -> MediaStore.Audio.Media.getContentUri(entry.volume)
            else -> return Record(found, found, media = false)
        }
        val id = ContentUris.parseId(found)
        return Record(ContentUris.withAppendedId(collection, id), found, media = true)
    }

    private fun find(entry: Entry?): Record? = entry?.let { runCatching { record(it) }.getOrNull() }

    /** Per ID: "yes", "access" (needs All files access) or "no". */
    fun canTrash(ids: JSONArray): JSONObject {
        val result = JSONObject()
        for (index in 0 until ids.length()) {
            val id = ids.getString(index)
            val record = find(registry[id])
            result.put(
                id,
                when {
                    record == null -> "no"
                    record.media || Environment.isExternalStorageManager() -> "yes"
                    else -> "access"
                },
            )
        }
        return result
    }

    private class Ready(val id: String, val uri: Uri, val readable: Uri, val path: String?)

    /** Each item: {id, expected identity, folder it must still be inside}. */
    fun trash(items: JSONArray, onProgress: (Int, Int) -> Unit): JSONArray {
        val results = JSONArray()
        fun report(id: String, status: String, identity: Identity? = null) {
            val result = JSONObject().put("id", id).put("status", status)
            identity?.let { result.put("identity", it.putInto(JSONObject())) }
            results.put(result)
        }

        /** Every check runs right before the move, to keep the race window small. */
        fun check(item: JSONObject): Ready? {
            val id = item.getString("id")
            val entry = registry[id]
            if (entry == null || !isInside(entry.directory, item.getString("folder"))) {
                report(id, "outside")
                return null
            }
            val current = registry.current(entry)
            if (current == null) {
                report(id, "missing")
                return null
            }
            if (current != Identity.from(item.getJSONObject("expected"))) {
                entry.identity = current
                report(id, "changed", current)
                return null
            }
            val record = find(entry)
            // A document and its library record must be the same file.
            if (record == null || (!entry.library && sizeOf(record.readable) != current.size)) {
                report(id, "unsupported")
                return null
            }
            if (!record.media && !Environment.isExternalStorageManager()) {
                report(id, "access")
                return null
            }
            return Ready(id, record.uri, record.readable, pathOf(record.readable))
        }

        val all = (0 until items.length()).map { items.getJSONObject(it) }
        val (media, others) = all.partition { find(registry[it.getString("id")])?.media == true }
        var done = 0
        var declined = false

        // Media first: the user agrees or declines in the system's dialog.
        for (batch in media.chunked(BATCH)) {
            onProgress(done, all.size)
            done += batch.size
            if (declined) {
                batch.forEach { report(it.getString("id"), "declined") }
                continue
            }
            val ready = batch.mapNotNull(::check)
            if (ready.isEmpty()) continue
            val request = runCatching {
                MediaStore.createTrashRequest(resolver, ready.map { it.uri }, true)
            }.getOrNull()
            if (request == null) {
                ready.forEach { report(it.id, "unsupported") }
                continue
            }
            declined = !screens.confirm(request.intentSender)
            // The outcome is read back from the device, never assumed from the answer.
            for (file in ready) {
                val status = when {
                    isTrashed(file) -> "trashed"
                    declined -> "declined"
                    else -> "failed"
                }
                report(file.id, status)
            }
        }

        // Other files, one by one, each checked right before it moves. Declining the
        // dialog above stops these too: the user said no to this removal.
        val trashed = ContentValues().apply { put(MediaStore.MediaColumns.IS_TRASHED, 1) }
        for (item in others) {
            onProgress(done, all.size)
            done++
            if (declined) {
                report(item.getString("id"), "declined")
                continue
            }
            val file = check(item) ?: continue
            runCatching { resolver.update(file.uri, trashed, null, null) }
            report(file.id, if (isTrashed(file)) "trashed" else "failed")
        }
        onProgress(all.size, all.size)
        return results
    }

    private fun isInside(directory: String, folder: String) =
        folder.isEmpty() || directory == folder || directory.startsWith("$folder/")

    private fun query(uri: Uri, column: String): String? {
        val includeTrashed = Bundle().apply {
            putInt(MediaStore.QUERY_ARG_MATCH_TRASHED, MediaStore.MATCH_INCLUDE)
        }
        return resolver.query(uri, arrayOf(column), includeTrashed, null)?.use {
            if (it.moveToFirst()) it.getString(0) else null
        }
    }

    private fun pathOf(uri: Uri): String? =
        runCatching { query(uri, MediaStore.MediaColumns.DATA) }.getOrNull()

    private fun sizeOf(uri: Uri): Long? =
        runCatching { query(uri, MediaStore.MediaColumns.SIZE)?.toLong() }.getOrNull()

    /** True only when the library says so and the file is no longer at its old place. */
    private fun isTrashed(file: Ready): Boolean {
        val marked = runCatching { query(file.readable, MediaStore.MediaColumns.IS_TRASHED) == "1" }
            .getOrDefault(false)
        val gone = file.path != null && runCatching { Os.stat(file.path) }.isFailure
        return marked && (file.path == null || gone)
    }
}
