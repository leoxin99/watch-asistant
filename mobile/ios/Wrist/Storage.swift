import Foundation
import Security

enum Storage {
    private static func dir() throws -> URL {
        let fs = FileManager.default
        var folder = try fs.url(
            for: .applicationSupportDirectory, in: .userDomainMask,
            appropriateFor: nil, create: true
        ).appendingPathComponent("Wrist", isDirectory: true)
        if !fs.fileExists(atPath: folder.path) {
            try fs.createDirectory(
                at: folder, withIntermediateDirectories: true,
                attributes: [.protectionKey: FileProtectionType.complete])
        }
        var flags = URLResourceValues()
        flags.isExcludedFromBackup = true
        try folder.setResourceValues(flags)
        return folder
    }
    private static func file() throws -> URL { try dir().appendingPathComponent("private-v1") }

    static func read() throws -> Logbook? {
        let target = try file()
        do {
            let bytes = try Data(contentsOf: target)
            return try JSONDecoder().decode(Logbook.self, from: bytes)
        } catch CocoaError.fileReadNoSuchFile { return nil }
    }

    static func save(_ log: Logbook) throws {
        let target = try file()
        let data = try JSONEncoder().encode(log)
        try data.write(to: target, options: [.atomic, .completeFileProtection])
    }

    static func erase() throws {
        let target = try file()
        if FileManager.default.fileExists(atPath: target.path) {
            try FileManager.default.removeItem(at: target)
        }
    }

    private static var query: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: (Bundle.main.bundleIdentifier ?? "Wrist") + ".v1",
            kSecAttrAccount as String: "connection",
            kSecAttrSynchronizable as String: false,
        ]
    }

    static func link() throws -> ServiceLink? {
        var q = query
        var result: CFTypeRef?
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        let code = SecItemCopyMatching(q as CFDictionary, &result)
        if code == errSecItemNotFound { return nil }
        guard code == errSecSuccess, let data = result as? Data else {
            throw WristError("请先解锁 iPhone。")
        }
        return try JSONDecoder().decode(ServiceLink.self, from: data)
    }
    static func set(_ link: ServiceLink?) throws {
        let success: Bool
        if let link {
            let fields: [String: Any] = [
                kSecValueData as String: try JSONEncoder().encode(link),
                kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
            ]
            var code = SecItemUpdate(query as CFDictionary, fields as CFDictionary)
            if code == errSecItemNotFound {
                code = SecItemAdd(query.merging(fields) { _, v in v } as CFDictionary, nil)
            }
            success = code == errSecSuccess
        } else {
            let code = SecItemDelete(query as CFDictionary)
            success = code == errSecSuccess || code == errSecItemNotFound
        }
        if !success { throw WristError("钥匙串不可用，请解锁后重试。") }
    }
}
