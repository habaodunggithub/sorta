package app.sorta.mobile

import android.Manifest
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.MediaStore.Files.FileColumns
import android.provider.Settings
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicBoolean

/** Only local storage: a cloud provider has no system Trash, and may download. */
const val LOCAL_STORAGE = "com.android.externalstorage.documents"

private const val PROGRESS_STEP = 100

/** Hidden files and folders, .git included, are never listed. */
fun isHidden(name: String) = name.startsWith(".")

/**
 * The places the user can add: folders of the media library (photos, videos, audio)
 * and folders chosen with the system picker (any file).
 */
class Sources(
    private val context: Context,
    private val registry: Registry,
    private val screens: SystemScreens,
) {
    private val resolver = context.contentResolver

    /** "full", "partial" (the user picked some photos) or "none". */
    fun access(): String {
        fun granted(name: String) =
            ContextCompat.checkSelfPermission(context, name) == PackageManager.PERMISSION_GRANTED
        if (Build.VERSION.SDK_INT < 33) {
            return if (granted(Manifest.permission.READ_EXTERNAL_STORAGE)) "full" else "none"
        }
        val images = granted(Manifest.permission.READ_MEDIA_IMAGES)
        val videos = granted(Manifest.permission.READ_MEDIA_VIDEO)
        val selected = Build.VERSION.SDK_INT >= 34 &&
            granted(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED)
        return when {
            images && videos -> "full"
            images || videos || selected || granted(Manifest.permission.READ_MEDIA_AUDIO) ->
                "partial"
            else -> "none"
        }
    }

    fun requestAccess(): String {
        if (access() == "full") return "full"
        val names = when {
            Build.VERSION.SDK_INT >= 34 -> arrayOf(
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_VIDEO,
                Manifest.permission.READ_MEDIA_AUDIO,
                Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED,
            )
            Build.VERSION.SDK_INT >= 33 -> arrayOf(
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_VIDEO,
                Manifest.permission.READ_MEDIA_AUDIO,
            )
            else -> arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
        }
        screens.requestPermissions(names)
        return access()
    }

    /** True when the user let Sorta see every file, not only photos, videos and audio. */
    fun allFiles(): Boolean = Environment.isExternalStorageManager()

    /** False when the app was built without the permission. */
    private fun canAskAllFiles(): Boolean = context.packageManager
        .getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS)
        .requestedPermissions.orEmpty()
        .contains(Manifest.permission.MANAGE_EXTERNAL_STORAGE)

    /** What the device currently lets Sorta do. */
    fun state(): JSONObject = JSONObject()
        .put("media", access())
        .put("allFiles", allFiles())
        .put("canAskAllFiles", canAskAllFiles())

    /** Opens the system setting; returns what is allowed once the user is back. */
    fun requestAllFiles(): JSONObject {
        if (!allFiles() && canAskAllFiles()) {
            screens.visit(
                Intent(
                    Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                    Uri.fromParts("package", context.packageName, null),
                ),
            )
        }
        return state()
    }

    /** Folders of the media library, with how many files each holds. */
    fun albums(): JSONArray {
        val counts = sortedMapOf<Pair<String, String>, Int>(
            compareBy<Pair<String, String>>({ it.second.lowercase() }, { it.first }),
        )
        for (volume in MediaStore.getExternalVolumeNames(context)) {
            resolver.query(
                MediaStore.Files.getContentUri(volume),
                arrayOf(FileColumns.RELATIVE_PATH, FileColumns.DISPLAY_NAME),
                FILES_ONLY,
                null,
                null,
            )?.use { row ->
                while (row.moveToNext()) {
                    val directory = row.getString(0).orEmpty().trim('/')
                    val name = row.getString(1) ?: continue
                    if (directory.isEmpty() || isHidden(name)) continue
                    val parts = directory.split('/')
                    // App folders under Android/ belong to those apps.
                    if (parts.any(::isHidden) || parts.first() == "Android") continue
                    counts.merge(volume to directory, 1, Int::plus)
                }
            }
        }
        return JSONArray().apply {
            counts.forEach { (key, count) ->
                put(JSONObject().put("volume", key.first).put("path", key.second).put("count", count))
            }
        }
    }

    /** A folder chosen in the system picker; only read access is kept. */
    fun pickFolder(): JSONObject? {
        val tree = screens.pickTree() ?: return null
        fun problem(reason: String) = JSONObject().put("problem", reason)
        if (tree.authority != LOCAL_STORAGE) return problem("Choose a folder on this device.")
        val root = DocumentsContract.getTreeDocumentId(tree)
        val volume = root.substringBefore(':')
        val path = root.substringAfter(':', "").trim('/')
        if (path.isEmpty()) return problem("This folder is too broad. Choose a folder inside it.")
        val parts = path.split('/')
        if (parts.any(::isHidden)) return problem("Hidden folders cannot be added.")
        if (parts.first() == "Android") return problem("System folders cannot be added.")
        resolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        return JSONObject()
            .put("treeUri", tree.toString())
            .put("volume", volumeName(volume))
            .put("path", path)
            .put("name", parts.last())
    }

    fun releaseFolder(treeUri: String) {
        // Fails when the grant is already gone, which is the wanted state.
        runCatching {
            resolver.releasePersistableUriPermission(
                Uri.parse(treeUri),
                Intent.FLAG_GRANT_READ_URI_PERMISSION,
            )
        }
    }

    /**
     * Lists every file of the given sources. A source that cannot be read is
     * reported as unavailable, so what was known about it is kept.
     */
    fun scan(
        sources: JSONArray,
        cancelled: AtomicBoolean,
        onProgress: (Int, Int) -> Unit,
    ): JSONObject {
        var found = 0
        // The media library knows how much there is; a picked folder does not.
        val known = (0 until sources.length()).all {
            sources.getJSONObject(it).getString("kind") == "media"
        }
        var total = 0
        val expect = { count: Int -> if (known) total += count }
        val tick = {
            if (cancelled.get()) throw ScanCancelled()
            found += 1
            if (found % PROGRESS_STEP == 0) onProgress(found, total)
        }
        val results = JSONArray()
        onProgress(0, 0)
        try {
            for (index in 0 until sources.length()) {
                val source = sources.getJSONObject(index)
                val id = source.getString("id")
                val media = source.getString("kind") == "media"
                val entries = try {
                    if (media) scanMedia(source, expect, tick) else scanTree(source, tick)
                } catch (cancel: ScanCancelled) {
                    throw cancel
                } catch (_: Exception) {
                    null
                }
                results.put(
                    JSONObject().put("id", id).put("available", entries != null).put(
                        "files",
                        JSONArray().apply { entries?.forEach { put(it.json) } },
                    ),
                )
                if (entries != null) registry.replace("$id/", entries.map { it.entry })
            }
        } catch (_: ScanCancelled) {
            return JSONObject().put("cancelled", true)
        }
        return JSONObject().put("cancelled", false).put("sources", results)
    }

    private class ScanCancelled : RuntimeException()

    private class Found(val entry: Entry, val json: JSONObject)

    private fun found(
        entry: Entry,
        relativePath: String,
        modifiedMs: Long,
        width: Int = 0,
        height: Int = 0,
    ) = Found(
        entry,
        entry.identity.putInto(JSONObject())
            .put("id", entry.id)
            .put("name", entry.name)
            .put("relativePath", relativePath)
            .put("modifiedMs", modifiedMs)
            .put("width", width)
            .put("height", height),
    )

    /**
     * `path` is a directory on the volume, listing every file Android lets us see
     * there, or empty for all photos, videos and audio.
     */
    private fun scanMedia(
        source: JSONObject,
        expect: (Int) -> Unit,
        tick: () -> Unit,
    ): List<Found> {
        if (access() == "none" && !allFiles()) {
            throw SecurityException("No access to the media library")
        }
        val sourceId = source.getString("id")
        val path = source.getString("path")
        val wanted = source.optString("volume")
        val volumes = if (path.isEmpty()) {
            MediaStore.getExternalVolumeNames(context)
        } else {
            setOf(wanted)
        }
        val columns = arrayOf(
            FileColumns._ID,
            FileColumns.DISPLAY_NAME,
            FileColumns.RELATIVE_PATH,
            FileColumns.DATA,
            FileColumns.SIZE,
            FileColumns.DATE_MODIFIED,
            FileColumns.MEDIA_TYPE,
            FileColumns.MIME_TYPE,
            FileColumns.WIDTH,
            FileColumns.HEIGHT,
            FileColumns.ORIENTATION,
        )
        val entries = mutableListOf<Found>()
        for (volume in volumes) {
            var selection = if (path.isEmpty()) MEDIA_ONLY else FILES_ONLY
            var arguments: Array<String>? = null
            if (path.isNotEmpty()) {
                selection += " AND ${FileColumns.RELATIVE_PATH} LIKE ? ESCAPE '\\'"
                arguments = arrayOf(path.replace(Regex("[\\\\%_]"), "\\\\$0") + "/%")
            }
            val dev = "$volume@${MediaStore.getVersion(context, volume)}"
            val cursor = resolver.query(
                MediaStore.Files.getContentUri(volume),
                columns,
                selection,
                arguments,
                null,
            ) ?: throw IllegalStateException("The media library did not answer")
            cursor.use { row ->
                expect(row.count)
                while (row.moveToNext()) {
                    val name = row.getString(1) ?: continue
                    val directory = row.getString(2).orEmpty().trim('/')
                    if (isHidden(name) || directory.split('/').any(::isHidden)) continue
                    // LIKE ignores case; the folder name must match exactly.
                    if (path.isNotEmpty() && directory != path && !directory.startsWith("$path/")) {
                        continue
                    }
                    tick()
                    val mediaId = row.getLong(0)
                    val identity = registry.of(
                        row.getString(3),
                        row.getLong(4),
                        row.getLong(5),
                        mediaId,
                        dev,
                    ) ?: continue
                    var mediaType = row.getInt(6)
                    val collection = when (mediaType) {
                        FileColumns.MEDIA_TYPE_IMAGE -> MediaStore.Images.Media.getContentUri(volume)
                        FileColumns.MEDIA_TYPE_VIDEO -> MediaStore.Video.Media.getContentUri(volume)
                        FileColumns.MEDIA_TYPE_AUDIO -> MediaStore.Audio.Media.getContentUri(volume)
                        else -> {
                            mediaType = FileColumns.MEDIA_TYPE_NONE
                            MediaStore.Files.getContentUri(volume)
                        }
                    }
                    val entry = Entry(
                        "$sourceId/$volume/$mediaId",
                        ContentUris.withAppendedId(collection, mediaId),
                        library = true,
                        mediaType = mediaType,
                        name = name,
                        mime = row.getString(7),
                        volume = volume,
                        directory = directory,
                        identity = identity,
                    )
                    val below = if (path.isEmpty()) {
                        directory
                    } else {
                        directory.removePrefix(path).trim('/')
                    }
                    val turned = row.getInt(10) % 180 != 0
                    entries += found(
                        entry,
                        if (below.isEmpty()) name else "$below/$name",
                        row.getLong(5) * 1000,
                        width = row.getInt(if (turned) 9 else 8),
                        height = row.getInt(if (turned) 8 else 9),
                    )
                }
            }
        }
        return entries
    }

    private fun scanTree(source: JSONObject, tick: () -> Unit): List<Found> {
        val sourceId = source.getString("id")
        val tree = Uri.parse(source.getString("treeUri"))
        val volume = source.getString("volume")
        val path = source.getString("path")
        val columns = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE,
            DocumentsContract.Document.COLUMN_LAST_MODIFIED,
        )
        val entries = mutableListOf<Found>()
        val pending = ArrayDeque<Pair<String, String>>()
        pending.add(DocumentsContract.getTreeDocumentId(tree) to "")
        while (pending.isNotEmpty()) {
            val (documentId, below) = pending.removeLast()
            val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, documentId)
            val cursor = resolver.query(children, columns, null, null, null)
                ?: throw IllegalStateException("This folder cannot be read")
            cursor.use { row ->
                while (row.moveToNext()) {
                    val child = row.getString(0)
                    val name = row.getString(1) ?: continue
                    if (isHidden(name)) continue
                    val relative = if (below.isEmpty()) name else "$below/$name"
                    if (row.getString(2) == DocumentsContract.Document.MIME_TYPE_DIR) {
                        pending.add(child to relative)
                        continue
                    }
                    tick()
                    val uri = DocumentsContract.buildDocumentUriUsingTree(tree, child)
                    val modified = row.getLong(4)
                    val identity = registry.document(uri, "tree@$volume") ?: continue
                    val entry = Entry(
                        "$sourceId/$child",
                        uri,
                        library = false,
                        mediaType = FileColumns.MEDIA_TYPE_NONE,
                        name = name,
                        mime = row.getString(2),
                        volume = volume,
                        directory = if (below.isEmpty()) path else "$path/$below",
                        identity = identity,
                    )
                    entries += found(entry, relative, modified)
                }
            }
        }
        return entries
    }

    private companion object {
        /** Folders have no type; every file has one. */
        const val FILES_ONLY = "${FileColumns.MIME_TYPE} IS NOT NULL"

        val MEDIA_ONLY = "${FileColumns.MEDIA_TYPE} IN (" +
            listOf(
                FileColumns.MEDIA_TYPE_IMAGE,
                FileColumns.MEDIA_TYPE_VIDEO,
                FileColumns.MEDIA_TYPE_AUDIO,
            ).joinToString() + ")"
    }
}

/** Storage id of a document ("primary", "1A2B-3C4D") as MediaStore names the volume. */
fun volumeName(storage: String): String =
    if (storage == "primary") MediaStore.VOLUME_EXTERNAL_PRIMARY else storage.lowercase()

/** And the other way round, to build document ids. */
fun storageId(volume: String): String =
    if (volume == MediaStore.VOLUME_EXTERNAL_PRIMARY) "primary" else volume.uppercase()
