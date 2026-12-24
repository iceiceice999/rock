import XCTest
import CoreImage
import ImageIO
@testable import Noah

final class WorkshopTests: XCTestCase {
    func testCleaningJapaneseTextAndMixedNewlines() {
        let input = "　朝　　ごはん　\r\n   \r🍙\tと  お茶  "
        XCTAssertEqual(WorkshopText.clean(input, collapseSpaces: true, removeEmpty: false), "朝 ごはん\n\n🍙 と お茶")
        XCTAssertEqual(WorkshopText.clean(input, collapseSpaces: false, removeEmpty: true), "朝　　ごはん\n🍙\tと  お茶")
        XCTAssertEqual(WorkshopText.lineCount(input), 3)
        XCTAssertEqual(WorkshopText.lineCount(""), 0)
        XCTAssertEqual(WorkshopText.lineCount("a\n"), 2)
    }

    func testPNGQRCodeCanBeReadAndConvertedToJPEG() async throws {
        let engine = WorkshopProcessor()
        let payload = "https://example.com/noah?test=123"
        let png = try await engine.qrCode(payload)
        let image = try XCTUnwrap(CIImage(data: png))
        let detector = try XCTUnwrap(CIDetector(ofType: CIDetectorTypeQRCode, context: nil,
                                                  options: [CIDetectorAccuracy: CIDetectorAccuracyHigh]))
        let feature = try XCTUnwrap(detector.features(in: image).first as? CIQRCodeFeature)
        XCTAssertEqual(feature.messageString, payload)
        let photo = try await engine.preparePhoto(png)
        XCTAssertEqual(photo.originalBytes, png.count)
        let jpeg = try await engine.jpeg(photo, quality: 70)
        let decoded = try XCTUnwrap(CGImageSourceCreateWithData(jpeg as CFData, nil))
        XCTAssertEqual(CGImageSourceGetType(decoded) as String?, "public.jpeg")
    }

    func testRejectsInvalidPhotoAndExcessiveQRInput() async {
        let engine = WorkshopProcessor()
        do {
            _ = try await engine.preparePhoto(Data("text".utf8))
            XCTFail("Malformed image should fail")
        } catch WorkshopFailure.unreadablePhoto {
        } catch { XCTFail(error.localizedDescription) }
        do {
            _ = try await engine.qrCode(String(repeating: "あ", count: WorkshopText.qrLimit / 3 + 1))
            XCTFail("QR limit should count UTF-8 bytes")
        } catch WorkshopFailure.oversizedQR {
        } catch { XCTFail(error.localizedDescription) }
    }
}
