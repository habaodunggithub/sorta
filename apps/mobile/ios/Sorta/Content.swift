import CryptoKit
import Foundation
import Photos
import UniformTypeIdentifiers

private let MAX_ENTRIES = 50_000
private let MAX_READ = 32 * 1024 * 1024

/** Reading files: previews, hashes, containers, and handing a file to another app. */
final class Content {
    private let registry: Registry
    private let screens: Screens
    /** Containers picked only to look inside; never part of the library. */
    private var picked: [String: URL] = [:]
    private let lock = NSLock()

    init(registry: Registry, screens: Screens) {
        self.registry = registry
        self.screens = screens
    }

    private struct Unknown: LocalizedError {
        var errorDescription: String? { "Unknown file" }
    }

    /** A file Sorta can read directly: a picked container, or a file of a folder. */
    private func url(of handle: String) throws -> URL {
        lock.lock()
        let container = picked[handle]
        lock.unlock()
        if let container { return container }
        guard let url = registry[handle]?.fileURL else { throw Unknown() }
        return url
    }

    func text(_ id: String, limit: Int) -> String {
        guard let url = registry[id]?.fileURL, let handle = try? FileHandle(forReadingFrom: url) else { return "" }
        defer { try? handle.close() }
        let data = (try? handle.read(upToCount: limit)) ?? Data()
        return String(decoding: data, as: UTF8.self)
    }

    func sha256(_ id: String) -> Any {
        guard let entry = registry[id] else { return NSNull() }
        var hash = SHA256()
        switch entry.location {
        case let .file(url):
            guard let handle = try? FileHandle(forReadingFrom: url) else { return NSNull() }
            defer { try? handle.close() }
            while let chunk = try? handle.read(upToCount: 1 << 16), !chunk.isEmpty { hash.update(data: chunk) }
        case .asset:
            guard let asset = entry.asset, let resource = Content.primary(asset) else { return NSNull() }
            let options = PHAssetResourceRequestOptions()
            options.isNetworkAccessAllowed = true
            let done = DispatchSemaphore(value: 0)
            var failed = false
            PHAssetResourceManager.default().requestData(for: resource, options: options) { chunk in
                hash.update(data: chunk)
            } completionHandler: { error in
                failed = error != nil
                done.signal()
            }
            done.wait()
            if failed { return NSNull() }
        }
        return hash.finalize().map { String(format: "%02x", $0) }.joined()
    }

    /** The photo or video itself, not its paired or edited parts. */
    static func primary(_ asset: PHAsset) -> PHAssetResource? {
        let resources = PHAssetResource.assetResources(for: asset)
        let wanted: [PHAssetResourceType] = asset.mediaType == .video ? [.video, .fullSizeVideo] : [.photo, .fullSizePhoto]
        return resources.first { wanted.contains($0.type) } ?? resources.first
    }

    func size(_ handle: String) throws -> Int64 {
        let url = try url(of: handle)
        let values = try url.resourceValues(forKeys: [.fileSizeKey])
        return Int64(values.fileSize ?? 0)
    }

    /** Part of a file, for reading a ZIP's directory without loading the archive. Base64. */
    func readRange(_ handle: String, offset: Int64, length: Int) throws -> String {
        guard offset >= 0, length >= 0, length <= MAX_READ else { throw Unknown() }
        let file = try FileHandle(forReadingFrom: try url(of: handle))
        defer { try? file.close() }
        try file.seek(toOffset: UInt64(offset))
        return (try file.read(upToCount: length) ?? Data()).base64EncodedString()
    }

    /** A folder or ZIP the user picks, read-only. */
    func pickContainer(_ type: String) -> Any {
        if type == "zip" {
            guard let url = screens.pick([.zip]), url.startAccessingSecurityScopedResource() else { return NSNull() }
            lock.lock()
            let handle = "picked:\(picked.count)"
            picked[handle] = url
            lock.unlock()
            return ["name": url.lastPathComponent, "handle": handle]
        }
        guard let root = screens.pick([.folder]) else { return NSNull() }
        let scoped = root.startAccessingSecurityScopedResource()
        defer { if scoped { root.stopAccessingSecurityScopedResource() } }
        var entries: [[String: Any]] = []
        var skipped = false
        let rootPath = root.standardizedFileURL.path
        let walker = FileManager.default.enumerator(
            at: root,
            includingPropertiesForKeys: [.isDirectoryKey, .fileSizeKey, .isHiddenKey, .isSymbolicLinkKey],
            options: [],
            errorHandler: { _, _ in true }
        )
        while let url = walker?.nextObject() as? URL, entries.count < MAX_ENTRIES {
            let values = try? url.resourceValues(forKeys: [.isDirectoryKey, .fileSizeKey, .isHiddenKey, .isSymbolicLinkKey])
            if url.lastPathComponent.isHiddenName || values?.isHidden == true {
                skipped = true
                walker?.skipDescendants()
                continue
            }
            let path = url.standardizedFileURL.path
            guard path.hasPrefix(rootPath + "/") else { continue }
            let directory = values?.isDirectory == true && values?.isSymbolicLink != true
            entries.append([
                "path": String(path.dropFirst(rootPath.count + 1)),
                "directory": directory,
                "size": directory ? 0 : (values?.fileSize ?? 0),
            ])
        }
        let notes = [
            skipped ? "Hidden items are not listed." : nil,
            entries.count >= MAX_ENTRIES ? "Only the first \(MAX_ENTRIES) entries are listed." : nil,
        ].compactMap { $0 }
        return ["name": root.lastPathComponent, "entries": entries, "note": notes.joined(separator: " ")]
    }

    /** Offers the file to other apps through the share sheet. Returns why it was not, or nil. */
    func open(_ id: String) -> Any {
        guard let entry = registry[id], entry.current() != nil else { return "This file is no longer there" }
        switch entry.location {
        case let .file(url):
            if screens.share(url) { return NSNull() }
            return "The share sheet could not be shown"
        case .asset:
            // Photos are handed over as a copy of the original file.
            guard let asset = entry.asset, let resource = Content.primary(asset) else { return "This file is no longer there" }
            let folder = FileManager.default.temporaryDirectory.appendingPathComponent("open", isDirectory: true)
            try? FileManager.default.removeItem(at: folder)
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            let copy = folder.appendingPathComponent(resource.originalFilename)
            let options = PHAssetResourceRequestOptions()
            options.isNetworkAccessAllowed = true
            let done = DispatchSemaphore(value: 0)
            var failed = false
            PHAssetResourceManager.default().writeData(for: resource, toFile: copy, options: options) { error in
                failed = error != nil
                done.signal()
            }
            done.wait()
            if failed { return "This photo could not be read" }
            if screens.share(copy) { return NSNull() }
            return "The share sheet could not be shown"
        }
    }

    func clearCopies() {
        try? FileManager.default.removeItem(at: FileManager.default.temporaryDirectory.appendingPathComponent("open"))
    }
}
