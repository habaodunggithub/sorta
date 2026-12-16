import Foundation
import Photos
import WebKit

let SCHEME = "sorta"
let ORIGIN = "\(SCHEME)://app"

private let PAGE_CSP = "default-src 'self' \(SCHEME):; " +
    // WebAssembly image codecs used by pdf.js.
    "script-src 'self' \(SCHEME): 'wasm-unsafe-eval'; " +
    "img-src 'self' \(SCHEME): blob: data:; media-src 'self' \(SCHEME): blob:; " +
    "style-src 'self' \(SCHEME): 'unsafe-inline'; font-src 'self' \(SCHEME): data:; " +
    "worker-src 'self' \(SCHEME): blob:; connect-src 'self' \(SCHEME):; object-src 'none'; base-uri 'none'"

private let FILE_CSP = "sandbox; default-src 'none'; style-src 'unsafe-inline'"

/** Longest side of a picture on a card, of one opened in full, and in a grid. */
private let CARD_SIDE = 2048
private let FULL_SIDE = 4096
private let THUMB_SIDE = 384
/** Bytes handed to the web view at a time. */
private let CHUNK = 1 << 20

private let TYPES: [String: String] = [
    "html": "text/html", "js": "text/javascript", "mjs": "text/javascript", "css": "text/css",
    "wasm": "application/wasm", "woff2": "font/woff2", "json": "application/json", "txt": "text/plain",
    "bcmap": "application/octet-stream", "pfb": "application/octet-stream",
    "jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png", "gif": "image/gif",
    "webp": "image/webp", "bmp": "image/bmp", "svg": "image/svg+xml", "avif": "image/avif",
    "mp4": "video/mp4", "m4v": "video/mp4", "mov": "video/quicktime", "3gp": "video/3gpp",
    "mp3": "audio/mpeg", "m4a": "audio/mp4", "aac": "audio/aac", "wav": "audio/wav",
    "aiff": "audio/aiff", "flac": "audio/flac", "pdf": "application/pdf",
]

/**
 * Serves the bundled interface and, by ID only, the files found by a scan.
 * Nothing is ever loaded from a network.
 *
 *   /_sorta/file/<id>    the file itself (HEIC as JPEG)
 *   /_sorta/card/<id>    a picture no larger than a card needs
 *   /_sorta/thumb/<id>   a small picture of a photo or video
 */
final class SchemeHandler: NSObject, WKURLSchemeHandler {
    private let registry: Registry
    private let web: URL
    private let queue = DispatchQueue(label: "app.sorta.content", qos: .userInitiated, attributes: .concurrent)
    /** Tasks WebKit stopped; answering one of them would raise an exception. Main thread only. */
    private var stopped = Set<ObjectIdentifier>()
    /** One video is copied out of the library at a time. */
    private let videoLock = NSLock()
    /**
     * Videos checked a moment ago. A player reads a video in many small parts,
     * and asking the library again for each one made playback stall.
     */
    private var checkedVideos: [String: (url: URL, type: String, until: Date)] = [:]
    private let checkedLock = NSLock()
    private static let checkedFor: TimeInterval = 60

    private func checkedVideo(_ id: String) -> (url: URL, type: String)? {
        checkedLock.lock()
        defer { checkedLock.unlock() }
        guard let hit = checkedVideos[id], hit.until > Date() else { return nil }
        checkedVideos[id] = (hit.url, hit.type, Date().addingTimeInterval(Self.checkedFor))
        return (hit.url, hit.type)
    }

    init(registry: Registry) {
        self.registry = registry
        web = Bundle.main.url(forResource: "web", withExtension: nil)!
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.host == "app" else { return fail(task) }
        let path = url.path
        let range = task.request.value(forHTTPHeaderField: "Range")
        queue.async {
            if path.hasPrefix("/_sorta/file/") {
                self.file(task, id: String(path.dropFirst("/_sorta/file/".count)), range: range)
            } else if path.hasPrefix("/_sorta/card/") {
                self.card(task, id: String(path.dropFirst("/_sorta/card/".count)))
            } else if path.hasPrefix("/_sorta/thumb/") {
                self.picture(task, id: String(path.dropFirst("/_sorta/thumb/".count)), side: THUMB_SIDE)
            } else {
                self.asset(task, path: path)
            }
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
        stopped.insert(ObjectIdentifier(task))
    }

    // MARK: Answers

    private func onMain(_ task: WKURLSchemeTask, _ body: @escaping () -> Void) {
        DispatchQueue.main.async {
            guard !self.stopped.contains(ObjectIdentifier(task)) else { return }
            body()
        }
    }

    private func isStopped(_ task: WKURLSchemeTask) -> Bool {
        DispatchQueue.main.sync { stopped.contains(ObjectIdentifier(task)) }
    }

    private func fail(_ task: WKURLSchemeTask) {
        let answer = { () in
            let response = HTTPURLResponse(url: task.request.url ?? URL(string: ORIGIN)!, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: [:])!
            task.didReceive(response)
            task.didFinish()
        }
        if Thread.isMainThread {
            if !stopped.contains(ObjectIdentifier(task)) { answer() }
        } else {
            onMain(task, answer)
        }
    }

    private func respond(_ task: WKURLSchemeTask, status: Int = 200, type: String, headers: [String: String], data: Data) {
        var fields = headers
        fields["Content-Type"] = type
        fields["Content-Length"] = String(data.count)
        onMain(task) {
            task.didReceive(HTTPURLResponse(url: task.request.url!, statusCode: status, httpVersion: "HTTP/1.1", headerFields: fields)!)
            task.didReceive(data)
            task.didFinish()
        }
    }

    // MARK: The interface

    private func asset(_ task: WKURLSchemeTask, path: String) {
        let name = path.isEmpty || path == "/" ? "index.html" : String(path.drop { $0 == "/" })
        guard !name.split(separator: "/").contains("..") else { return fail(task) }
        let url = web.appendingPathComponent(name)
        guard let data = try? Data(contentsOf: url) else { return fail(task) }
        let type = TYPES[name.fileExtension] ?? "application/octet-stream"
        respond(task, type: type, headers: ["Content-Security-Policy": PAGE_CSP], data: data)
    }

    // MARK: Files by ID

    /** The file, if it is still the one that was scanned. URL.path is already decoded. */
    private func unchanged(_ id: String) -> Entry? {
        guard let entry = registry[id], entry.unchanged else { return nil }
        return entry
    }

    private func file(_ task: WKURLSchemeTask, id: String, range: String?) {
        if let video = checkedVideo(id) { return stream(task, url: video.url, type: video.type, range: range) }
        guard let entry = unchanged(id) else {
            NSLog("Sorta file %@: unknown or changed", id)
            return fail(task)
        }
        let ext = entry.name.fileExtension
        if ext == "heic" || ext == "heif" { return picture(task, entry: entry, side: FULL_SIDE) }
        switch entry.location {
        case let .file(url):
            stream(task, url: url, type: TYPES[ext] ?? "application/octet-stream", range: range)
        case .asset:
            guard let asset = entry.asset else { return fail(task) }
            if asset.mediaType == .video {
                guard let url = videoFile(of: entry, asset: asset) else { return fail(task) }
                let type = TYPES[url.pathExtension.lowercased()] ?? "video/mp4"
                checkedLock.lock()
                checkedVideos[id] = (url, type, Date().addingTimeInterval(Self.checkedFor))
                checkedLock.unlock()
                stream(task, url: url, type: type, range: range)
            } else {
                picture(task, entry: entry, side: FULL_SIDE)
            }
        }
    }

    /**
     * The video, copied out of the library: the file Photos keeps cannot always
     * be read by another app. Only the last few copies are kept.
     */
    private func videoFile(of entry: Entry, asset: PHAsset) -> URL? {
        guard let resource = Content.primary(asset) else { return nil }
        let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("videos", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let ext = (resource.originalFilename as NSString).pathExtension.lowercased()
        let key = "\(entry.id)|\(entry.identity.mtimeNs)".data(using: .utf8)!.base64EncodedString()
            .replacingOccurrences(of: "/", with: "_")
        let copy = folder.appendingPathComponent("\(key).\(ext.isEmpty ? "mov" : ext)")
        videoLock.lock()
        defer { videoLock.unlock() }
        if FileManager.default.fileExists(atPath: copy.path) {
            try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: copy.path)
            return copy
        }
        let options = PHAssetResourceRequestOptions()
        options.isNetworkAccessAllowed = true
        let done = DispatchSemaphore(value: 0)
        var failure: Error?
        PHAssetResourceManager.default().writeData(for: resource, toFile: copy, options: options) { error in
            failure = error
            done.signal()
        }
        done.wait()
        if let failure {
            NSLog("Sorta video copy failed: %@", String(describing: failure))
            try? FileManager.default.removeItem(at: copy)
            return nil
        }
        // Keep the three most recently played.
        let keys: [URLResourceKey] = [.contentModificationDateKey]
        let copies = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: keys)) ?? []
        let old = copies.sorted {
            let a = (try? $0.resourceValues(forKeys: Set(keys)).contentModificationDate) ?? .distantPast
            let b = (try? $1.resourceValues(forKeys: Set(keys)).contentModificationDate) ?? .distantPast
            return a > b
        }.dropFirst(3)
        old.forEach { try? FileManager.default.removeItem(at: $0) }
        return copy
    }

    /** A file, or the part of it asked for, handed over a chunk at a time. */
    private func stream(_ task: WKURLSchemeTask, url: URL, type: String, range: String?) {
        guard let handle = try? FileHandle(forReadingFrom: url),
              let size = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize.map(Int64.init) ?? 0
        else {
            NSLog("Sorta file %@ cannot be read", url.path)
            return fail(task)
        }
        var start: Int64 = 0
        var end: Int64 = max(size - 1, 0)
        var status = 200
        var headers = [
            "Content-Security-Policy": FILE_CSP,
            "X-Content-Type-Options": "nosniff",
            "Accept-Ranges": "bytes",
        ]
        if let range, size > 0, let (from, to) = Self.parse(range: range, size: size) {
            start = from
            end = to
            status = 206
            headers["Content-Range"] = "bytes \(start)-\(end)/\(size)"
        }
        let length = size == 0 ? 0 : end - start + 1
        headers["Content-Type"] = type
        headers["Content-Length"] = String(length)
        let response = HTTPURLResponse(url: task.request.url!, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!
        onMain(task) { task.didReceive(response) }
        do {
            try handle.seek(toOffset: UInt64(start))
            var left = length
            while left > 0 {
                if isStopped(task) { break }
                guard let chunk = try handle.read(upToCount: Int(min(Int64(CHUNK), left))), !chunk.isEmpty else { break }
                left -= Int64(chunk.count)
                onMain(task) { task.didReceive(chunk) }
            }
            try handle.close()
            onMain(task) { task.didFinish() }
        } catch {
            try? handle.close()
            onMain(task) { task.didFailWithError(error) }
        }
    }

    /** "bytes=a-b", "bytes=a-" or "bytes=-n", within the file. */
    static func parse(range: String, size: Int64) -> (Int64, Int64)? {
        guard range.hasPrefix("bytes="), !range.contains(",") else { return nil }
        let parts = range.dropFirst("bytes=".count).split(separator: "-", omittingEmptySubsequences: false)
        guard parts.count == 2 else { return nil }
        let from = Int64(parts[0])
        let to = Int64(parts[1])
        let start: Int64
        let end: Int64
        switch (from, to) {
        case let (from?, to?): (start, end) = (from, min(to, size - 1))
        case let (from?, nil): (start, end) = (from, size - 1)
        case let (nil, last?): (start, end) = (max(0, size - last), size - 1)
        default: return nil
        }
        return start <= end ? (start, end) : nil
    }

    private func card(_ task: WKURLSchemeTask, id: String) {
        guard let entry = unchanged(id) else { return fail(task) }
        switch entry.name.fileExtension {
        case "jpg", "jpeg":
            if case let .file(url) = entry.location, Pictures.longestSide(of: url) <= CARD_SIDE {
                return stream(task, url: url, type: "image/jpeg", range: nil)
            }
            picture(task, entry: entry, side: CARD_SIDE)
        case "png", "gif", "webp", "bmp", "svg", "avif":
            // Animations and transparency are kept as they are.
            if case .file = entry.location { return file(task, id: id, range: nil) }
            picture(task, entry: entry, side: CARD_SIDE)
        default:
            // HEIC, photos of the library, and a still frame of a video until it is played.
            picture(task, entry: entry, side: CARD_SIDE)
        }
    }

    private func picture(_ task: WKURLSchemeTask, id: String, side: Int) {
        guard let entry = unchanged(id) else { return fail(task) }
        picture(task, entry: entry, side: side)
    }

    private func picture(_ task: WKURLSchemeTask, entry: Entry, side: Int) {
        guard let data = Pictures.jpeg(entry, side: side) else { return fail(task) }
        respond(task, type: "image/jpeg", headers: ["Content-Security-Policy": FILE_CSP], data: data)
    }
}
