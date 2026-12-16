import Foundation
import Photos

/** Enough to notice that a file was edited or replaced since it was reviewed. */
struct Identity: Equatable {
    let size: Int64
    let mtimeNs: String
    let ino: String
    let dev: String

    var json: [String: Any] { ["size": size, "mtimeNs": mtimeNs, "ino": ino, "dev": dev] }

    init(size: Int64, mtimeNs: String, ino: String, dev: String) {
        self.size = size
        self.mtimeNs = mtimeNs
        self.ino = ino
        self.dev = dev
    }

    init?(json: Any?) {
        guard let json = json as? [String: Any],
              let mtimeNs = json["mtimeNs"] as? String,
              let ino = json["ino"] as? String,
              let dev = json["dev"] as? String,
              let size = (json["size"] as? NSNumber)?.int64Value
        else { return nil }
        self.init(size: size, mtimeNs: mtimeNs, ino: ino, dev: dev)
    }

    /** A file as it is on the disk; never follows a link. */
    static func of(file url: URL) -> Identity? {
        var info = stat()
        guard lstat(url.path, &info) == 0, (info.st_mode & S_IFMT) == S_IFREG else { return nil }
        let ns = Int64(info.st_mtimespec.tv_sec) * 1_000_000_000 + Int64(info.st_mtimespec.tv_nsec)
        return Identity(size: Int64(info.st_size), mtimeNs: String(ns), ino: String(info.st_ino), dev: String(info.st_dev))
    }

    /** A photo or video of the library: its size and the time it was last edited. */
    static func of(asset: PHAsset) -> Identity {
        let size = PHAssetResource.assetResources(for: asset).reduce(Int64(0)) { sum, resource in
            sum + ((resource.value(forKey: "fileSize") as? NSNumber)?.int64Value ?? 0)
        }
        let date = asset.modificationDate ?? asset.creationDate ?? Date(timeIntervalSince1970: 0)
        let ms = Int64((date.timeIntervalSince1970 * 1000).rounded())
        return Identity(size: size, mtimeNs: String(ms * 1_000_000), ino: "asset:\(asset.localIdentifier)", dev: "photos")
    }
}

/** Where a file lives: in the photo library, or in a folder picked in Files. */
enum Location {
    case asset(String)
    case file(URL)
}

/** A file found by a scan of a source the user added. */
final class Entry {
    let id: String
    let location: Location
    let name: String
    /** The source's directory the file must still be inside: an album's ID, or a folder's path. */
    let directory: String
    let isVideo: Bool
    private let lock = NSLock()
    private var _identity: Identity

    var identity: Identity {
        get { lock.lock(); defer { lock.unlock() }; return _identity }
        set { lock.lock(); _identity = newValue; lock.unlock() }
    }

    init(id: String, location: Location, name: String, directory: String, isVideo: Bool, identity: Identity) {
        self.id = id
        self.location = location
        self.name = name
        self.directory = directory
        self.isVideo = isVideo
        _identity = identity
    }

    var asset: PHAsset? {
        guard case let .asset(localIdentifier) = location else { return nil }
        return PHAsset.fetchAssets(withLocalIdentifiers: [localIdentifier], options: nil).firstObject
    }

    var fileURL: URL? {
        guard case let .file(url) = location else { return nil }
        return url
    }

    /** The file as it is now; nil when it is gone, or in the Trash. */
    func current() -> Identity? {
        switch location {
        case .asset: return asset.map(Identity.of(asset:))
        case let .file(url): return Identity.of(file: url)
        }
    }

    /** The file, if it is still the one that was scanned. */
    var unchanged: Bool { current() == identity }
}

/** The page names files by ID only; this is what an ID stands for. */
final class Registry {
    private let lock = NSLock()
    private var entries: [String: Entry] = [:]

    subscript(id: String) -> Entry? {
        lock.lock(); defer { lock.unlock() }
        return entries[id]
    }

    /** Replaces everything known from one source. */
    func replace(prefix: String, with found: [Entry]) {
        lock.lock(); defer { lock.unlock() }
        entries = entries.filter { !$0.key.hasPrefix(prefix) }
        for entry in found { entries[entry.id] = entry }
    }
}

extension String {
    var fileExtension: String { (self as NSString).pathExtension.lowercased() }
    var isHiddenName: Bool { hasPrefix(".") }
}
