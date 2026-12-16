import Foundation
import Photos
import UniformTypeIdentifiers

struct ScanCancelled: Error {}

/** Thread-safe flag a running scan checks between files. */
final class Flag {
    private let lock = NSLock()
    private var value = false
    func set(_ on: Bool) { lock.lock(); value = on; lock.unlock() }
    var isSet: Bool { lock.lock(); defer { lock.unlock() }; return value }
}

private let PROGRESS_STEP = 100

/** The two kinds of source: the photo library (all of it, or one album) and folders from Files. */
final class Sources {
    private let registry: Registry
    private let screens: Screens
    /** Folders picked in Files stay readable while Sorta runs. */
    private var folders: [String: URL] = [:]
    private let lock = NSLock()

    init(registry: Registry, screens: Screens) {
        self.registry = registry
        self.screens = screens
    }

    // MARK: Photo library

    static func access() -> String {
        switch PHPhotoLibrary.authorizationStatus(for: .readWrite) {
        case .authorized: return "full"
        case .limited: return "partial"
        default: return "none"
        }
    }

    /** iOS has no "All files access": documents in Files can always be read once picked. */
    func state() -> [String: Any] {
        ["media": Sources.access(), "allFiles": false, "canAskAllFiles": false]
    }

    /** Asks once; afterwards only Settings can change the answer. */
    func requestAccess() -> String {
        if PHPhotoLibrary.authorizationStatus(for: .readWrite) == .notDetermined {
            let done = DispatchSemaphore(value: 0)
            PHPhotoLibrary.requestAuthorization(for: .readWrite) { _ in done.signal() }
            done.wait()
        }
        return Sources.access()
    }

    private static func mediaOptions() -> PHFetchOptions {
        let options = PHFetchOptions()
        options.predicate = NSPredicate(
            format: "mediaType == %d || mediaType == %d",
            PHAssetMediaType.image.rawValue,
            PHAssetMediaType.video.rawValue
        )
        options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
        return options
    }

    /** The user's albums and the system's own (Favorites, Screenshots, …), with how many items each holds. */
    func albums() -> [[String: Any]] {
        var found: [[String: Any]] = []
        let smart: [PHAssetCollectionSubtype] = [
            .smartAlbumFavorites, .smartAlbumScreenshots, .smartAlbumSelfPortraits, .smartAlbumVideos,
            .smartAlbumLivePhotos, .smartAlbumPanoramas, .smartAlbumBursts, .smartAlbumSlomoVideos,
            .smartAlbumTimelapses, .smartAlbumDepthEffect, .smartAlbumAnimated, .smartAlbumLongExposures,
        ]
        var collections: [PHAssetCollection] = []
        PHAssetCollection.fetchAssetCollections(with: .album, subtype: .any, options: nil)
            .enumerateObjects { collection, _, _ in collections.append(collection) }
        for subtype in smart {
            PHAssetCollection.fetchAssetCollections(with: .smartAlbum, subtype: subtype, options: nil)
                .enumerateObjects { collection, _, _ in collections.append(collection) }
        }
        var seen = Set<String>()
        for collection in collections where seen.insert(collection.localIdentifier).inserted {
            let count = PHAsset.fetchAssets(in: collection, options: Sources.mediaOptions()).count
            guard count > 0 else { continue }
            found.append([
                "volume": "album",
                "path": collection.localIdentifier,
                "name": collection.localizedTitle ?? "Album",
                "count": count,
            ])
        }
        return found.sorted {
            ($0["name"] as! String).localizedCaseInsensitiveCompare($1["name"] as! String) == .orderedAscending
        }
    }

    // MARK: Folders from Files

    /** A folder chosen in Files; only read access is used. */
    func pickFolder() -> Any {
        guard let url = screens.pick([.folder]) else { return NSNull() }
        guard url.startAccessingSecurityScopedResource() else {
            return ["problem": "Sorta could not open this folder."]
        }
        let path = url.resolvingSymlinksInPath().standardizedFileURL.path
        if url.pathComponents.contains(where: \.isHiddenName) {
            url.stopAccessingSecurityScopedResource()
            return ["problem": "Hidden folders cannot be added."]
        }
        guard let bookmark = try? url.bookmarkData() else {
            url.stopAccessingSecurityScopedResource()
            return ["problem": "Sorta could not keep access to this folder."]
        }
        let treeUri = bookmark.base64EncodedString()
        lock.lock(); folders[treeUri] = url; lock.unlock()
        return ["treeUri": treeUri, "volume": "files", "path": path, "name": url.lastPathComponent]
    }

    /** The folder a bookmark stands for, readable until released. */
    func folder(_ treeUri: String) -> URL? {
        lock.lock(); defer { lock.unlock() }
        if let url = folders[treeUri] { return url }
        guard let data = Data(base64Encoded: treeUri) else { return nil }
        var stale = false
        guard let url = try? URL(resolvingBookmarkData: data, bookmarkDataIsStale: &stale),
              url.startAccessingSecurityScopedResource()
        else { return nil }
        folders[treeUri] = url
        return url
    }

    func releaseFolder(_ treeUri: String) {
        lock.lock(); defer { lock.unlock() }
        folders.removeValue(forKey: treeUri)?.stopAccessingSecurityScopedResource()
    }

    // MARK: Scanning

    /**
     * Lists every file of the given sources. A source that cannot be read is
     * reported as unavailable, so what was known about it is kept.
     */
    func scan(_ sources: [[String: Any]], cancelled: Flag, onProgress: @escaping (Int, Int) -> Void) -> [String: Any] {
        var found = 0
        // The library knows how much there is; a folder does not.
        let known = sources.allSatisfy { $0["kind"] as? String == "media" }
        var total = 0
        let expect: (Int) -> Void = { if known { total += $0 } }
        let tick: () throws -> Void = {
            if cancelled.isSet { throw ScanCancelled() }
            found += 1
            if found % PROGRESS_STEP == 0 { onProgress(found, total) }
        }
        var results: [[String: Any]] = []
        onProgress(0, 0)
        do {
            for source in sources {
                guard let id = source["id"] as? String else { continue }
                var files: [(entry: Entry, json: [String: Any])]?
                do {
                    files = source["kind"] as? String == "media"
                        ? try scanMedia(source, expect: expect, tick: tick)
                        : try scanFolder(source, tick: tick)
                } catch is ScanCancelled {
                    throw ScanCancelled()
                } catch {
                    files = nil
                }
                results.append(["id": id, "available": files != nil, "files": files?.map(\.json) ?? []])
                if let files { registry.replace(prefix: "\(id)/", with: files.map(\.entry)) }
            }
        } catch {
            return ["cancelled": true]
        }
        return ["cancelled": false, "sources": results]
    }

    private struct Denied: Error {}

    /** Every photo and video, or those of one album (`path` is its ID). */
    private func scanMedia(
        _ source: [String: Any],
        expect: (Int) -> Void,
        tick: () throws -> Void
    ) throws -> [(entry: Entry, json: [String: Any])] {
        guard Sources.access() != "none" else { throw Denied() }
        let sourceId = source["id"] as! String
        let path = source["path"] as? String ?? ""
        let fetch: PHFetchResult<PHAsset>
        if path.isEmpty {
            fetch = PHAsset.fetchAssets(with: Sources.mediaOptions())
        } else {
            guard let album = PHAssetCollection.fetchAssetCollections(withLocalIdentifiers: [path], options: nil).firstObject
            else { throw Denied() }
            fetch = PHAsset.fetchAssets(in: album, options: Sources.mediaOptions())
        }
        expect(fetch.count)
        var out: [(entry: Entry, json: [String: Any])] = []
        out.reserveCapacity(fetch.count)
        for index in 0 ..< fetch.count {
            try tick()
            let asset = fetch.object(at: index)
            let resources = PHAssetResource.assetResources(for: asset)
            let name = resources.first?.originalFilename ?? "Photo"
            let identity = Identity.of(asset: asset)
            let entry = Entry(
                id: "\(sourceId)/\(asset.localIdentifier)",
                location: .asset(asset.localIdentifier),
                name: name,
                directory: path,
                isVideo: asset.mediaType == .video,
                identity: identity
            )
            var json = identity.json
            json["id"] = entry.id
            json["name"] = name
            json["relativePath"] = name
            json["modifiedMs"] = Int64(identity.mtimeNs)! / 1_000_000
            json["width"] = asset.pixelWidth
            json["height"] = asset.pixelHeight
            json["volume"] = path.isEmpty ? "photos" : "album"
            json["directory"] = path
            out.append((entry, json))
        }
        return out
    }

    /**
     * Every file below a folder from Files, without hidden files, links or what
     * apps keep inside their packages. A file kept only in iCloud is left out:
     * reading it would download it.
     */
    private func scanFolder(_ source: [String: Any], tick: () throws -> Void) throws -> [(entry: Entry, json: [String: Any])] {
        guard let treeUri = source["treeUri"] as? String, let root = folder(treeUri) else { throw Denied() }
        let sourceId = source["id"] as! String
        let rootPath = root.resolvingSymlinksInPath().standardizedFileURL.path
        let keys: [URLResourceKey] = [
            .isRegularFileKey, .isSymbolicLinkKey, .isUbiquitousItemKey, .ubiquitousItemDownloadingStatusKey,
        ]
        guard let walker = FileManager.default.enumerator(
            at: root,
            includingPropertiesForKeys: keys,
            options: [.skipsHiddenFiles, .skipsPackageDescendants],
            errorHandler: { _, _ in true }
        ) else { throw Denied() }
        var out: [(entry: Entry, json: [String: Any])] = []
        for case let url as URL in walker {
            guard let values = try? url.resourceValues(forKeys: Set(keys)),
                  values.isSymbolicLink != true, values.isRegularFile == true
            else { continue }
            if values.isUbiquitousItem == true, values.ubiquitousItemDownloadingStatus != .current { continue }
            let path = url.resolvingSymlinksInPath().standardizedFileURL.path
            guard path.hasPrefix(rootPath + "/"), let identity = Identity.of(file: url) else { continue }
            try tick()
            let relativePath = String(path.dropFirst(rootPath.count + 1))
            let entry = Entry(
                id: "\(sourceId)/\(relativePath)",
                location: .file(URL(fileURLWithPath: path)),
                name: url.lastPathComponent,
                directory: (path as NSString).deletingLastPathComponent,
                isVideo: UTType(filenameExtension: url.pathExtension)?.conforms(to: .movie) == true,
                identity: identity
            )
            let modified = Int64(identity.mtimeNs)! / 1_000_000
            var json = identity.json
            json["id"] = entry.id
            json["name"] = entry.name
            json["relativePath"] = relativePath
            json["modifiedMs"] = modified
            json["width"] = 0
            json["height"] = 0
            json["volume"] = "files"
            json["directory"] = entry.directory
            out.append((entry, json))
        }
        return out
    }
}
