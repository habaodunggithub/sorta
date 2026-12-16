import Foundation
import Photos

/** Assets per request, as on Android. */
private let BATCH = 500

/**
 * The only code that changes anything on the device, and only by moving files to
 * a Trash. There is no delete here, on purpose.
 *
 * Photos and videos go through iOS's own confirmation, into Recently Deleted,
 * which keeps them for 30 days. A file in a folder from Files moves only through
 * FileManager.trashItem, which moves it to a Trash or fails: it never deletes.
 */
final class Trash {
    private let registry: Registry

    init(registry: Registry) {
        self.registry = registry
    }

    /** Per ID: "yes" or "no". Whether a Files location keeps a Trash shows only when moving. */
    func canTrash(_ ids: [String]) -> [String: String] {
        var answers: [String: String] = [:]
        for id in ids { answers[id] = registry[id] == nil ? "no" : "yes" }
        return answers
    }

    /** Each item: {id, expected identity, folder it must still be inside}. */
    func trash(_ items: [[String: Any]], onProgress: @escaping (Int, Int) -> Void) -> [[String: Any]] {
        var results: [[String: Any]] = []
        func report(_ id: String, _ status: String, _ identity: Identity? = nil) {
            var result: [String: Any] = ["id": id, "status": status]
            if let identity { result["identity"] = identity.json }
            results.append(result)
        }

        /** Every check runs right before the move, to keep the race window small. */
        func check(_ item: [String: Any]) -> Entry? {
            let id = item["id"] as? String ?? ""
            let folder = item["folder"] as? String ?? ""
            guard let entry = registry[id], isInside(entry.directory, folder) else {
                report(id, "outside")
                return nil
            }
            guard let current = entry.current() else {
                report(id, "missing")
                return nil
            }
            guard current == Identity(json: item["expected"]) else {
                entry.identity = current
                report(id, "changed", current)
                return nil
            }
            return entry
        }

        let isAsset: ([String: Any]) -> Bool = { item in
            guard let entry = self.registry[item["id"] as? String ?? ""], case .asset = entry.location else { return false }
            return true
        }
        let media = items.filter(isAsset)
        let others = items.filter { !isAsset($0) }
        var done = 0
        var declined = false

        // Photos first: the user agrees or declines in the system's dialog.
        for start in stride(from: 0, to: media.count, by: BATCH) {
            let batch = Array(media[start ..< min(start + BATCH, media.count)])
            onProgress(done, items.count)
            done += batch.count
            if declined {
                batch.forEach { report($0["id"] as? String ?? "", "declined") }
                continue
            }
            let ready = batch.compactMap(check)
            let assets = ready.compactMap(\.asset)
            guard !assets.isEmpty else {
                ready.forEach { report($0.id, "missing") }
                continue
            }
            var refused = false
            do {
                try PHPhotoLibrary.shared().performChangesAndWait {
                    PHAssetChangeRequest.deleteAssets(assets as NSArray)
                }
            } catch {
                refused = (error as NSError).domain == PHPhotosErrorDomain
                    && (error as NSError).code == PHPhotosError.Code.userCancelled.rawValue
            }
            declined = refused
            // The outcome is read back from the library, never assumed from the answer.
            for entry in ready {
                let status = entry.asset == nil ? "trashed" : (declined ? "declined" : "failed")
                report(entry.id, status)
            }
        }

        // Files, one by one, each checked right before it moves. Declining the
        // dialog above stops these too: the user said no to this removal.
        for item in others {
            onProgress(done, items.count)
            done += 1
            if declined {
                report(item["id"] as? String ?? "", "declined")
                continue
            }
            guard let entry = check(item), let url = entry.fileURL else { continue }
            do {
                try FileManager.default.trashItem(at: url, resultingItemURL: nil)
            } catch {
                report(entry.id, "unsupported")
                continue
            }
            report(entry.id, FileManager.default.fileExists(atPath: url.path) ? "failed" : "trashed")
        }
        onProgress(items.count, items.count)
        return results
    }

    private func isInside(_ directory: String, _ folder: String) -> Bool {
        folder.isEmpty || directory == folder || directory.hasPrefix(folder + "/")
    }
}
