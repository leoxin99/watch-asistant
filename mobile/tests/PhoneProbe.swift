// Compile only with ios/Core/*.swift. No native target or outside network needed.
import Foundation

#if canImport(FoundationNetworking)
    import FoundationNetworking
#endif

@main
struct Probe {
    static func main() async {
        do {
            guard let line = readLine(), line.hasPrefix("https://127.0.0.1:"),
                let address = try? ServiceLink.parse(line).0, address.host == "127.0.0.1"
            else {
                throw WristError("Missing loopback")
            }
            let config = URLSessionConfiguration.ephemeral
            config.protocolClasses = [LoopbackProtocol.self]
            let transport = Transport(configuration: config)
            let (link, _) = try await transport.pair(line)
            let data = try await transport.fetch(link)
            guard data["revision"] == 0, data["archive"] == .null else {
                throw WristError("Unexpected account")
            }
            let now = Date()
            var cache = HealthCache(from: CN.start(now, offset: -4))
            let start = CN.start(now, offset: -1).addingTimeInterval(6 * 3600)
            let a: J = [
                "id": "hk-probe", "start_local": .str(CN.local(start)), "type": "running",
                "duration_sec": 2400, "distance_m": 5000, "avg_hr": 140,
            ]
            cache.ingest(
                sleep: [
                    Segment(
                        id: "s", start: CN.start(now).addingTimeInterval(-8 * 3600),
                        end: CN.start(now), stage: .unclassified, watch: true)
                ],
                work: [WorkoutEvent(id: "hk-probe", start: start, row: a)], deleteSleep: [], deleteWork: [],
                since: CN.start(now, offset: -2))
            let payload = cache.archive(days: [["date": .str(CN.day(start)), "steps": 5000]], now: now)
            let body: J = ["revision": 0, "notes": J.emptyNotes, "archive": payload]
            let saved = try await transport.fetch(link, method: "PUT", body: body)
            guard saved["revision"] == 1 else { throw WristError("Save failed") }
            let copy = try await transport.fetch(link)
            guard copy["archive"] == payload else { throw WristError("Type preservation failed") }
            do {
                _ = try await transport.fetch(link, method: "PUT", body: body)
                throw WristError("Missed stale revision")
            } catch ServiceFailure.changed {}
            _ = try await transport.fetch(link, "logout", method: "POST")
            do {
                _ = try await transport.fetch(link)
                throw WristError("Missed revoked session")
            } catch ServiceFailure.session {}
            print(
                "Swift ✓  test URLProtocol over local TLS, pair, daily records, sleep and workout, revision conflict and logout"
            )
        } catch {
            print("Swift probe failed: \(error.localizedDescription)")
            exit(1)
        }
    }
}
