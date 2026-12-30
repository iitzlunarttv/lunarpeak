import Foundation
import Network

// Lightweight offline HTTP/1.1 loopback server using Apple Network.framework.
// Serves LunarPeak's bundled Web/ directory on http://127.0.0.1:19421/ so ES modules,
// WebCrypto SHA-256, persistent localStorage, and Canvas work natively inside WKWebView.

final class LocalWebServer {
    private let webRoot: URL
    private let queue = DispatchQueue(label: "com.iitzlunarttv.lunarpeak.http")
    private var listener: NWListener?
    private(set) var port: UInt16 = 19421

    private let mimeTypes: [String: String] = [
        "html": "text/html; charset=utf-8",
        "js": "text/javascript; charset=utf-8",
        "css": "text/css; charset=utf-8",
        "svg": "image/svg+xml",
        "png": "image/png",
        "jpg": "image/jpeg",
        "json": "application/json; charset=utf-8",
        "webmanifest": "application/manifest+json; charset=utf-8",
    ]

    init(webRoot: URL) {
        self.webRoot = webRoot.standardizedFileURL
    }

    func start(preferredPort: UInt16 = 19421, completion: @escaping (UInt16) -> Void) {
        startOn(port: preferredPort) { [weak self] bound in
            if let bound = bound {
                completion(bound)
            } else {
                // Fallback to any ephemeral loopback port if 19421 is busy
                self?.startOn(port: 0) { fallbackPort in
                    completion(fallbackPort ?? preferredPort)
                }
            }
        }
    }

    private func startOn(port requestedPort: UInt16, completion: @escaping (UInt16?) -> Void) {
        let params = NWParameters.tcp
        params.requiredLocalEndpoint = NWEndpoint.hostPort(
            host: NWEndpoint.Host("127.0.0.1"),
            port: requestedPort == 0 ? .any : (NWEndpoint.Port(rawValue: requestedPort) ?? .any)
        )

        guard let nwListener = try? NWListener(using: params) else {
            completion(nil)
            return
        }

        var completed = false
        nwListener.stateUpdateHandler = { [weak self] state in
            switch state {
            case .ready:
                if !completed {
                    completed = true
                    let actualPort = nwListener.port?.rawValue ?? requestedPort
                    self?.port = actualPort
                    completion(actualPort)
                }
            case .failed:
                if !completed {
                    completed = true
                    completion(nil)
                }
            default:
                break
            }
        }

        nwListener.newConnectionHandler = { [weak self] conn in
            self?.handleConnection(conn)
        }

        self.listener = nwListener
        nwListener.start(queue: queue)
    }

    func stop() {
        listener?.cancel()
        listener = nil
    }

    private func handleConnection(_ connection: NWConnection) {
        connection.start(queue: queue)
        connection.receive(minimumIncompleteLength: 1, maximumLength: 16384) { [weak self] data, _, _, _ in
            guard let self = self, let data = data, let requestText = String(data: data, encoding: .utf8) else {
                connection.cancel()
                return
            }

            let firstLine = requestText.components(separatedBy: "\r\n").first ?? "GET / HTTP/1.1"
            let parts = firstLine.split(separator: " ")
            let rawTarget = parts.count >= 2 ? String(parts[1]) : "/"
            let pathOnly = rawTarget.split(separator: "?").first.map(String.init) ?? "/"
            let decodedPath = pathOnly.removingPercentEncoding ?? pathOnly
            let relPath = decodedPath == "/" ? "index.html" : decodedPath.trimmingCharacters(in: CharacterSet(charactersIn: "/"))

            let fileURL = self.webRoot.appendingPathComponent(relPath).standardizedFileURL
            guard fileURL.path.hasPrefix(self.webRoot.path),
                  let body = try? Data(contentsOf: fileURL) else {
                self.sendResponse(connection, status: "404 Not Found", contentType: "text/plain", body: Data("Not Found".utf8))
                return
            }

            let ext = fileURL.pathExtension.lowercased()
            let contentType = self.mimeTypes[ext] ?? "application/octet-stream"
            self.sendResponse(connection, status: "200 OK", contentType: contentType, body: body)
        }
    }

    private func sendResponse(_ connection: NWConnection, status: String, contentType: String, body: Data) {
        let headers = [
            "HTTP/1.1 \(status)",
            "Content-Type: \(contentType)",
            "Content-Length: \(body.count)",
            "Cache-Control: no-store",
            "Connection: close",
            "",
            ""
        ].joined(separator: "\r\n")

        var packet = Data(headers.utf8)
        packet.append(body)

        connection.send(content: packet, completion: .contentProcessed { _ in
            connection.cancel()
        })
    }
}
