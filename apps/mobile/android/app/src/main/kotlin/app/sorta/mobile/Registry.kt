package app.sorta.mobile

import android.content.Context
import android.net.Uri
import android.provider.MediaStore
import android.system.Os
import android.system.OsConstants
import android.system.StructStat
import org.json.JSONObject
import java.io.FileNotFoundException
import java.util.concurrent.ConcurrentHashMap

/** Enough to notice that a file was edited or replaced since it was reviewed. */
data class Identity(val size: Long, val mtimeNs: String, val ino: String, val dev: String) {
    fun putInto(json: JSONObject): JSONObject =
        json.put("size", size).put("mtimeNs", mtimeNs).put("ino", ino).put("dev", dev)

    companion object {
        fun of(stat: StructStat, dev: String) = Identity(
            stat.st_size,
            (stat.st_mtim.tv_sec * 1_000_000_000L + stat.st_mtim.tv_nsec).toString(),
            stat.st_ino.toString(),
            dev,
        )

        fun from(json: JSONObject) = Identity(
            json.getLong("size"),
            json.getString("mtimeNs"),
            json.getString("ino"),
            json.getString("dev"),
        )
    }
}

/** A file found by a scan of a folder the user added. */
data class Entry(
    val id: String,
    val uri: Uri,
    /** Found in the media library; otherwise a document in a picked folder. */
    val library: Boolean,
    /** MediaStore's media type; NONE for documents and other files. */
    val mediaType: Int,
    val name: String,
    val mime: String?,
    /** Storage volume, as MediaStore names it. */
    val volume: String,
    /** Directory on the volume, "/" separated, without a trailing "/". */
    val directory: String,
    @Volatile var identity: Identity,
)

/** The page names files by ID only; this is what an ID stands for. */
class Registry(private val context: Context) {
    private val entries = ConcurrentHashMap<String, Entry>()

    operator fun get(id: String): Entry? = entries[id]

    fun put(entry: Entry) {
        entries[entry.id] = entry
    }

    /** Replaces everything known from one source. */
    fun replace(prefix: String, found: List<Entry>) {
        entries.keys.removeAll { it.startsWith(prefix) }
        found.forEach(::put)
    }

    /** The file as it is now; null when it is gone, or in the Trash. */
    fun current(entry: Entry): Identity? =
        if (entry.library) record(entry) else document(entry.uri, entry.identity.dev)

    private fun record(entry: Entry): Identity? {
        val columns = arrayOf(
            MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.DATA,
            MediaStore.MediaColumns.DATE_MODIFIED,
            MediaStore.MediaColumns._ID,
        )
        return context.contentResolver.query(entry.uri, columns, null, null, null)?.use { row ->
            if (!row.moveToFirst()) return null
            of(row.getString(1), row.getLong(0), row.getLong(2), row.getLong(3), entry.identity.dev)
        }
    }

    /**
     * From the file itself where it can be read, else from the library's record.
     * Null for a folder, which the library lists next to files.
     */
    fun of(path: String?, size: Long, modifiedSeconds: Long, mediaId: Long, dev: String): Identity? {
        if (path != null) {
            runCatching { Os.stat(path) }.onSuccess {
                return if (OsConstants.S_ISDIR(it.st_mode)) null else Identity.of(it, dev)
            }
        }
        return Identity(size, (modifiedSeconds * 1_000_000_000L).toString(), "id:$mediaId", dev)
    }

    /** Identity of a document in a picked folder, from the open file. */
    fun document(uri: Uri, dev: String): Identity? = try {
        context.contentResolver.openFileDescriptor(uri, "r")?.use {
            Identity.of(Os.fstat(it.fileDescriptor), dev)
        }
    } catch (_: FileNotFoundException) {
        null
    } catch (_: SecurityException) {
        null
    } catch (_: IllegalArgumentException) {
        null
    }
}
