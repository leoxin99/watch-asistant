import Foundation

#if canImport(FoundationNetworking)
    import FoundationNetworking
#endif

enum PhotoProvider: String, Sendable, CaseIterable {
    case boohee, deepseek, qwen, glm

    // Backwards-compatible only with a legacy server with no provider field.
    static func read(_ status: J) -> PhotoProvider? {
        guard status["photos"].flag else { return nil }
        guard let id = status.obj["photo_provider"] else { return .boohee }
        return Self(rawValue: id.string)
    }

    var label: String {
        switch self {
        case .boohee: return "薄荷科学 AI"
        case .qwen: return "阿里云千问"
        case .deepseek: return "DeepSeek Flash"
        case .glm: return "智谱 GLM"
        }
    }

    var policy: URL {
        switch self {
        case .boohee: return URL(string: "https://api.boohee.com/open-interface/v1/string/market_page?title=boohee_ai_privacy")!
        case .qwen: return URL(string: "https://help.aliyun.com/zh/model-studio/privacy-notice")!
        case .deepseek: return URL(string: "https://cdn.deepseek.com/policies/zh-CN/deepseek-privacy-policy.html")!
        case .glm: return URL(string: "https://docs.bigmodel.cn/cn/terms/privacy-policy")!
        }
    }
}

enum ServiceFailure: Error, LocalizedError, Equatable {
    case changed, session
    case message(String)
    var errorDescription: String? {
        switch self {
        case .changed: return "另一台设备刚刚保存了修改。本机修改已保留，请再同步并核对。"
        case .session: return "配对已失效。请在自己的服务器重新生成一次性配对码。"
        case .message(let text): return text
        }
    }
    static func decode(_ code: String) -> ServiceFailure {
        switch code {
        case "changed": return .changed
        case "session": return .session
        case "pair": return .message("配对码已过期、已用过或不是 iPhone 专用。")
        case "limit": return .message("已达识餐提交上限。请在服务端核对用量。")
        case "duplicate": return .message("这次识别已提交，未重复发送。")
        case "no_food": return .message("未识别到食物。请重新拍摄一人份餐食。")
        case "disabled": return .message("服务端尚未启用识餐。")
        case "provider": return .message("接收方已变动。请刷新识餐状态，核对后重新选图。")
        case "invalid", "format": return .message("数据格式不符合要求，请核对来源。")
        case "large": return .message("记录或图片过大，请先缩小范围。")
        case "timeout", "upstream": return .message("服务商暂未返回有效结果。已停止等待，未重试，可能已计费。")
        case "busy": return .message("服务繁忙，请稍后手动操作。")
        case "readonly": return .message("这台设备没有权限修改手表记录。")
        default: return .message("服务未完成请求，请核对服务器和网络。")
        }
    }
}

private final class NoRedirect: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    func urlSession(
        _ session: URLSession, task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
        completionHandler: @escaping @Sendable (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}

final class Transport: @unchecked Sendable {
    private let session: URLSession
    init(configuration: URLSessionConfiguration = .ephemeral) {
        configuration.httpShouldSetCookies = false
        configuration.httpCookieStorage = nil
        configuration.urlCredentialStorage = nil
        configuration.urlCache = nil
        configuration.timeoutIntervalForRequest = 38
        configuration.timeoutIntervalForResource = 42
        session = URLSession(configuration: configuration, delegate: NoRedirect(), delegateQueue: nil)
    }
    deinit { session.invalidateAndCancel() }

    static func build(
        origin: URL, endpoint: String, method: String, token: String? = nil,
        body: Data? = nil, imageKey: String? = nil, provider: PhotoProvider = .boohee
    ) throws -> URLRequest {
        guard ["pair", "data", "status", "recognitions", "logout"].contains(endpoint),
            origin.scheme?.lowercased() == "https", origin.host != nil,
            origin.user == nil, origin.password == nil, origin.query == nil, origin.fragment == nil,
            ["", "/"].contains(origin.path), (endpoint == "pair") == (token == nil)
        else {
            throw WristError("不安全的服务地址。")
        }
        let url = origin.appendingPathComponent("v1").appendingPathComponent(endpoint)
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
        req.httpMethod = method
        req.httpBody = body
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token {
            guard token.range(of: "^[a-zA-Z0-9_-]{43}\\z", options: .regularExpression) != nil else {
                throw ServiceFailure.session
            }
            req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        }
        if let imageKey {
            guard endpoint == "recognitions", let body, body.count <= 2_097_152,
                imageKey.range(of: "^[a-zA-Z0-9_-]{16,128}\\z", options: .regularExpression) != nil
            else {
                throw WristError("请选择更小的餐图。")
            }
            req.setValue(imageKey, forHTTPHeaderField: "Idempotency-Key")
            req.setValue(provider.rawValue, forHTTPHeaderField: "X-Wrist-Provider")
            req.setValue("image/jpeg", forHTTPHeaderField: "Content-Type")
        } else if body != nil {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        return req
    }

    private func request(_ req: URLRequest) async throws -> J {
        let payload: (Data, URLResponse)
        do { payload = try await session.data(for: req) } catch {
            let image = req.value(forHTTPHeaderField: "Idempotency-Key") != nil
            throw WristError(image ? "连接中断。图片可能已提交，请先核对用量，未自动重发。" : "暂时无法连接，已保留本机数据。")
        }
        guard let response = payload.1 as? HTTPURLResponse, response.url == req.url,
            payload.0.count <= 4 * 1024 * 1024, let body = try? J.decode(payload.0)
        else {
            throw WristError("服务返回了无法确认的响应。")
        }
        guard response.statusCode == 200 else { throw ServiceFailure.decode(body["error"].string) }
        return body
    }

    func pair(_ line: String) async throws -> (ServiceLink, Bool) {
        let (origin, code) = try ServiceLink.parse(line)
        let form: J = ["client": "ios", "code": .str(code)]
        let result = try await request(
            Self.build(origin: origin, endpoint: "pair", method: "POST", body: form.encoded()))
        let token = result["token"].string
        let owner = result["owner"].string
        guard token.range(of: "^[a-zA-Z0-9_-]{43}\\z", options: .regularExpression) != nil,
            owner.range(of: "^[0-9a-f]{24}\\z", options: .regularExpression) != nil
        else {
            throw WristError("配对身份无法确认。")
        }
        return (ServiceLink(origin: origin, owner: owner, token: token), result["photos"].flag)
    }

    func fetch(_ link: ServiceLink, _ endpoint: String = "data", method: String = "GET", body: J? = nil)
        async throws -> J
    {
        try await request(
            Self.build(
                origin: link.origin, endpoint: endpoint, method: method,
                token: link.token, body: body?.encoded()))
    }

    func identify(_ link: ServiceLink, jpeg: Data, op: String, provider: PhotoProvider = .boohee) async throws -> J {
        let result = try await request(
            Self.build(
                origin: link.origin, endpoint: "recognitions", method: "POST",
                token: link.token, body: jpeg, imageKey: op, provider: provider))
        guard (result.obj["photo_provider"] ?? "boohee").string == provider.rawValue else {
            throw ServiceFailure.decode("provider")
        }
        return result
    }
}
