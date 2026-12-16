import Foundation

/// Value-only wire format shared with the bundled rules engine. Numbers and booleans
/// stay distinct. A missing value remains null throughout the service and both clients.
enum J: Codable, Equatable, Sendable, ExpressibleByDictionaryLiteral, ExpressibleByStringLiteral,
    ExpressibleByIntegerLiteral, ExpressibleByBooleanLiteral, ExpressibleByArrayLiteral
{
    case null
    case num(Double)
    case str(String)
    case bool(Bool)
    case array([J])
    case object([String: J])
    init(dictionaryLiteral elements: (String, J)...) {
        self = .object(Dictionary(uniqueKeysWithValues: elements))
    }
    init(stringLiteral value: String) { self = .str(value) }
    init(integerLiteral value: Int) { self = .num(Double(value)) }
    init(booleanLiteral value: Bool) { self = .bool(value) }
    init(arrayLiteral elements: J...) { self = .array(elements) }
    init(_ n: Int) { self = .num(Double(n)) }
    init(_ n: Double?) { self = n.flatMap { $0.isFinite ? .num($0) : nil } ?? .null }
    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if c.decodeNil() {
            self = .null
        } else if let flag = try? c.decode(Bool.self) {
            self = .bool(flag)
        } else if let v = try? c.decode(Double.self) {
            self = .num(v)
        } else if let text = try? c.decode(String.self) {
            self = .str(text)
        } else if let rows = try? c.decode([J].self) {
            self = .array(rows)
        } else {
            self = .object(try c.decode([String: J].self))
        }
    }
    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .null: try c.encodeNil()
        case .bool(let b): try c.encode(b)
        case .str(let s): try c.encode(s)
        case .num(let n): try c.encode(n)
        case .array(let a): try c.encode(a)
        case .object(let o): try c.encode(o)
        }
    }
    var obj: [String: J] {
        if case .object(let v) = self { return v }
        return [:]
    }
    var list: [J] {
        if case .array(let v) = self { return v }
        return []
    }
    var string: String {
        if case .str(let s) = self { return s }
        return ""
    }
    var flag: Bool {
        if case .bool(let b) = self { return b }
        return false
    }
    var number: Double? {
        if case .num(let x) = self { return x }
        return nil
    }
    var int: Int? { number.flatMap { Int(exactly: $0) } }
    var text: String {
        switch self {
        case .str(let s): return s.isEmpty ? "—" : s
        case .num(let n): return int.map(String.init) ?? String(n)
        case .bool(let b): return b ? "是" : "否"
        default: return "—"
        }
    }
    subscript(_ k: String) -> J {
        get { obj[k] ?? .null }
        set {
            var next = obj
            next[k] = newValue
            self = .object(next)
        }
    }
    subscript(_ i: Int) -> J { list.indices.contains(i) ? list[i] : .null }
    func adding(_ extras: [String: J]) -> J {
        .object(obj.merging(extras, uniquingKeysWith: { _, new in new }))
    }
    static func decode(_ data: Data) throws -> J { try JSONDecoder().decode(J.self, from: data) }
    func encoded(pretty: Bool = false) throws -> Data {
        let encoder = JSONEncoder()
        if pretty { encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes] }
        return try encoder.encode(self)
    }
    var pretty: String { (try? String(decoding: encoded(pretty: true), as: UTF8.self)) ?? "暂时无法显示" }
    static let emptyNotes: J = ["meals": [], "edits": []]
}

struct WristError: LocalizedError, Equatable {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}
struct ServiceLink: Codable, Equatable {
    let origin: URL
    let owner: String
    let token: String
    static func parse(_ line: String) throws -> (URL, String) {
        let parts = line.split(whereSeparator: { $0.isWhitespace })
        guard parts.count == 2, let c = URLComponents(string: String(parts[0])),
            c.scheme?.lowercased() == "https", let host = c.host, !host.isEmpty,
            host.range(of: "^[A-Za-z0-9.-]+$", options: .regularExpression) != nil,
            c.user == nil, c.password == nil, c.query == nil, c.fragment == nil,
            c.port == nil || (1...65535).contains(c.port!), c.path == "" || c.path == "/", let origin = c.url,
            parts[1].range(of: "^[A-Za-z0-9_-]{16,128}$", options: .regularExpression) != nil
        else {
            throw WristError("请粘贴自己服务器生成的 HTTPS 地址和一次性配对码。")
        }
        return (origin, String(parts[1]))
    }
}
struct Logbook: Codable, Equatable {
    var archive: J {
        didSet { if archive != oldValue { archivePending = true } }
    }
    // Optional for archives saved by earlier builds. Retain a failed upload across launches.
    private(set) var archivePending: Bool? = nil
    var notes: J = .emptyNotes
    var owner: String? = nil
    var base: J = .emptyNotes
    var lastRevision: Int? = nil
    var share: Bool = false
    var lastUpload: Date? = nil
    var lastRead: Date? = nil
    var health: HealthCache? = nil
    var needsUpload: Bool { share && (archivePending == true || notes != base || lastRevision == nil) }
    mutating func confirmed(revision: Int, at now: Date) {
        archivePending = false
        base = notes
        lastRevision = revision
        lastUpload = now
    }

    var source: String { archive["provider"].string }
    var isEmpty: Bool { ["daily", "sleep", "activities"].allSatisfy { archive[$0].list.isEmpty } }
    // A previous device, file or source may have left a different snapshot on the server.
    // Reconfirm on the next sync. Keep the notes base for three-way merging.
    mutating func requireNewConsent() {
        share = false
        lastRevision = nil
        lastUpload = nil
    }

    func shouldReview(_ remote: J) -> Bool {
        guard remote != archive else { return false }
        if source == "local" && isEmpty { return false }
        return lastRevision == nil || (remote["provider"].string != source && remote["provider"] != "local")
    }

    static func local(now: Date) -> Logbook {
        Logbook(archive: [
            "as_of": .str(CN.day(now)), "provider": "local", "sleep": [], "daily": [], "activities": [],
            "coverage": ["activities": []],
        ])
    }
}
