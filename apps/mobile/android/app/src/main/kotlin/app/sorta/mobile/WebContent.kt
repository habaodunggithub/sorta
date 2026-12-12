package app.sorta.mobile

import android.content.Context
import android.graphics.BitmapFactory
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.ByteArrayInputStream
import java.io.File
import java.io.InputStream

private const val PAGE_CSP = "default-src 'self'; " +
    // WebAssembly image codecs used by pdf.js.
    "script-src 'self' 'wasm-unsafe-eval'; " +
    "img-src 'self' blob: data:; media-src 'self' blob:; " +
    "style-src 'self' 'unsafe-inline'; font-src 'self' data:; " +
    "worker-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'"

private const val FILE_CSP = "sandbox; default-src 'none'; style-src 'unsafe-inline'"

/** Longest side of a picture on a card, and of one opened in full. */
private const val CARD_SIDE = 2048
private const val FULL_SIDE = 4096

private val TYPES = mapOf(
    "html" to "text/html",
    "js" to "text/javascript",
    "mjs" to "text/javascript",
    "css" to "text/css",
    "wasm" to "application/wasm",
    "woff2" to "font/woff2",
    "jpg" to "image/jpeg",
    "jpeg" to "image/jpeg",
    "png" to "image/png",
    "gif" to "image/gif",
    "webp" to "image/webp",
    "bmp" to "image/bmp",
    "svg" to "image/svg+xml",
    "avif" to "image/avif",
    "mp4" to "video/mp4",
    "m4v" to "video/mp4",
    "mov" to "video/mp4",
    "3gp" to "video/3gpp",
    "webm" to "video/webm",
    "mkv" to "video/x-matroska",
    "mp3" to "audio/mpeg",
    "m4a" to "audio/mp4",
    "aac" to "audio/aac",
    "wav" to "audio/wav",
    "ogg" to "audio/ogg",
    "opus" to "audio/ogg",
    "flac" to "audio/flac",
    "pdf" to "application/pdf",
)

private fun extensionOf(name: String) = name.substringAfterLast('.', "").lowercase()

/**
 * Serves the bundled interface and, by ID only, the files found by a scan. Nothing
 * is ever loaded from a network; the app has no permission to use one.
 *
 *   /_sorta/file/<id>    the file itself (HEIC as JPEG)
 *   /_sorta/card/<id>    a picture no larger than a card needs
 *   /_sorta/thumb/<id>   a small picture of a photo or video
 */
class WebContent(
    private val context: Context,
    private val registry: Registry,
) : WebViewClient() {
    /** The page never navigates anywhere else. */
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

    override fun shouldInterceptRequest(
        view: WebView,
        request: WebResourceRequest,
    ): WebResourceResponse {
        val url = request.url
        if (url.scheme != "https" || url.host != HOST) return notFound()
        val path = url.path.orEmpty()
        return try {
            when {
                path.startsWith("/_sorta/file/") ->
                    file(path.removePrefix("/_sorta/file/"), request.requestHeaders["Range"])
                path.startsWith("/_sorta/card/") -> card(path.removePrefix("/_sorta/card/"))
                path.startsWith("/_sorta/thumb/") -> thumbnail(path.removePrefix("/_sorta/thumb/"))
                else -> asset(path)
            }
        } catch (_: Exception) {
            notFound()
        }
    }

    private fun asset(path: String): WebResourceResponse {
        val name = path.trimStart('/').ifEmpty { "index.html" }
        if (name.split('/').any { it == ".." }) return notFound()
        val type = TYPES[extensionOf(name)] ?: "application/octet-stream"
        return respond(
            type,
            context.assets.open("web/$name"),
            mapOf("Content-Security-Policy" to PAGE_CSP),
        )
    }

    /** The file, if it is still the one that was scanned. */
    private fun unchanged(id: String): Entry? =
        registry[id]?.takeIf { registry.current(it) == it.identity }

    private fun file(id: String, range: String?): WebResourceResponse {
        val entry = unchanged(id) ?: return notFound()
        val extension = extensionOf(entry.name)
        if (extension == "heic" || extension == "heif") return picture(entry, FULL_SIDE)

        val size = entry.identity.size
        val stream = context.contentResolver.openInputStream(entry.uri) ?: return notFound()
        val type = TYPES[extension] ?: "application/octet-stream"
        val headers = mutableMapOf(
            "Content-Security-Policy" to FILE_CSP,
            "X-Content-Type-Options" to "nosniff",
            "Accept-Ranges" to "bytes",
        )
        // The web view skips to the start of the range itself, so the whole stream is
        // returned; only the headers describe the part.
        val match = range?.let { Regex("""^bytes=(\d*)-(\d*)$""").find(it) }
        if (match != null && size > 0) {
            val (from, to) = match.destructured
            if (from.isNotEmpty() || to.isNotEmpty()) {
                val start = if (from.isNotEmpty()) from.toLong() else maxOf(0, size - to.toLong())
                val end = if (from.isNotEmpty() && to.isNotEmpty()) {
                    minOf(to.toLong(), size - 1)
                } else {
                    size - 1
                }
                if (start <= end) {
                    headers["Content-Range"] = "bytes $start-$end/$size"
                    headers["Content-Length"] = (end - start + 1).toString()
                    return respond(type, stream, headers, 206, "Partial Content")
                }
            }
        }
        headers["Content-Length"] = size.toString()
        return respond(type, stream, headers)
    }

    private fun card(id: String): WebResourceResponse {
        val entry = unchanged(id) ?: return notFound()
        return when (extensionOf(entry.name)) {
            "heic", "heif" -> picture(entry, CARD_SIDE)
            "jpg", "jpeg" -> if (longestSide(entry) > CARD_SIDE) {
                picture(entry, CARD_SIDE)
            } else {
                file(id, null)
            }
            // A still frame, shown until the video is played.
            "mp4", "m4v", "mov", "3gp", "webm", "mkv" -> picture(entry, CARD_SIDE)
            // Animations and transparency are kept as they are.
            else -> file(id, null)
        }
    }

    private fun longestSide(entry: Entry): Int {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(entry.uri)?.use {
            BitmapFactory.decodeStream(it, null, bounds)
        }
        return maxOf(bounds.outWidth, bounds.outHeight)
    }

    private fun thumbnail(id: String): WebResourceResponse {
        val entry = unchanged(id) ?: return notFound()
        return picture(entry, 384)
    }

    private fun picture(entry: Entry, side: Int): WebResourceResponse {
        val file: File = Pictures.jpeg(context, entry, side)
        return respond(
            "image/jpeg",
            file.inputStream(),
            mapOf(
                "Content-Security-Policy" to FILE_CSP,
                "Content-Length" to file.length().toString(),
            ),
        )
    }

    private fun respond(
        type: String,
        stream: InputStream,
        headers: Map<String, String>,
        status: Int = 200,
        reason: String = "OK",
    ) = WebResourceResponse(
        type,
        if (type.startsWith("text/")) "utf-8" else null,
        status,
        reason,
        headers,
        stream,
    )

    private fun notFound() = WebResourceResponse(
        "text/plain",
        "utf-8",
        404,
        "Not Found",
        emptyMap(),
        ByteArrayInputStream(ByteArray(0)),
    )

    companion object {
        const val HOST = "appassets.androidplatform.net"
        const val ORIGIN = "https://$HOST"
    }
}
