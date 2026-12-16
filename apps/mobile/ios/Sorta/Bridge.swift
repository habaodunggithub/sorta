import Photos
import UIKit
import WebKit

/**
 * The only way the page reaches the device, and only from the bundled page.
 * Requests are {id, method, params}; answers are {id, result} or {id, error};
 * events are {event, data}. See src/native.ts for the other side.
 */
final class Bridge: NSObject, WKScriptMessageHandler {
    static let name = "sorta"
    static let logName = "sortaLog"

    private weak var web: WKWebView?
    private weak var host: ViewController?
    private let registry: Registry
    private let workers = DispatchQueue(label: "app.sorta.bridge", qos: .userInitiated, attributes: .concurrent)
    private let cancelScan = Flag()
    private let sources: Sources
    private let trash: Trash
    private let content: Content
    private var insets: [String: Any] = [:]

    init(web: WKWebView, host: ViewController, registry: Registry, screens: Screens) {
        self.web = web
        self.host = host
        self.registry = registry
        sources = Sources(registry: registry, screens: screens)
        trash = Trash(registry: registry)
        content = Content(registry: registry, screens: screens)
    }

    /** Runs first in the page: the port src/native.ts expects, and errors written to the device log. */
    static let script = """
    (() => {
      const handlers = window.webkit.messageHandlers;
      window.SortaNative = {
        system: 'ios',
        onmessage: null,
        postMessage: (message) => handlers.\(name).postMessage(message),
      };
      const log = (kind, parts) => {
        try {
          handlers.\(logName).postMessage(kind + ': ' + parts.map((part) => String(part)).join(' '));
        } catch {}
      };
      window.addEventListener('error', (event) =>
        log('error', [event.message, event.filename + ':' + event.lineno]));
      window.addEventListener('unhandledrejection', (event) =>
        log('rejection', [event.reason && (event.reason.stack || event.reason)]));
      const original = console.error.bind(console);
      console.error = (...parts) => {
        log('console', parts);
        original(...parts);
      };
    })();
    """

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == SCHEME else { return }
        if message.name == Bridge.logName {
            NSLog("Sorta page %@", String(describing: message.body))
            return
        }
        guard let text = message.body as? String,
              let request = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any],
              let id = request["id"] as? Int,
              let method = request["method"] as? String
        else { return }
        let params = request["params"] as? [String: Any] ?? [:]

        // These only touch the window, and must not wait behind a running scan.
        switch method {
        case "cancelScan":
            cancelScan.set(true)
            return reply(id, NSNull())
        case "insets":
            return reply(id, insets)
        case "theme":
            host?.setDark(params["dark"] as? Bool ?? false)
            return reply(id, NSNull())
        case "haptic":
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
            return reply(id, NSNull())
        case "exit":
            // An iOS app never closes itself.
            return reply(id, NSNull())
        default:
            break
        }

        workers.async {
            do {
                self.reply(id, try self.handle(method, params))
            } catch {
                NSLog("Sorta %@ failed: %@", method, String(describing: error))
                self.fail(id, error.localizedDescription)
            }
        }
    }

    private struct UnknownRequest: LocalizedError {
        var errorDescription: String? { "Unknown request" }
    }

    private func handle(_ method: String, _ params: [String: Any]) throws -> Any {
        func string(_ key: String) -> String { params[key] as? String ?? "" }
        switch method {
        case "state": return sources.state()
        case "requestAccess": return sources.requestAccess()
        case "requestAllFiles": return sources.state()
        case "albums": return sources.albums()
        case "pickFolder": return sources.pickFolder()
        case "releaseFolder":
            sources.releaseFolder(string("treeUri"))
            return NSNull()
        case "forget":
            registry.replace(prefix: "\(string("sourceId"))/", with: [])
            return NSNull()
        case "scan":
            cancelScan.set(false)
            let list = params["sources"] as? [[String: Any]] ?? []
            return sources.scan(list, cancelled: cancelScan) { found, total in
                self.emit("scanProgress", ["found": found, "total": total])
            }
        case "canTrash": return trash.canTrash(params["ids"] as? [String] ?? [])
        case "trash":
            return trash.trash(params["items"] as? [[String: Any]] ?? []) { done, total in
                self.emit("removalProgress", ["done": done, "total": total])
            }
        case "text": return content.text(string("id"), limit: params["limit"] as? Int ?? 0)
        case "sha256": return content.sha256(string("id"))
        case "fileSize": return try content.size(string("handle"))
        case "readRange":
            return try content.readRange(
                string("handle"),
                offset: (params["offset"] as? NSNumber)?.int64Value ?? 0,
                length: params["length"] as? Int ?? 0
            )
        case "pickContainer": return content.pickContainer(string("type"))
        case "open": return content.open(string("id"))
        // There is no Files screen another app may open at a folder.
        case "reveal": return false
        case "clearCache":
            Pictures.clear()
            let videos = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
                .appendingPathComponent("videos", isDirectory: true)
            try? FileManager.default.removeItem(at: videos)
            content.clearCopies()
            return NSNull()
        default: throw UnknownRequest()
        }
    }

    func emit(_ event: String, _ data: Any) {
        send(["event": event, "data": data])
    }

    func setInsets(_ value: [String: Any]) {
        insets = value
        emit("insets", value)
    }

    private func reply(_ id: Int, _ result: Any) {
        send(["id": id, "result": result])
    }

    private func fail(_ id: Int, _ reason: String) {
        send(["id": id, "error": reason])
    }

    private func send(_ message: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: message),
              let text = String(data: data, encoding: .utf8)
        else { return }
        DispatchQueue.main.async {
            self.web?.callAsyncJavaScript(
                "window.SortaNative && window.SortaNative.onmessage && window.SortaNative.onmessage({ data: text })",
                arguments: ["text": text],
                in: nil,
                in: .page,
                completionHandler: nil
            )
        }
    }
}
