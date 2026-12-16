import Foundation
import XCTest

@testable import WristCore

final class MoreTests: XCTestCase {
    private let base = URL(string: "https://health.example.com")!
    private let fake = String(repeating: "A", count: 43)

    func testProviderConsentAndCompatibility() throws {
        XCTAssertEqual(PhotoProvider.read(["photos": true]), .boohee)
        XCTAssertNil(PhotoProvider.read(["photos": true, "photo_provider": "unknown"]))
        XCTAssertNil(PhotoProvider.read(["photos": false, "photo_provider": "deepseek"]))
        XCTAssertNil(PhotoProvider.read(["photos": true, "photo_provider": .null]))
        for provider in PhotoProvider.allCases {
            let status: J = ["photos": true, "photo_provider": .str(provider.rawValue)]
            XCTAssertEqual(PhotoProvider.read(status), provider)
            XCTAssertEqual(provider.policy.scheme, "https")
            let request = try Transport.build(
                origin: base, endpoint: "recognitions", method: "POST", token: fake,
                body: Data([1, 2]), imageKey: UUID().uuidString, provider: provider)
            XCTAssertEqual(request.value(forHTTPHeaderField: "X-Wrist-Provider"), provider.rawValue)
        }
    }

    func testOptionalAndBooleanRoundtrip() throws {
        let demo: J = ["steps": 0, "unknown": .null, "ratio": J(10.5), "flag": true, "label": "测试"]
        XCTAssertEqual(try J.decode(demo.encoded()), demo)
        XCTAssertEqual(demo["missing"].text, "—")
        XCTAssertEqual(demo["steps"].text, "0")
        XCTAssertEqual(demo["flag"].int, nil)
        XCTAssertEqual(demo["ratio"].int, nil)
        XCTAssertEqual(J(Double.infinity), .null)
    }

    func testPhotoNeverContainsHealthJSON() throws {
        let bytes = Data([255, 216, 255, 218, 0, 2, 255, 217])
        let op = UUID().uuidString
        let req = try Transport.build(
            origin: base, endpoint: "recognitions", method: "POST", token: fake, body: bytes, imageKey: op)
        XCTAssertEqual(req.httpBody, bytes)
        XCTAssertEqual(req.url?.path, "/v1/recognitions")
        XCTAssertNil(req.url?.query)
        XCTAssertEqual(req.value(forHTTPHeaderField: "Content-Type"), "image/jpeg")
        XCTAssertEqual(req.value(forHTTPHeaderField: "Idempotency-Key"), op)
        XCTAssertThrowsError(
            try Transport.build(
                origin: base, endpoint: "recognitions", method: "POST", token: fake,
                body: Data(count: 2_097_153), imageKey: op))
    }

    func testAuthorizationDoesNotFollowInputPaths() throws {
        let req = try Transport.build(origin: base, endpoint: "pair", method: "POST", body: Data())
        XCTAssertNil(req.value(forHTTPHeaderField: "Authorization"))
        XCTAssertThrowsError(try Transport.build(origin: base, endpoint: "pair", method: "POST", token: fake))
        XCTAssertThrowsError(
            try Transport.build(origin: base, endpoint: "data?key=x", method: "GET", token: fake))
        XCTAssertThrowsError(
            try Transport.build(
                origin: URL(string: "http://app.example.org")!, endpoint: "data", method: "GET", token: fake))
        XCTAssertThrowsError(
            try Transport.build(origin: base, endpoint: "data", method: "GET", token: fake + "\n"))
        XCTAssertEqual(ServiceFailure.decode("changed"), ServiceFailure.changed)
        XCTAssertEqual(ServiceFailure.decode("session"), ServiceFailure.session)
    }

    func testStripCommentsAndAPP1() throws {
        let raw = Data([
            255, 216, 255, 224, 0, 3, 1, 255, 225, 0, 4, 23, 45, 255, 254, 0, 4, 11, 11, 255, 218, 0, 2, 4,
            255, 217,
        ])
        let expected = Data([255, 216, 255, 224, 0, 3, 1, 255, 218, 0, 2, 4, 255, 217])
        XCTAssertEqual(try JPEG.clean(raw), expected)
        XCTAssertEqual(try JPEG.clean(expected), expected)
        for malformed in [Data(), Data(raw.dropLast()), Data([255, 216, 255, 254, 255, 255, 0, 255, 217])] {
            XCTAssertThrowsError(try JPEG.clean(malformed))
        }
    }

    func testNoRawSamplesInUpload() throws {
        let now = Date()
        let last = CN.start(now, offset: -1)
        var x = HealthCache(from: last)
        x.anchors["sleep"] = Data("NEVER_INCLUDE".utf8)
        let night = Segment(
            id: "NOT_SENT", start: last, end: last.addingTimeInterval(3600), stage: .light, watch: true)
        x.ingest(sleep: [night], work: [], deleteSleep: [], deleteWork: [], since: last)
        let projection = x.archive(days: [], now: now)
        XCTAssertFalse(projection.pretty.contains("NOT_SENT"))
        XCTAssertFalse(projection.pretty.contains("anchors"))
        XCTAssertFalse(projection.pretty.contains("watch"))
        XCTAssertEqual(projection["sleep"][0]["total_min"], 60)
        let book = Logbook(archive: projection, health: x)
        XCTAssertEqual(try JSONDecoder().decode(Logbook.self, from: JSONEncoder().encode(book)), book)
        XCTAssertFalse(book.share)
    }

    func testOneOvernightDayGapAndRanking() {
        let d = CN.start(Date(), offset: -1)
        func piece(_ id: String, _ hours: Double, _ duration: Double, _ stage: Stage, _ watch: Bool) -> Segment
        {
            Segment(
                id: id, start: d.addingTimeInterval(hours * 3600),
                end: d.addingTimeInterval((hours + duration) * 3600),
                stage: stage, watch: watch)
        }
        let rows = SleepMath.summaries(
            [
                piece("detail", -1, 6, .rem, true), piece("other", -1, 6, .deep, false),
                piece("nap", 11, 0.75, .light, true),
            ], now: Date())
        XCTAssertEqual(rows[0]["rem_min"], 360)
        XCTAssertEqual(rows[0]["total_min"], 360)
        XCTAssertEqual(rows[0]["deep_min"], .null)
    }
}

extension MoreTests {
    func testFirstShareAfterChangingDeviceOrDataSource() {
        var book = Logbook.local(now: Date(timeIntervalSince1970: 1_700_000_000))
        let remote: J = ["provider": "apple", "daily": [["date": "2026-01-02", "steps": 2]]]
        XCTAssertFalse(book.shouldReview(remote))
        book.archive = ["provider": "apple", "daily": [["date": "2026-01-02", "steps": 1]]]
        book.owner = "same-profile"
        book.base = ["edits": [], "meals": [["id": "before"]]]
        let before = book.base
        book.share = true
        book.lastUpload = Date()
        book.lastRevision = 5
        XCTAssertFalse(book.shouldReview(remote))
        XCTAssertTrue(book.shouldReview(["provider": "garmin"]))
        book.requireNewConsent()
        XCTAssertFalse(book.share)
        XCTAssertNil(book.lastRevision)
        XCTAssertNil(book.lastUpload)
        XCTAssertTrue(book.shouldReview(remote))
        XCTAssertFalse(book.shouldReview(book.archive))
        XCTAssertEqual(book.base, before)
        XCTAssertEqual(book.owner, "same-profile")
    }
}

extension MoreTests {
    func testUnsyncedHealthRefreshSurvivesRestart() throws {
        let now = Date(timeIntervalSince1970: 1_700_000_000)
        var book = Logbook.local(now: now)
        book.share = true
        XCTAssertTrue(book.needsUpload)
        book.confirmed(revision: 2, at: now)
        XCTAssertFalse(book.needsUpload)
        let existing = book.archive
        book.archive = existing
        XCTAssertFalse(book.needsUpload)
        book.archive["daily"] = [["date": "2023-11-13", "steps": 9753]]
        XCTAssertTrue(book.needsUpload)
        var restored = try JSONDecoder().decode(Logbook.self, from: JSONEncoder().encode(book))
        XCTAssertTrue(restored.needsUpload)
        restored.confirmed(revision: 3, at: now)
        XCTAssertFalse(restored.needsUpload)
        restored.notes = ["meals": [["id": "changed"]], "edits": []]
        XCTAssertTrue(restored.needsUpload)
        restored.share = false
        XCTAssertFalse(restored.needsUpload)
    }
}
