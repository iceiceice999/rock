import Foundation
import AppKit

// Reuse the product team's published artwork; never send it to a third party.
let fm = FileManager.default
let root = URL(fileURLWithPath: fm.currentDirectoryPath)
let assets = root.appendingPathComponent("Noah/Media.xcassets", isDirectory: true)
func writeJSON(_ folder: URL, _ images: [[String:String]]? = nil) throws {
    try fm.createDirectory(at: folder, withIntermediateDirectories: true)
    var value: [String:Any] = ["info": ["author":"xcode","version":1] as [String:Any]]
    if let images { value["images"] = images }
    try JSONSerialization.data(withJSONObject: value, options: [.prettyPrinted,.sortedKeys])
        .write(to: folder.appendingPathComponent("Contents.json"), options: .atomic)
}
func copyAsset(_ name: String, from path: String, type: String) throws {
    let folder = assets.appendingPathComponent(name + ".imageset")
    let file = name + "." + type
    try writeJSON(folder, [["idiom":"universal","scale":"1x","filename":file]])
    try Data(contentsOf: root.appendingPathComponent("../../public/" + path))
        .write(to: folder.appendingPathComponent(file), options: .atomic)
}
// Match NoahEveFigure: first idle frame in row two, no interpolation.
let sheet = NSBitmapImageRep(data: try Data(contentsOf: root.appendingPathComponent("../../public/noah/mascots/eve-walk.png")))!.cgImage!
precondition(sheet.width == 152 * 16 && sheet.height == 184 * 2)
let standing = sheet.cropping(to: CGRect(x: 0, y: 184, width: 152, height: 184))!
try NSBitmapImageRep(cgImage: standing).representation(using: .png, properties: [:])!
    .write(to: root.appendingPathComponent("Control/EveMark.png"), options: .atomic)
try writeJSON(assets)
try copyAsset("NoahMark", from: "brand/noah-icon-v2.png", type: "png")
let dest = assets.appendingPathComponent("AppIcon.appiconset")
try writeJSON(dest, [["idiom":"universal","platform":"ios","size":"1024x1024","filename":"Noah.png"]])
let mark = NSImage(contentsOfFile: "../../public/brand/noah-icon-v2.png")!
let context = CGContext(data: nil, width: 1024, height: 1024, bitsPerComponent: 8, bytesPerRow: 0,
                        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
let rect = CGRect(x: 0, y: 0, width: 1024, height: 1024)
context.setFillColor(red: 0.032, green: 0.032, blue: 0.034, alpha: 1)
context.fill(rect)
context.interpolationQuality = .high
context.draw(mark.cgImage(forProposedRect: nil, context: nil, hints: nil)!, in: rect)
let icon = NSBitmapImageRep(cgImage: context.makeImage()!)
try icon.representation(using: .png, properties: [:])!.write(to: dest.appendingPathComponent("Noah.png"), options: .atomic)
let covers = [
    "OpenStays": "4f396d2520d6b044c69d9a8f06802642",
    "Memegician": "f20c6c1471289c614a813379b5d70914",
    "MakeViral": "b300d0dbd593aa7143bf7944371eaec5",
    "Loafy": "0c9eaa82059ef5a7f6ed852ef5265509",
    "Kavel": "6ef75db74ec96a7716f6755f84de9abf",
    "Fluxink": "708a0fc366f47db42ca6c41e51f884bf",
    "Dream": "65bc2c007020f6ecd4d098e52197e896",
    "Amigurumi": "f55bb35ed7e5653533d7e72d15696aac",
    "Atsurae": "526c4a3b2088d49696381945e4a0775c",
]
for (name, hash) in covers {
    try copyAsset(name, from: "noah/assigned-clips/" + hash + ".jpg", type: "jpg")
}
