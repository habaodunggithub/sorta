import UIKit
import UniformTypeIdentifiers

/**
 * The system's own screens, shown for requests that arrive on a worker thread:
 * each waits there until the user is done. Never called on the main thread.
 */
final class Screens: NSObject, UIDocumentPickerDelegate {
    weak var host: UIViewController?
    private var picked: (([URL]?) -> Void)?

    /** Runs `body` on the main thread and waits for the answer it hands to its callback. */
    private func wait<T>(_ body: @escaping (@escaping (T) -> Void) -> Void) -> T {
        precondition(!Thread.isMainThread)
        let done = DispatchSemaphore(value: 0)
        var answer: T!
        DispatchQueue.main.async {
            body { value in
                answer = value
                done.signal()
            }
        }
        done.wait()
        return answer
    }

    /** One folder, or one file of the given types, from Files. */
    func pick(_ types: [UTType]) -> URL? {
        wait { (finish: @escaping (URL?) -> Void) in
            guard let host = self.host else { return finish(nil) }
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: types, asCopy: false)
            picker.allowsMultipleSelection = false
            picker.delegate = self
            self.picked = { urls in finish(urls?.first) }
            host.present(picker, animated: true)
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        picked?(urls)
        picked = nil
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        picked?(nil)
        picked = nil
    }

    /** The share sheet for one file; false when it could not be shown. */
    func share(_ url: URL) -> Bool {
        wait { (finish: @escaping (Bool) -> Void) in
            guard let host = self.host else { return finish(false) }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            // On an iPad the sheet is a popover and needs a place to point at.
            if let popover = sheet.popoverPresentationController {
                popover.sourceView = host.view
                popover.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.midY, width: 0, height: 0)
                popover.permittedArrowDirections = []
            }
            host.present(sheet, animated: true) { finish(true) }
        }
    }
}
