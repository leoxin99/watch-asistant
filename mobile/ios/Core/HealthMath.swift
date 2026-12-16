import Foundation

enum CN {
    static var calendar: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "Asia/Shanghai")!
        return c
    }
    static func day(_ date: Date) -> String {
        let x = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", x.year!, x.month!, x.day!)
    }
    static func local(_ date: Date) -> String {
        let c = calendar.dateComponents([.hour, .minute, .second], from: date)
        return day(date) + String(format: " %02d:%02d:%02d", c.hour!, c.minute!, c.second!)
    }
    static func start(_ date: Date, offset: Int = 0) -> Date {
        let c = calendar
        return c.date(byAdding: .day, value: offset, to: c.startOfDay(for: date))!
    }
    static func time(_ date: Date) -> String { String(local(date).suffix(8).prefix(5)) }
    static let days = 190
}
enum Stage: String, Codable, Sendable {
    case deep, light, rem, awake, unclassified
    var priority: Int {
        switch self {
        case .awake: return 5
        case .deep: return 4
        case .rem: return 3
        case .light: return 2
        case .unclassified: return 1
        }
    }
}
struct Segment: Codable, Equatable, Sendable {
    let id: String
    let start: Date
    let end: Date
    let stage: Stage
    let watch: Bool
}
struct WorkoutEvent: Codable, Equatable, Sendable {
    let id: String
    let start: Date
    let row: J
}
struct HealthCache: Codable, Equatable, Sendable {
    var from: Date
    var anchors: [String: Data] = [:]
    var nights: [String: Segment] = [:]
    var workouts: [String: WorkoutEvent] = [:]
    var lastCensus: Date? = nil
    mutating func ingest(
        sleep: [Segment], work: [WorkoutEvent], deleteSleep: [String], deleteWork: [String], since: Date
    ) {
        // Include the evening before the oldest wake date; otherwise a 23:00–07:00
        // sleep at the history boundary would be truncated at midnight.
        let sleepCutoff = CN.start(since, offset: -1)
        for r in sleep where r.end > sleepCutoff && r.end > r.start { nights[r.id] = r }
        for w in work where w.start >= since { workouts[w.id] = w }
        for id in deleteSleep { nights.removeValue(forKey: id) }
        for id in deleteWork { workouts.removeValue(forKey: id) }
        nights = nights.filter { $0.value.end > sleepCutoff }
        workouts = workouts.filter { $0.value.start >= since }
    }
    func archive(days: [J], now: Date) -> J {
        let date = CN.day(now)
        let daily = days.filter { $0["date"].string < date }.sorted { $0["date"].string < $1["date"].string }
        let active = workouts.values.filter { $0.start <= now }.sorted { a, b in
            a.start == b.start ? a.id < b.id : a.start < b.start
        }
        let visible = Array(Set(active.map { CN.day($0.start) })).sorted()
        let firstDay = CN.day(from)
        let sleep = SleepMath.summaries(Array(nights.values), now: now).filter {
            $0["date"].string >= firstDay
        }
        // HealthKit intentionally hides read denial. We can use returned workouts
        // individually but lack evidence of an empty day or a complete workout list.
        return [
            "as_of": .str(date), "provider": "apple", "sleep": .array(sleep), "daily": .array(daily),
            "activities": .array(active.map(\.row)),
            "coverage": ["activities": [], "partial": .array(visible.map(J.str))],
        ]
    }
}

enum SleepMath {
    private struct Block {
        var start: Date
        var end: Date
        var pieces: [Segment]
    }
    static func summaries(_ segments: [Segment], now: Date) -> [J] {
        // A long overlapping 'in bed' sample would connect a nap to another
        // session. The adapter drops it before reaching this stage.
        let valid = segments.filter {
            $0.end <= $0.start.addingTimeInterval(86400) && $0.start < $0.end && $0.end <= now
        }
        .sorted { $0.start < $1.start }
        var blocks = [Block]()
        for seg in valid {
            if let last = blocks.indices.last, seg.start.timeIntervalSince(blocks[last].end) <= 90 * 60 {
                blocks[last].pieces.append(seg)
                blocks[last].end = max(blocks[last].end, seg.end)
            } else {
                blocks.append(Block(start: seg.start, end: seg.end, pieces: [seg]))
            }
        }
        var nights = [String: J]()
        for b in blocks {
            guard b.end.timeIntervalSince(b.start) <= 86400 else { continue }
            // Sweep interval boundaries once, keeping a count per precedence level.
            // Overlaps never add time, even for thousands of records from two devices.
            var events = [Date: [(Int, Int)]]()
            var stage = [Int: Stage]()
            for sample in b.pieces {
                let rank = score(sample)
                events[sample.start, default: []].append((rank, 1))
                events[sample.end, default: []].append((rank, -1))
                stage[rank] = sample.stage
            }
            var counts = [Int: Int]()
            var totals = [Stage: Double]()
            var first: Date?
            var last: Date?
            var lo = b.start
            for hi in events.keys.sorted() {
                if hi > lo, let best = counts.keys.max(), let selected = stage[best] {
                    totals[selected, default: 0] += hi.timeIntervalSince(lo) / 60
                    if selected != .awake {
                        if first == nil { first = lo }
                        last = hi
                    }
                }
                for (rank, delta) in events[hi] ?? [] {
                    counts[rank, default: 0] += delta
                    if counts[rank] == 0 { counts.removeValue(forKey: rank) }
                }
                lo = hi
            }
            guard let start = first, let end = last else { continue }
            let d = CN.day(end)
            let total = [Stage.light, .deep, .rem, .unclassified].reduce(0.0) { $0 + totals[$1, default: 0] }
            guard total > 0, total <= 1440, total > (nights[d]?["total_min"].number ?? 0) else { continue }
            var row: J = [
                "date": .str(d), "start": .str(CN.local(start)), "end": .str(CN.local(end)),
                "total_min": J(total),
            ]
            // A missing sleep phase or no reported wakes is not a measured zero.
            for (kind, key) in [
                (Stage.deep, "deep_min"), (.light, "light_min"), (.rem, "rem_min"), (.awake, "awake_min"),
            ] {
                if let value = totals[kind] { row[key] = J(value) }
            }
            nights[d] = row
        }
        return nights.keys.sorted().compactMap { nights[$0] }
    }
    private static func score(_ s: Segment) -> Int {
        (s.stage == .unclassified ? 0 : 100) + (s.watch ? 10 : 0) + s.stage.priority
    }
}

enum Input {
    static func positiveInt(_ text: String, max: Int, optional: Bool = false) throws -> J {
        if optional && text.isEmpty { return .null }
        guard text.range(of: "^[0-9]{1,4}$", options: .regularExpression) != nil,
            let value = Int(text), (1...max).contains(value)
        else { throw WristError("请填 1 至 \(max) 的整数。") }
        return J(value)
    }
    static func weight(_ text: String) throws -> J {
        if text.isEmpty { return .null }
        let s = text.replacingOccurrences(of: ",", with: ".")
        guard s.range(of: "^[0-9]{1,4}([.][0-9]{1,2})?$", options: .regularExpression) != nil,
            let v = Double(s), v <= 2000
        else {
            throw WristError("重量应在 0 到 2,000 公斤之间，最多两位小数。")
        }
        return J(v)
    }
}
