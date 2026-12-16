import Combine
import Foundation

@MainActor
final class WristStore: ObservableObject {
    let rules = Rules()
    private let reader = HealthReader()
    private let transport = Transport()
    @Published private(set) var book = Logbook.local(now: Date())
    @Published private(set) var demo = true
    @Published private(set) var view: J = [:]
    @Published private(set) var link: ServiceLink?
    @Published private(set) var status: J = [:]
    @Published private(set) var busy = false
    @Published private(set) var loaded = false
    @Published private(set) var backgroundLimited = false
    @Published private(set) var notice = ""
    @Published private(set) var conflicts: [J] = []
    @Published var metric = 0
    @Published var span = 7
    private var pendingRevision: Int?
    private var queue = [() -> Void]()
    private var scheduled = false
    private var lastActive: Date?
    var canEdit: Bool { loaded && !busy && conflicts.isEmpty }
    var photoProvider: PhotoProvider? { PhotoProvider.read(status) }
    var canIdentify: Bool { !demo && link != nil && photoProvider != nil }
    var source: String {
        if demo { return "示例" }
        if book.health != nil { return "Apple 健康" }
        switch book.source {
        case "garmin": return "佳明归档"
        case "apple": return "Apple 快照"
        default: return "仅记餐"
        }
    }
    var state: J { ["archive": book.archive, "notes": book.notes, "demo": .bool(demo)] }
    var unsent: Bool { !demo && book.needsUpload }
    var mealDay: String { demo ? book.archive["as_of"].string : CN.day(Date()) }

    func open() {
        guard !loaded else { return }
        do {
            if let saved = try Storage.read() {
                let connection = try Storage.link()
                try show(saved, demo: false)
                link = connection
                observe()
            } else {
                // A Keychain entry can survive reinstallation. It must not reconnect a fresh install.
                try Storage.set(nil)
                let payload = try rules.call("demo")
                try show(Logbook(archive: payload["archive"], notes: payload["notes"]), demo: true)
            }
            loaded = true
            notice = ""
        } catch { notice = "无法读取受保护的记录。解锁 iPhone 后重试，原文件未改动。" }
    }

    private func show(_ next: Logbook, demo sample: Bool, save: Bool = false) throws {
        let today = sample ? next.archive["as_of"].string : CN.day(Date())
        let data = try rules.call(
            "view",
            [
                "archive": next.archive, "notes": next.notes,
                "mealDay": .str(today), "span": J(span), "key": J(metric),
            ])
        if save && !sample { try Storage.save(next) }
        book = next
        demo = sample
        view = data
    }
    func redraw() {
        do { try show(book, demo: demo) } catch { report(error) }
    }
    func day(_ date: String) -> J {
        (try? rules.call("day", state.adding(["date": .str(date)]))) ?? .null
    }
    func activity(_ row: J) -> J {
        (try? rules.call("activity", state.adding(["id": row["id"], "index": row["index"]]))) ?? .null
    }
    func report(_ error: Error) {
        notice =
            (error is WristError || error is ServiceFailure)
            ? error.localizedDescription : "读取或保存未完成。请解锁设备，核对授权和可用空间。"
    }
    func dismissNotice() { notice = "" }

    private func observe() {
        guard book.health != nil else { return }
        reader.observe { [weak self] done in
            guard let self, self.book.health != nil else {
                done()
                return
            }
            self.queue.append(done)
            self.drain()
        }
    }
    private func drain() {
        guard !scheduled, !busy, !queue.isEmpty else { return }
        scheduled = true
        Task { @MainActor in
            await Task.yield()
            scheduled = false
            guard !busy else { return }
            let callbacks = queue
            queue.removeAll()
            defer { callbacks.forEach { $0() } }
            if book.health != nil && conflicts.isEmpty { await refresh(force: false, observer: true) }
        }
    }
    private func start() throws {
        guard canEdit else { throw WristError("请先完成同步或核对冲突。") }
        busy = true
        notice = ""
    }
    private func finish() {
        busy = false
        drain()
    }
    func foreground() async {
        open()
        guard loaded, !busy else { return }
        redraw()
        guard canEdit, !demo, Date().timeIntervalSince(lastActive ?? .distantPast) > 20 else { return }
        lastActive = Date()
        await refresh(force: false)
    }

    private func pullHealth(force: Bool, connect: Bool) async throws {
        let now = Date()
        var next = demo ? Logbook.local(now: now) : book
        let (cache, archive, confirmedRemoval) = try await reader.read(previous: next, now: now, force: force)
        let summary = try rules.call("import", ["archive": archive, "provider": "apple"])
        let newConnection = connect && next.health == nil
        let wasSharing = next.share
        if newConnection { next.requireNewConsent() }
        next.archive = summary
        if next.isEmpty && !book.isEmpty && !demo && !confirmedRemoval {
            throw WristError("Apple 健康这次没有返回可见记录。保留上次快照，请检查权限或在设置中清除旧记录。")
        }
        next.lastRead = now
        next.health = cache
        try show(next, demo: false, save: true)
        if connect {
            observe()
            backgroundLimited = !(await reader.enableBackground())
        }
        if next.isEmpty && !confirmedRemoval {
            notice = "未见可用数据。请检查手表是否同步，并在健康 App 的共享设置中核对读取权限。"
        } else if newConnection && wasSharing {
            notice = "已连接 Apple 健康。新来源暂存本机，如需在微信查看请重新开启同步。"
        }
    }

    func connectHealth() async {
        do {
            try start()
            defer { finish() }
            guard demo || book.source != "garmin" else { throw WristError("请先清除佳明快照，避免两种来源重复计算。") }
            try await reader.authorize()
            try await pullHealth(force: true, connect: true)
            try await synchronize()
        } catch { report(error) }
    }
    func stopHealth() {
        do {
            try start()
            defer { finish() }
            var next = book
            next.health = nil
            next.share = false
            try show(next, demo: false, save: true)
            reader.stop()
            notice = "已停止读取和共享，保留本机快照。可在 Apple 健康中撤销授权。"
        } catch { report(error) }
    }
    func refresh(force: Bool = true, observer: Bool = false) async {
        guard canEdit else { return }
        do {
            try start()
            defer { finish() }
            if book.health != nil {
                try await pullHealth(force: force, connect: false)
            } else if !demo && book.source == "local" {
                var next = book
                next.archive["as_of"] = .str(CN.day(Date()))
                try show(next, demo: false, save: true)
            } else {
                redraw()
            }
            if book.share {
                try await synchronize()
            } else if let link, !observer {
                status = try await transport.fetch(link, "status")
            }
        } catch { report(error) }
    }

    func importFile(_ url: URL) {
        do {
            try start()
            defer { finish() }
            guard demo || book.health == nil else { throw WristError("请先停止 Apple 健康读取。") }
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            let max = 32 * 1024 * 1024
            let file = try FileHandle(forReadingFrom: url)
            defer { try? file.close() }
            guard let bytes = try file.read(upToCount: max + 1), bytes.count <= max else {
                throw WristError("请选择小于 32 MiB 的单人项目 JSON。")
            }
            let archive = try rules.call("import", ["archive": try J.decode(bytes)])
            guard ["apple", "garmin"].contains(archive["provider"].string),
                !archive["activities"].list.contains(where: { $0["id"].string.hasPrefix("demo-") })
            else {
                throw WristError("请使用自己的单人手表归档。")
            }
            var next = demo ? Logbook.local(now: Date()) : book
            guard next.source == "local" || next.source == archive["provider"].string else {
                throw WristError("请先清除其他来源，避免混入本机补记。")
            }
            next.archive = archive
            next.lastRead = Date()
            // A file import is local until its owner explicitly enables sharing again.
            next.requireNewConsent()
            try show(next, demo: false, save: true)
            notice = "已在本机打开快照。请核对来源，需要时再开启同步。"
        } catch { report(error) }
    }

    func change(_ change: J) throws {
        try start()
        defer { finish() }
        var next = book
        next.notes = try rules.call("change", state.adding(["change": change]))
        try show(next, demo: demo, save: true)
        if !demo && next.share { Task { await self.syncNow() } }
    }

    func pair(_ line: String) async throws {
        try start()
        defer { finish() }
        let (connection, _) = try await transport.pair(line)
        var next = demo ? Logbook.local(now: Date()) : book
        guard next.owner == nil || next.owner == connection.owner else {
            try? await revoke(connection)
            throw WristError("配对码属于另一份档案。原记录没有发送，请核对配对码。")
        }
        next.requireNewConsent()
        next.owner = connection.owner
        try show(next, demo: false, save: true)
        try Storage.set(connection)
        link = connection
        status = [:] // Wait for the real disclosure, including the service provider.
        if let result = try? await transport.fetch(connection, "status") { status = result }
        notice = "已配对。同步默认关闭，健康记录和餐食仍在本机。"
    }

    func recognize(_ data: Data, op: String, provider: PhotoProvider, recipient: ServiceLink) async throws -> J {
        try start()
        defer { finish() }
        guard canIdentify, let link else { throw ServiceFailure.decode("disabled") }
        guard provider == photoProvider, recipient == link else { throw ServiceFailure.decode("provider") }
        do {
            let result = try await transport.identify(link, jpeg: data, op: op, provider: provider)
            status = status.adding(["day_left": result["day_left"], "month_left": result["month_left"]])
            return result["items"]
        } catch {
            status["day_left"] = .null
            status["month_left"] = .null
            throw error
        }
    }

    func setSharing(_ value: Bool) async {
        do {
            try start()
            defer { finish() }
            guard !demo, link != nil else { throw ServiceFailure.session }
            var next = book
            next.share = value
            try show(next, demo: false, save: true)
            if value { try await synchronize() }
        } catch { report(error) }
    }

    func syncNow(prefer: String? = nil) async {
        guard !busy, book.share, !demo else { return }
        if prefer == nil && !conflicts.isEmpty { return }
        busy = true
        notice = ""
        defer { finish() }
        do { try await synchronize(prefer: prefer) } catch { report(error) }
    }

    // The phone publishes the selected archive. Both clients may edit notes.
    // A paused/superseded pairing can never trigger a network write.
    private func synchronize(prefer: String? = nil) async throws {
        guard !demo, book.share, let link, link.owner == book.owner else { return }
        let remote = try await transport.fetch(link)
        guard let revision = remote["revision"].int, revision >= 0 else {
            throw WristError("无法确认远端版本，未上传。")
        }
        status = [
            "photos": remote["photos"], "day_left": remote["day_left"], "month_left": remote["month_left"],
            "photo_provider": remote.obj["photo_provider"] ?? "boohee",
        ]
        let notes = try rules.call("notes", ["notes": remote["notes"]])
        let decision = pendingRevision == revision ? prefer : nil
        var next = book
        var review = [J]()
        let server = remote["archive"]
        var stop = false
        if server != .null {
            let copy = try rules.call("import", ["archive": server, "provider": server["provider"]])
            if book.source == "local" && book.isEmpty {
                next.archive = copy
            } else if book.shouldReview(copy) {
                review.append([
                    "kind": "手表快照", "day": copy["as_of"],
                    "mine": .str(source + " · " + book.archive["as_of"].text),
                    "theirs": .str(copy["provider"].text + " · " + copy["as_of"].text + "（将暂停本机健康读取）"),
                ])
                if decision == "remote" {
                    next.archive = copy
                    next.health = nil
                    next.lastRead = nil
                    stop = true
                }
            }
        }
        let plan = try rules.call(
            "plan",
            [
                "base": book.base, "local": book.notes,
                "remote": notes, "prefer": .str(decision ?? ""),
            ])
        review += plan["conflicts"].list
        if !review.isEmpty && decision == nil {
            pendingRevision = revision
            conflicts = review
            notice = "两端的记录不同。请在设置里核对，尚未覆盖任何版本。"
            return
        }
        next.notes = plan["notes"]
        var saved = revision
        if server != next.archive || plan["changed"].flag {
            let payload: J = ["revision": J(revision), "archive": next.archive, "notes": next.notes]
            let response = try await transport.fetch(link, method: "PUT", body: payload)
            guard response["revision"].int == revision + 1 else { throw ServiceFailure.changed }
            saved = revision + 1
        }
        next.confirmed(revision: saved, at: Date())
        try show(next, demo: false, save: true)
        if stop { reader.stop() }
        pendingRevision = nil
        conflicts = []
    }

    private func revoke(_ link: ServiceLink) async throws {
        _ = try await transport.fetch(link, "logout", method: "POST")
    }

    func pauseAndKeepBoth() {
        guard loaded && !busy else { return }
        do {
            var next = book
            next.share = false
            try show(next, demo: false, save: true)
            pendingRevision = nil
            conflicts = []
            notice = "已暂停同步，两个版本分别保留。"
        } catch { report(error) }
    }

    func unlink(deleteServer: Bool) async {
        guard !busy, let link else { return }
        busy = true
        defer { finish() }
        do {
            var next = book
            next.share = false
            try show(next, demo: false, save: true)
            var offline = false
            if deleteServer {
                let result = try await transport.fetch(link, method: "DELETE")
                guard result["ok"].flag else { throw WristError("服务端没有确认删除。") }
                next.base = .emptyNotes
                next.owner = nil
                next.lastRevision = nil
                next.lastUpload = nil
                try show(next, demo: false, save: true)
            } else {
                do { try await revoke(link) } catch { offline = true }
            }
            try Storage.set(nil)
            self.link = nil
            status = [:]
            conflicts = []
            pendingRevision = nil
            notice =
                deleteServer
                ? "服务端已删除个人记录和两端授权。本机保留。" : (offline ? "已移除本机凭据。服务端未确认撤销，请在服务端撤销配对。" : "本机已解除配对，服务端记录保留。")
        } catch { report(error) }
    }

    func eraseLocal() {
        guard loaded, !busy, link == nil else { return }
        do {
            try Storage.set(nil)
            try Storage.erase()
            reader.stop()
            conflicts = []
            pendingRevision = nil
            backgroundLimited = false
            book = .local(now: Date())
            view = [:]
            loaded = false
            open()
        } catch { report(error) }
    }
}
