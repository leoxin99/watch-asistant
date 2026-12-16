import Foundation
import XCTest

@testable import WristCore

final class HealthTests: XCTestCase {
    let iso = ISO8601DateFormatter()
    func t(_ s: String) -> Date { iso.date(from: "2026-05-" + s + "+08:00")! }
    func seg(_ name: String, _ lo: String, _ hi: String, _ st: Stage, _ watch: Bool = true) -> Segment {
        Segment(id: name, start: t(lo), end: t(hi), stage: st, watch: watch)
    }
    func testBeijingMidnight() {
        XCTAssertEqual(CN.day(iso.date(from: "2026-05-01T16:01:00Z")!), "2026-05-02")
        XCTAssertEqual(CN.time(t("10T07:07:00")), "07:07")
        XCTAssertEqual(CN.local(CN.start(t("01T00:02:00"), offset: -1)), "2026-04-30 00:00:00")
    }
    func testOverlapDuplicatesAndNap() {
        let s = [
            seg("all", "01T23:30:00", "02T07:00:00", .unclassified, false),
            seg("a", "01T23:30:00", "02T04:00:00", .light),
            seg("b", "02T00:00:00", "02T01:00:00", .deep),
            seg("c", "02T01:00:00", "02T01:15:00", .awake),
            seg("d", "02T05:00:00", "02T06:00:00", .rem),
            seg("e", "02T13:00:00", "02T14:00:00", .light),
        ]
        let rows = SleepMath.summaries(s + s, now: t("03T12:00:00"))
        XCTAssertEqual(rows.count, 1)
        XCTAssertEqual(rows[0]["date"], "2026-05-02")
        XCTAssertEqual(rows[0]["total_min"], 435)
        XCTAssertEqual(rows[0]["awake_min"], 15)
        XCTAssertEqual(rows[0]["light_min"], 195)
        XCTAssertEqual(rows[0]["rem_min"], 60)
        XCTAssertEqual(rows[0]["deep_min"], 60)
        XCTAssertEqual(rows[0]["score"], .null)
    }
    func testMissingDoesNotTurnIntoZero() {
        let a = seg("night", "01T22:30:00", "02T06:00:00", .unclassified)
        let n = SleepMath.summaries([a], now: t("02T07:00:00"))[0]
        XCTAssertEqual(n["total_min"], 450)
        XCTAssertEqual(n["deep_min"], .null)
        XCTAssertEqual(n["awake_min"], .null)
        XCTAssertTrue(SleepMath.summaries([a], now: t("01T23:00:00")).isEmpty)
    }
    func testAnchorUpdatesAndDeletes() throws {
        let start = t("01T00:00:00")
        var cache = HealthCache(from: start)
        let a = seg("a", "02T22:30:00", "03T06:00:00", .deep)
        let b = WorkoutEvent(id: "b", start: t("02T17:00:00"), row: ["id": "b"])
        cache.ingest(sleep: [a, a], work: [b, b], deleteSleep: [], deleteWork: [], since: start)
        var archive = cache.archive(days: [["date": "2026-05-03", "steps": 0]], now: t("03T12:00:00"))
        XCTAssertEqual(archive["activities"].list.count, 1)
        XCTAssertTrue(archive["coverage"]["activities"].list.isEmpty)
        XCTAssertEqual(archive["coverage"]["partial"].list.count, 1)
        XCTAssertTrue(archive["daily"].list.isEmpty)
        cache.ingest(sleep: [], work: [], deleteSleep: ["a"], deleteWork: ["b"], since: start)
        archive = cache.archive(days: [], now: t("03T12:00:00"))
        XCTAssertTrue(archive["sleep"].list.isEmpty)
        XCTAssertTrue(archive["activities"].list.isEmpty)
        XCTAssertEqual(try J.decode(archive.encoded()), archive)
    }
    func testFirstWakeDateKeepsPreviousEvening() {
        let start = t("02T00:00:00")
        var cache = HealthCache(from: start)
        let rows = [
            seg("eve", "01T23:00:00", "02T00:00:00", .deep),
            seg("night", "02T00:00:00", "02T07:00:00", .light),
            seg("nap", "01T11:00:00", "01T12:00:00", .unclassified),
        ]
        cache.ingest(sleep: rows, work: [], deleteSleep: [], deleteWork: [], since: start)
        let out = cache.archive(days: [], now: t("03T08:00:00"))
        XCTAssertEqual(out["sleep"].list.count, 1)
        XCTAssertEqual(out["sleep"][0]["total_min"], 480)
    }
    func testCredentialBoundaries() {
        XCTAssertNoThrow(try ServiceLink.parse("https://me.example.com:443/ sample_test_1234567890"))
        for input in [
            "http://example.com", "https://example.com/foo", "https://user@example.com",
            "https://a.example.com?q=1", "https://example.com#token", "file:///private",
        ] {
            XCTAssertThrowsError(try ServiceLink.parse(input + " sample_test_1234567890"))
        }
    }
    func testLiftValidation() throws {
        XCTAssertEqual(try Input.weight("0"), 0)
        XCTAssertEqual(try Input.weight(""), .null)
        XCTAssertEqual(try Input.weight("2,75"), J(2.75))
        XCTAssertThrowsError(try Input.weight("-3"))
        XCTAssertThrowsError(try Input.weight("12.345"))
        XCTAssertThrowsError(try Input.positiveInt("0", max: 100))
        XCTAssertThrowsError(try Input.positiveInt("101", max: 100))
    }
}
