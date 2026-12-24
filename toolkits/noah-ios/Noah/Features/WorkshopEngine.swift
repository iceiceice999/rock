import Foundation
import CoreGraphics
import CoreImage
import ImageIO
import UniformTypeIdentifiers

enum WorkshopFailure: LocalizedError {
    case unreadablePhoto, exportFailed, invalidQR, oversizedQR

    var errorDescription: String? {
        switch self {
        case .unreadablePhoto: return "写真を読み込めませんでした。別の写真を選んでください。"
        case .exportFailed: return "画像を書き出せませんでした。もう一度お試しください。"
        case .invalidQR: return "QRコードを作成できませんでした。入力内容を確認してください。"
        case .oversizedQR: return "入力が長すぎます。UTF-8で\(WorkshopText.qrLimit)バイト以内にしてください。"
        }
    }
}

enum WorkshopText {
    static let qrLimit = 900

    static func normalized(_ text: String) -> String {
        text.replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
    }

    static func lineCount(_ text: String) -> Int {
        text.isEmpty ? 0 : normalized(text).split(separator: "\n", omittingEmptySubsequences: false).count
    }

    static func clean(_ text: String, collapseSpaces: Bool, removeEmpty: Bool) -> String {
        let lines = normalized(text).split(separator: "\n", omittingEmptySubsequences: false)
        return lines.compactMap { line -> String? in
            let value = collapseSpaces
                ? line.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
                : line.trimmingCharacters(in: .whitespaces)
            return removeEmpty && value.isEmpty ? nil : value
        }.joined(separator: "\n")
    }
}

// Run image processing away from the main actor.
actor WorkshopProcessor {
    struct Source: Sendable {
        let id = UUID()
        let image: CGImage
        let originalBytes: Int
    }
    private lazy var ciContext = CIContext()

    func preparePhoto(_ data: Data) throws -> Source {
        try Task.checkCancellation()
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 2048,
            kCGImageSourceShouldCacheImmediately: true
        ]
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              let context = CGContext(data: nil, width: image.width, height: image.height,
                                      bitsPerComponent: 8, bytesPerRow: 0,
                                      space: CGColorSpaceCreateDeviceRGB(),
                                      bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
        else { throw WorkshopFailure.unreadablePhoto }
        // Flatten transparent pixels onto white and discard EXIF and location metadata.
        let rect = CGRect(x: 0, y: 0, width: image.width, height: image.height)
        context.setFillColor(gray: 1, alpha: 1)
        context.fill(rect)
        context.draw(image, in: rect)
        guard let rgb = context.makeImage() else { throw WorkshopFailure.unreadablePhoto }
        return Source(image: rgb, originalBytes: data.count)
    }

    func jpeg(_ source: Source, quality: Int) throws -> Data {
        try Task.checkCancellation()
        return try encode(source.image, type: .jpeg, options: [
            kCGImageDestinationLossyCompressionQuality: Double(max(1, min(100, quality))) / 100
        ])
    }

    func qrCode(_ text: String) throws -> Data {
        try Task.checkCancellation()
        let bytes = Data(text.utf8)
        guard !bytes.isEmpty else { throw WorkshopFailure.invalidQR }
        guard bytes.count <= WorkshopText.qrLimit else { throw WorkshopFailure.oversizedQR }
        guard let filter = CIFilter(name: "CIQRCodeGenerator", parameters: [
            "inputMessage": bytes, "inputCorrectionLevel": "M"
        ]), let output = filter.outputImage,
              let code = ciContext.createCGImage(output, from: output.extent)
        else { throw WorkshopFailure.invalidQR }

        // Keep integer module boundaries and a four-module white border for scanning.
        let scale = max(1, 1200 / (code.width + 8))
        let size = (code.width + 8) * scale
        guard let canvas = CGContext(data: nil, width: size, height: size,
                                     bitsPerComponent: 8, bytesPerRow: 0,
                                     space: CGColorSpaceCreateDeviceGray(),
                                     bitmapInfo: CGImageAlphaInfo.none.rawValue)
        else { throw WorkshopFailure.exportFailed }
        canvas.interpolationQuality = .none
        canvas.setShouldAntialias(false)
        canvas.setFillColor(gray: 1, alpha: 1)
        canvas.fill(CGRect(x: 0, y: 0, width: size, height: size))
        canvas.draw(code, in: CGRect(x: 4 * scale, y: 4 * scale,
                                     width: code.width * scale, height: code.height * scale))
        guard let image = canvas.makeImage() else { throw WorkshopFailure.exportFailed }
        return try encode(image, type: .png)
    }

    private func encode(_ image: CGImage, type: UTType, options: [CFString: Any] = [:]) throws -> Data {
        let data = NSMutableData()
        guard let writer = CGImageDestinationCreateWithData(data, type.identifier as CFString, 1, nil)
        else { throw WorkshopFailure.exportFailed }
        CGImageDestinationAddImage(writer, image, options as CFDictionary)
        guard CGImageDestinationFinalize(writer) else { throw WorkshopFailure.exportFailed }
        return data as Data
    }
}
