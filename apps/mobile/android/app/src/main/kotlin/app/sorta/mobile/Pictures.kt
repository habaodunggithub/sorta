package app.sorta.mobile

import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.media.MediaMetadataRetriever
import android.net.Uri
import java.io.ByteArrayOutputStream
import java.io.File
import java.security.MessageDigest

/**
 * JPEG versions of pictures, made with the device's own decoders: HEIC for the
 * page to show at all, and smaller copies so that large photos stay smooth. They
 * are cached until the file changes, the user clears the cache, or the cache is
 * full; then the copies unused the longest go first.
 */
object Pictures {
    private const val QUALITY = 90
    private const val FOLDER = "pictures"

    private const val LIMIT = 256L * 1024 * 1024

    /** Bytes in the cache; -1 until counted. */
    private var used = -1L

    /** `side` is the longest side of the result, at most. */
    fun jpeg(context: Context, entry: Entry, side: Int): File {
        val key = "${entry.id}|${entry.identity.size}|${entry.identity.mtimeNs}|$side"
        val name = MessageDigest.getInstance("SHA-1").digest(key.toByteArray())
            .joinToString("") { "%02x".format(it) }
        val folder = File(context.cacheDir, FOLDER).apply { mkdirs() }
        val target = File(folder, "$name.jpg")
        if (target.length() > 0) {
            target.setLastModified(System.currentTimeMillis())
            return target
        }

        val video = entry.mime?.startsWith("video/") == true
        val bitmap = if (video) frame(context, entry.uri, side) else still(context, entry.uri, side)
        val bytes = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.JPEG, QUALITY, bytes)
        bitmap.recycle()
        // Written whole, then renamed: a half written picture must never be served.
        val partial = File.createTempFile(name, ".part", folder)
        partial.writeBytes(bytes.toByteArray())
        partial.renameTo(target)
        added(folder, target)
        return target
    }

    /** Makes room, counting the folder only once. `keep` is the copy just made. */
    @Synchronized
    private fun added(folder: File, keep: File) {
        used = if (used < 0) {
            folder.listFiles().orEmpty().sumOf { it.length() }
        } else {
            used + keep.length()
        }
        if (used <= LIMIT) return
        for (file in folder.listFiles().orEmpty().sortedBy { it.lastModified() }) {
            if (file == keep) continue
            val length = file.length()
            if (file.delete()) used -= length
            if (used <= LIMIT * 3 / 4) return
        }
    }

    /** Turned as its EXIF data says. */
    private fun still(context: Context, uri: Uri, side: Int): Bitmap =
        ImageDecoder.decodeBitmap(
            ImageDecoder.createSource(context.contentResolver, uri),
        ) { decoder, info, _ ->
            val width = info.size.width
            val height = info.size.height
            val scale = minOf(1f, side.toFloat() / maxOf(width, height))
            decoder.setTargetSize(
                maxOf(1, (width * scale).toInt()),
                maxOf(1, (height * scale).toInt()),
            )
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
        }

    private fun frame(context: Context, uri: Uri, side: Int): Bitmap {
        val reader = MediaMetadataRetriever()
        try {
            reader.setDataSource(context, uri)
            return reader.getScaledFrameAtTime(
                100_000,
                MediaMetadataRetriever.OPTION_CLOSEST_SYNC,
                side,
                side,
            ) ?: throw IllegalStateException("No frame in this video")
        } finally {
            reader.release()
        }
    }

    @Synchronized
    fun clear(context: Context) {
        File(context.cacheDir, FOLDER).deleteRecursively()
        used = -1
    }
}
