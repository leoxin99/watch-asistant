import CryptoKit
import Foundation
import HealthKit

/// One way, from Apple Health on this iPhone. No write types, routes or per-beat exports.
@MainActor
final class HealthReader {
    private let store = HKHealthStore()
    private let sleep = HKCategoryType(.sleepAnalysis)
    private let workout = HKObjectType.workoutType()
    private let steps = HKQuantityType(.stepCount)
    private let pulse = HKQuantityType(.heartRate)
    private let resting = HKQuantityType(.restingHeartRate)
    private let bpm = HKUnit.count().unitDivided(by: .minute())
    private var observers = [HKObserverQuery]()
    private var observed: [HKSampleType] { [sleep, workout, steps, pulse, resting] }
    private var distances: [HKQuantityType] {
        [.init(.distanceWalkingRunning), .init(.distanceCycling), .init(.distanceSwimming)]
    }

    func authorize() async throws {
        guard HKHealthStore.isHealthDataAvailable() else {
            throw WristError("这台设备不支持 Apple 健康。请在已配对手表的 iPhone 上打开。")
        }
        var types = Set<HKObjectType>(observed)
        for type in distances { types.insert(type) }
        try await store.requestAuthorization(toShare: [], read: types)
        // A completed authorization dialog tells us nothing about read permission.
    }

    /// HealthKit calls completion only after the app has taken responsibility for
    /// processing this notification. The model batches notifications and persists first.
    func observe(_ notify: @escaping @MainActor (@escaping () -> Void) -> Void) {
        guard observers.isEmpty, HKHealthStore.isHealthDataAvailable() else { return }
        for type in observed {
            let query = HKObserverQuery(sampleType: type, predicate: nil) { _, done, error in
                if error != nil {
                    done()
                    return
                }
                Task { @MainActor in notify({ done() }) }
            }
            observers.append(query)
            store.execute(query)
        }
    }

    func enableBackground() async -> Bool {
        var all = true
        for type in observed {
            do { try await store.enableBackgroundDelivery(for: type, frequency: .hourly) } catch {
                all = false
            }
        }
        return all
    }

    func stop() {
        for query in observers { store.stop(query) }
        observers.removeAll()
        store.disableAllBackgroundDelivery { _, _ in }
    }

    private func anchored(_ type: HKSampleType, _ since: Date, _ stored: Data?) async throws
        -> ([HKSample], [String], Data)
    {
        let anchor = try stored.flatMap {
            try NSKeyedUnarchiver.unarchivedObject(ofClass: HKQueryAnchor.self, from: $0)
        }
        let predicate = HKQuery.predicateForSamples(withStart: since, end: nil)
        return try await withCheckedThrowingContinuation { continuation in
            let query = HKAnchoredObjectQuery(
                type: type, predicate: predicate, anchor: anchor,
                limit: HKObjectQueryNoLimit
            ) { _, added, removed, next, error in
                if let error {
                    continuation.resume(throwing: error)
                    return
                }
                guard let next else {
                    continuation.resume(throwing: WristError("健康数据尚未准备好，请解锁后刷新。"))
                    return
                }
                do {
                    let data = try NSKeyedArchiver.archivedData(
                        withRootObject: next, requiringSecureCoding: true)
                    continuation.resume(
                        returning: (added ?? [], (removed ?? []).map { Self.id($0.uuid) }, data))
                } catch { continuation.resume(throwing: error) }
            }
            store.execute(query)
        }
    }

    nonisolated private static func id(_ uuid: UUID) -> String {
        let digest = SHA256.hash(data: Data(("wrist-v1/" + uuid.uuidString).utf8))
        return "hk-" + digest.prefix(16).map { String(format: "%02x", $0) }.joined()
    }

    private func segment(_ sample: HKSample) -> Segment? {
        guard let s = sample as? HKCategorySample, let value = HKCategoryValueSleepAnalysis(rawValue: s.value)
        else { return nil }
        let stage: Stage
        switch value {
        case .asleepREM: stage = .rem
        case .asleepCore: stage = .light
        case .asleepDeep: stage = .deep
        case .awake: stage = .awake
        case .asleepUnspecified: stage = .unclassified
        default: return nil  // In bed alone isn't sleep.
        }
        return Segment(
            id: Self.id(s.uuid), start: s.startDate, end: s.endDate, stage: stage,
            watch: s.sourceRevision.productType?.hasPrefix("Watch") ?? false)
    }

    private func associatedHeartRate(_ session: HKWorkout) async -> HKStatistics? {
        // Only use samples explicitly associated with this workout. A whole-day
        // maximum or a nearby recording can belong to an entirely different session.
        await withCheckedContinuation { continuation in
            let query = HKStatisticsQuery(
                quantityType: pulse,
                quantitySamplePredicate: HKQuery.predicateForObjects(from: session),
                options: [.discreteAverage, .discreteMax]
            ) { _, statistics, _ in
                continuation.resume(returning: statistics)
            }
            store.execute(query)
        }
    }

    private func event(_ sample: HKSample, recent: Date) async -> WorkoutEvent? {
        guard let w = sample as? HKWorkout else { return nil }
        let indoor = (w.metadata?[HKMetadataKeyIndoorWorkout] as? NSNumber)?.boolValue ?? false
        let kind: String
        var metric: HKQuantityType?
        switch w.workoutActivityType {
        case .traditionalStrengthTraining: kind = "传统力量训练"
        case .functionalStrengthTraining: kind = "功能性力量训练"
        case .running:
            kind = indoor ? "indoor_running" : "running"
            metric = distances[0]
        case .walking:
            kind = indoor ? "indoor_walking" : "walking"
            metric = distances[0]
        case .hiking:
            kind = "hiking"
            metric = distances[0]
        case .cycling:
            kind = indoor ? "indoor_cycling" : "cycling"
            metric = distances[1]
        case .swimming:
            kind = "swimming"
            metric = distances[2]
        case .elliptical: kind = "elliptical"
        case .rowing: kind = indoor ? "indoor_rowing" : "rowing"
        case .yoga: kind = "yoga"
        case .coreTraining: kind = "核心训练"
        case .highIntensityIntervalTraining: kind = "高强度间歇训练"
        case .badminton: kind = "badminton"
        case .basketball: kind = "basketball"
        case .tennis: kind = "tennis"
        case .soccer: kind = "足球"
        case .pilates: kind = "pilates"
        case .mixedCardio: kind = "混合有氧"
        case .stairClimbing: kind = "爬楼梯"
        case .dance: kind = "舞蹈"
        case .flexibility: kind = "柔韧性训练"
        default: kind = "Apple 运动 \(w.workoutActivityType.rawValue)"
        }
        let heart = w.statistics(for: pulse)
        var average = heart?.averageQuantity()?.doubleValue(for: bpm)
        var maximum = heart?.maximumQuantity()?.doubleValue(for: bpm)
        if w.startDate >= recent && (average == nil || maximum == nil),
            let related = await associatedHeartRate(w)
        {
            average = average ?? related.averageQuantity()?.doubleValue(for: bpm)
            maximum = maximum ?? related.maximumQuantity()?.doubleValue(for: bpm)
        }
        let length = metric.flatMap { w.statistics(for: $0)?.sumQuantity()?.doubleValue(for: .meter()) }
        let id = Self.id(w.uuid)
        let row: J = [
            "id": .str(id), "start_local": .str(CN.local(w.startDate)), "type": .str(kind),
            "elapsed_sec": J(w.endDate.timeIntervalSince(w.startDate)), "duration_sec": J(w.duration),
            "distance_m": J(length), "avg_hr": J(average),
            "max_hr": J(maximum),
        ]
        return WorkoutEvent(id: id, start: w.startDate, row: row)
    }

    private func statistics(
        _ type: HKQuantityType, _ fields: HKStatisticsOptions,
        from: Date, to: Date
    ) async throws -> [HKStatistics] {
        let filter = HKQuery.predicateForSamples(withStart: from, end: to)
        var interval = DateComponents()
        interval.calendar = CN.calendar
        interval.timeZone = CN.calendar.timeZone
        interval.day = 1
        return try await withCheckedThrowingContinuation { continuation in
            let query = HKStatisticsCollectionQuery(
                quantityType: type, quantitySamplePredicate: filter,
                options: fields, anchorDate: from, intervalComponents: interval)
            query.initialResultsHandler = { _, results, error in
                if (error as? HKError)?.code == .errorNoData {
                    continuation.resume(returning: [])
                    return
                }
                if let error {
                    continuation.resume(throwing: error)
                    return
                }
                guard let results else {
                    continuation.resume(throwing: WristError("日常汇总暂不可用。"))
                    return
                }
                var rows = [HKStatistics]()
                results.enumerateStatistics(from: from, to: to.addingTimeInterval(-1)) { s, _ in
                    if s.startDate >= from && s.startDate < to { rows.append(s) }
                }
                continuation.resume(returning: rows)
            }
            store.execute(query)
        }
    }

    // Keep the anchored predicate fixed for the life of each cursor. Rebuild at
    // least daily and on manual refresh to honor purges and authorization changes.
    func read(previous: Logbook, now: Date, force: Bool) async throws -> (HealthCache, J, Bool) {
        let today = CN.start(now)
        let first = CN.start(now, offset: 1 - CN.days)
        let census = force || previous.health == nil || previous.health?.lastCensus.map(CN.day) != CN.day(now)
        var cache = census ? HealthCache(from: first) : (previous.health ?? HealthCache(from: first))
        let sl = try await anchored(sleep, CN.start(cache.from, offset: -1), cache.anchors["sleep"])
        let wk = try await anchored(workout, cache.from, cache.anchors["workouts"])
        let cutoff = CN.start(now, offset: -7)
        var sessions = [WorkoutEvent]()
        for sample in wk.0 {
            if let new = await event(sample, recent: cutoff) { sessions.append(new) }
        }
        let confirmedRemoval =
            sl.1.contains { cache.nights[$0] != nil } || wk.1.contains { cache.workouts[$0] != nil }
        cache.ingest(
            sleep: sl.0.compactMap(segment), work: sessions,
            deleteSleep: sl.1, deleteWork: wk.1, since: first)
        cache.anchors["sleep"] = sl.2
        cache.anchors["workouts"] = wk.2

        let since = census ? first : CN.start(now, offset: -7)
        var days = [String: J]()
        if !census {
            for r in previous.archive["daily"].list where r["date"].string < CN.day(since) {
                days[r["date"].string] = r
            }
        }
        func add(_ s: HKStatistics, _ name: String, _ value: Double?) {
            guard let value, value.isFinite else { return }
            let date = CN.day(s.startDate)
            days[date, default: ["date": .str(date)]][name] = J(value.rounded())
        }
        for s in try await statistics(steps, .cumulativeSum, from: since, to: today) {
            add(s, "steps", s.sumQuantity()?.doubleValue(for: .count()))
        }
        for s in try await statistics(resting, .discreteAverage, from: since, to: today) {
            add(s, "resting_hr", s.averageQuantity()?.doubleValue(for: bpm))
        }
        for s in try await statistics(pulse, [.discreteMin, .discreteMax], from: since, to: today) {
            add(s, "min_hr", s.minimumQuantity()?.doubleValue(for: bpm))
            add(s, "max_hr", s.maximumQuantity()?.doubleValue(for: bpm))
        }
        if census { cache.lastCensus = now }
        return (cache, cache.archive(days: Array(days.values), now: now), confirmedRemoval)
    }
}
