import Foundation
import JavaScriptCore

/// JavaScriptCore runs a local, signed resource for parity with WeChat. No WebView or downloaded code.
@MainActor
final class Rules {
    private let engine: JSValue?
    init() {
        if let context = JSContext(), let url = Bundle.main.url(forResource: "engine", withExtension: "js"),
            let code = try? String(contentsOf: url, encoding: .utf8)
        {
            context.evaluateScript(code)
            engine = context.objectForKeyedSubscript("WristEngine")
        } else {
            engine = nil
        }
    }

    func call(_ action: String, _ payload: J = [:]) throws -> J {
        let text = String(decoding: try payload.encoded(), as: UTF8.self)
        guard let result = engine?.invokeMethod("invoke", withArguments: [action, text])?.toString(),
            let envelope = try? J.decode(Data(result.utf8))
        else {
            throw WristError("本机计算模块加载失败，请检查应用资源。")
        }
        if !envelope["error"].string.isEmpty { throw WristError(envelope["error"].string) }
        return envelope["data"]
    }
}
