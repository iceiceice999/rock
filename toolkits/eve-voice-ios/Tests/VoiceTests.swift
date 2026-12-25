import AVFoundation
import XCTest
@testable import EveVoice

final class VoiceTests: XCTestCase {
    private func waiting() -> VoiceState {
        var state = VoiceState()
        state.prepare()
        state.listen()
        return state
    }

    func testSpokenVariants() {
        for phrase in ["イブ、メモ開始", "イヴ メモ 開始", "Eve、録音開始", "いぶ めも かいし", "イーブメモ開始"] {
            XCTAssertEqual(VoiceCue.latest(in: phrase)?.cue, .start, phrase)
        }
        for phrase in ["イブ、メモ終了", "イヴ、録音終了。", "ＥＶＥ メモ 終了", "いぶめもしゅうりょう"] {
            XCTAssertEqual(VoiceCue.latest(in: phrase)?.cue, .finish, phrase)
        }
        XCTAssertEqual(VoiceCue.latest(in: "イブ、メモ開始。明日の分、イブ、メモ終了")?.cue, .finish)
    }

    func testOrdinarySpeechCannotTrigger() {
        for text in ["ライブメモ開始", "ドライブ録音終了", "believeメモ開始", "メモ開始",
                     "イブの予定", "明日は録音終了", "イブ メモ", "イブ、別のメモ開始"] {
            XCTAssertNil(VoiceCue.latest(in: text), text)
        }
    }

    func testTransitionsAndStaleRecognition() {
        var state = waiting()
        let old = state.generation
        XCTAssertNil(state.handle("イブ、メモ終了", generation: old))
        XCTAssertEqual(state.handle("イブ、メモ開始", generation: old), .begin)
        XCTAssertEqual(state.transcript, "")
        state.started()
        XCTAssertNil(state.handle("イブ、メモ終了", generation: old))
        XCTAssertNil(state.handle("イブ、メモ開始", generation: state.generation))
        XCTAssertNil(state.handle("明日", generation: state.generation))
        XCTAssertEqual(state.handle("明日の予定。イブ、メモ終了", generation: state.generation), .save)
        XCTAssertEqual(state.transcript, "明日の予定。")
        let memo = state.generation
        state.saved()
        XCTAssertEqual(state.phase, .listening)
        XCTAssertEqual(state.transcript, "")
        XCTAssertNil(state.handle("イブ、メモ開始", generation: memo))
        state.stop()
        XCTAssertNil(state.handle("イブ、メモ開始", generation: state.generation))
        XCTAssertEqual(state.phase, .idle)
    }

    func testRolloverKeepsOnlyRecentUnfinishedCue() {
        var state = waiting()
        XCTAssertNil(state.handle("関係のない会話。イブ", generation: state.generation, now: 1))
        state.rotate()
        XCTAssertEqual(state.handle("メモ開始", generation: state.generation, now: 2), .begin)
        state.started()
        _ = state.handle("一本目", generation: state.generation, now: 5)
        state.rotate()
        _ = state.handle("二本目。イブ、メモ", generation: state.generation, now: 6)
        state.rotate()
        XCTAssertEqual(state.handle("終了", generation: state.generation, now: 7), .save)
        XCTAssertEqual(state.transcript, "一本目\n二本目。")
        state.saved()
        _ = state.handle("イブ、メモ", generation: state.generation, now: 8)
        state.rotate()
        XCTAssertNil(state.handle("開始", generation: state.generation, now: 30))
    }

    func testCancelBeforePermissionReturns() {
        var state = VoiceState()
        state.prepare()
        state.stop()
        state.listen()
        state.started()
        XCTAssertEqual(state.phase, .idle)
    }

    // Synthetic PCM, not an assertion that a specific physical receiver works.
    func testM4ARoundTripAndDisconnectedRoute() throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let format = try XCTUnwrap(AVAudioFormat(standardFormatWithSampleRate: 48000, channels: 2))
        let pcm = try XCTUnwrap(AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 1024))
        pcm.frameLength = 1024
        let data = try XCTUnwrap(pcm.floatChannelData)
        for i in 0..<1024 {
            data[0][i] = 0
            data[1][i] = 0.5 * sin(Float(i) * .pi / 32)
        }
        var connected = true
        var failed = false
        let capture = try Capture(format: format, directory: directory, routeOK: { connected },
                                  onLevel: { _ in }, onFailure: { _ in failed = true })
        for _ in 0..<10 { capture.take(pcm) }
        XCTAssertNil(try capture.finish())
        XCTAssertTrue(try FileManager.default.contentsOfDirectory(atPath: directory.path).isEmpty)
        try capture.begin()
        XCTAssertThrowsError(try capture.finish())
        try capture.begin()
        for _ in 0..<48 { capture.take(pcm) }
        capture.recognize(with: nil) // barrier, as during recognition rollover
        connected = false
        for _ in 0..<32 { capture.take(pcm) }
        capture.stop()
        let file = try XCTUnwrap(try capture.finish())
        XCTAssertTrue(failed)
        XCTAssertThrowsError(try capture.begin())
        let reader = try AVAudioFile(forReading: file)
        XCTAssertGreaterThan(reader.length, 46000)
        XCTAssertLessThan(reader.length, 55000)
        let out = try XCTUnwrap(AVAudioPCMBuffer(pcmFormat: reader.processingFormat, frameCapacity: 8192))
        try reader.read(into: out)
        let samples = try XCTUnwrap(out.floatChannelData)
        XCTAssertTrue((0..<Int(out.frameLength)).contains { abs(samples[0][$0]) > 0.1 })
        let note = VoiceNote(audio: file, date: Date())
        try "テスト".write(to: note.text, atomically: true, encoding: .utf8)
        XCTAssertEqual(note.words, "テスト")
        try note.remove()
        XCTAssertTrue(try FileManager.default.contentsOfDirectory(atPath: directory.path).isEmpty)
    }
}
