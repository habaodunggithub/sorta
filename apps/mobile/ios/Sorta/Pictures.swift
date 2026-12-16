import AVFoundation
import ImageIO
import Photos
import UIKit
import UniformTypeIdentifiers

/**
 * JPEG copies of pictures and still frames of videos, no larger than a card or a
 * grid needs. Recent ones are kept in memory.
 */
enum Pictures {
    private static let cache: NSCache<NSString, NSData> = {
        let cache = NSCache<NSString, NSData>()
        cache.totalCostLimit = 96 * 1024 * 1024
        return cache
    }()

    static func clear() {
        cache.removeAllObjects()
    }

    static func jpeg(_ entry: Entry, side: Int) -> Data? {
        let key = "\(entry.id)|\(entry.identity.mtimeNs)|\(side)" as NSString
        if let hit = cache.object(forKey: key) { return hit as Data }
        let made: Data?
        switch entry.location {
        case .asset: made = entry.asset.flatMap { asset(of: $0, side: side) }
        case let .file(url): made = entry.isVideo ? frame(of: url, side: side) : picture(at: url, side: side)
        }
        if let made { cache.setObject(made as NSData, forKey: key, cost: made.count) }
        return made
    }

    /** iCloud may hold the original; Photos downloads it, as the Photos app would. */
    private static func asset(of asset: PHAsset, side: Int) -> Data? {
        let options = PHImageRequestOptions()
        options.isSynchronous = true
        options.isNetworkAccessAllowed = true
        options.deliveryMode = .highQualityFormat
        options.resizeMode = .fast
        var image: UIImage?
        PHImageManager.default().requestImage(
            for: asset,
            targetSize: CGSize(width: side, height: side),
            contentMode: .aspectFit,
            options: options
        ) { result, _ in image = result }
        return image?.jpegData(compressionQuality: 0.86)
    }

    private static func picture(at url: URL, side: Int) -> Data? {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: side,
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        return UIImage(cgImage: image).jpegData(compressionQuality: 0.86)
    }

    private static func frame(of url: URL, side: Int) -> Data? {
        let generator = AVAssetImageGenerator(asset: AVURLAsset(url: url))
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: side, height: side)
        guard let image = try? generator.copyCGImage(at: .zero, actualTime: nil) else { return nil }
        return UIImage(cgImage: image).jpegData(compressionQuality: 0.86)
    }

    /** Longest side of a picture file, without decoding it. */
    static func longestSide(of url: URL) -> Int {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
        else { return 0 }
        let width = properties[kCGImagePropertyPixelWidth] as? Int ?? 0
        let height = properties[kCGImagePropertyPixelHeight] as? Int ?? 0
        return max(width, height)
    }
}
