// Standard URLProtocol seam for Linux Swift tests only. Stock Linux FoundationNetworking
// uses the system curl trust bundle and ignores SSL_CERT_FILE. Verify the ephemeral
// certificate in a private per-test TLS context. Never disable certificate checks.
import Foundation

#if canImport(FoundationNetworking)
    import FoundationNetworking
#endif

final class LoopbackProtocol: URLProtocol, @unchecked Sendable {
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}
    override func startLoading() {
        guard let url = request.url, url.scheme == "https", url.host == "127.0.0.1",
            let port = url.port, let method = request.httpMethod
        else {
            client?.urlProtocol(self, didFailWithError: URLError(.badURL))
            return
        }
        do {
            let program = """
                import base64, http.client, json, os, ssl, sys
                q = json.load(sys.stdin)
                target = http.client.HTTPSConnection('127.0.0.1', q['port'], timeout=6,
                            context=ssl.create_default_context(cafile=os.environ['SSL_CERT_FILE']))
                body = base64.b64decode(q['body']) if q['body'] else None
                target.request(q['method'], q['path'], body, q['headers'])
                answer = target.getresponse()
                print(json.dumps({'status':answer.status,'body':base64.b64encode(answer.read()).decode()}))
                target.close()
                """
            let query: [String: Any] = [
                "port": port, "path": url.path, "method": method,
                "headers": request.allHTTPHeaderFields ?? [:],
                "body": request.httpBody?.base64EncodedString() ?? "",
            ]
            let child = Process()
            let input = Pipe()
            let output = Pipe()
            child.executableURL = URL(fileURLWithPath: "/usr/bin/env")
            child.arguments = ["python3", "-c", program]
            child.standardOutput = output
            child.standardInput = input
            try child.run()
            try input.fileHandleForWriting.write(contentsOf: JSONSerialization.data(withJSONObject: query))
            try input.fileHandleForWriting.close()
            let response = output.fileHandleForReading.readDataToEndOfFile()
            child.waitUntilExit()
            let parsed = try J.decode(response)
            guard let status = parsed["status"].int, let bytes = Data(base64Encoded: parsed["body"].string),
                let http = HTTPURLResponse(
                    url: url, statusCode: status, httpVersion: "HTTP/1.1",
                    headerFields: ["Content-Type": "application/json"])
            else {
                throw URLError(.cannotParseResponse)
            }
            client?.urlProtocol(self, didReceive: http, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: bytes)
            client?.urlProtocolDidFinishLoading(self)
        } catch { client?.urlProtocol(self, didFailWithError: error) }
    }
}
