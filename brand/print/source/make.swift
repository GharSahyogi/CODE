// Draws every print file. Usage: swift make.swift <folder with shapes.json> <output folder>
// Colours are ink values (CMYK) in the PDFs and screen values (RGB) in the PNG and SVG files. Letters are drawn as shapes.
import Foundation
import CoreGraphics
import CoreText
import ImageIO

let work = CommandLine.arguments[1], out = CommandLine.arguments[2]
let here = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
let mm: CGFloat = 72 / 25.4

// ---------- Colour ----------
// Screen colour: ink values for cyan, magenta, yellow, black. Paper is left bare for off-white.
let inks: [String: [CGFloat]] = [
  "#FBFBF8": [0,0,0,0], "#FDFDFB": [0,0,0,0], "#FCFBF7": [0,0,0,0],
  "#FFF5DC": [0,3,15,0], "#EAF4EE": [9,0,8,0], "#FCEEE8": [0,8,7,0], "#F4F3EE": [4,3,6,0],
  "#1A2421": [0,0,0,100], "#16211E": [0,0,0,100], "#000000": [0,0,0,100], "#525E5A": [0,0,0,75], "#D5E4DE": [14,0,10,0],
  "#0E4D45": [90,40,65,45], "#064B32": [92,40,85,45], "#F26B2B": [0,70,90,0], "#E9611B": [2,75,100,0],
  "#D99A2B": [12,42,95,2], "#F6C65B": [2,22,74,0], "#E0A868": [10,36,66,0], "#C98A4B": [18,48,80,4],
  "#E9A48A": [5,42,42,0], "#FFF3D1": [0,3,20,0], "#FFCB52": [0,20,78,0], "#A32A20": [22,95,100,14]
]
var print4 = true
let cmyk = CGColorSpaceCreateDeviceCMYK(), srgb = CGColorSpace(name: CGColorSpace.sRGB)!
func ink(_ hex: String) -> CGColor {
  if print4 {
    guard let v = inks[hex.uppercased()] else { fatalError("no ink for \(hex)") }
    return CGColor(colorSpace: cmyk, components: v.map { $0 / 100 } + [1])!
  }
  let n = Int(hex.dropFirst(), radix: 16)!
  return CGColor(colorSpace: srgb, components: [CGFloat(n >> 16) / 255, CGFloat(n >> 8 & 255) / 255, CGFloat(n & 255) / 255, 1])!
}
let page = "#FBFBF8", inkDark = "#1A2421", muted = "#525E5A", teal = "#0E4D45", white = "#FDFDFB", cream = "#FFF5DC", mint = "#EAF4EE"

// ---------- Type ----------
func load(_ name: String) -> CTFontDescriptor {
  CTFontManagerCreateFontDescriptorFromData(try! Data(contentsOf: here.appendingPathComponent("../../fonts/\(name).woff2")) as CFData)!
}
let files = ["serif": load("fraunces"), "sans": load("jakarta"), "hindi": load("devanagari")]
func font(_ face: String, _ size: CGFloat, _ weight: CGFloat) -> CTFont {
  var axes: [Int: CGFloat] = [0x77676874: weight]
  if face == "serif" { axes[0x6F70737A] = min(144, max(9, size * mm * 4 / 3)) }   // sizes are in mm: large words get finer letters
  return CTFontCreateWithFontDescriptor(CTFontDescriptorCreateCopyWithAttributes(files[face]!, [kCTFontVariationAttribute: axes] as CFDictionary), size, nil)
}
struct Line { let path: CGPath; let width: CGFloat }
/// One line of words as a shape: baseline at 0, y going down. Sizes are in the units of the drawing.
func line(_ text: String, _ face: String, _ size: CGFloat, _ weight: CGFloat, tracking: CGFloat = 0) -> Line {
  // Fonts are made 100 times larger and scaled back, so that rounding can't move letters.
  let k: CGFloat = 100, string = NSMutableAttributedString(string: text)
  for (at, scalar) in zip(text.utf16.indices, text.utf16) {
    let hindi = (0x900...0x97F).contains(scalar) || scalar == 0x200D || scalar == 0x200C
    let base = font(hindi ? "hindi" : face, size, weight)
    let large = CTFontCreateCopyWithAttributes(base, size * k, nil, nil)
    let range = NSRange(location: text.utf16.distance(from: text.utf16.startIndex, to: at), length: 1)
    string.addAttribute(NSAttributedString.Key(kCTFontAttributeName as String), value: large, range: range)
    if !hindi { string.addAttribute(NSAttributedString.Key(kCTKernAttributeName as String), value: tracking * size * k, range: range) }
  }
  let ct = CTLineCreateWithAttributedString(string), path = CGMutablePath()
  for run in CTLineGetGlyphRuns(ct) as! [CTRun] {
    let count = CTRunGetGlyphCount(run)
    let f = (CTRunGetAttributes(run) as NSDictionary)[kCTFontAttributeName as String] as! CTFont
    var glyphs = [CGGlyph](repeating: 0, count: count), places = [CGPoint](repeating: .zero, count: count)
    CTRunGetGlyphs(run, CFRange(), &glyphs); CTRunGetPositions(run, CFRange(), &places)
    for i in 0..<count {
      if glyphs[i] == 0 { fatalError("missing letter in \(text)") }
      if let g = CTFontCreatePathForGlyph(f, glyphs[i], nil) { path.addPath(g, transform: CGAffineTransform(a: 1 / k, b: 0, c: 0, d: -1 / k, tx: places[i].x / k, ty: -places[i].y / k)) }
    }
  }
  return Line(path: path, width: CGFloat(CTLineGetTypographicBounds(ct, nil, nil, nil)) / k - tracking * size)
}
enum Side { case left, centre, right }
@discardableResult
func words(_ c: CGContext, _ text: String, _ face: String, _ size: CGFloat, _ weight: CGFloat, x: CGFloat, y: CGFloat, _ colour: String, _ side: Side = .left, tracking: CGFloat = 0, fit: CGFloat? = nil) -> CGFloat {
  var size = size, l = line(text, face, size, weight, tracking: tracking)
  if let fit, l.width > fit { size *= fit / l.width; l = line(text, face, size, weight, tracking: tracking) }
  c.saveGState()
  c.translateBy(x: side == .left ? x : side == .centre ? x - l.width / 2 : x - l.width, y: y)
  c.addPath(l.path); c.setFillColor(ink(colour)); c.fillPath(); c.restoreGState()
  return l.width
}

// ---------- Logo ----------
func svgPath(_ d: String) -> CGPath {
  let p = CGMutablePath(), t = d.split(whereSeparator: { $0 == " " }); var i = 0
  func n() -> CGFloat { defer { i += 1 }; return CGFloat(Double(t[i])!) }
  func pt() -> CGPoint { let x = n(); return CGPoint(x: x, y: n()) }
  while i < t.count {
    let c = t[i]; i += 1
    switch c { case "M": p.move(to: pt()); case "C": let a = pt(), b = pt(); p.addCurve(to: pt(), control1: a, control2: b); case "Z": p.closeSubpath(); default: fatalError(String(c)) }
  }
  return p
}
let shapes = try! JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: work + "/shapes.json"))) as! [String: Any]
let markParts = shapes["mark"] as! [String: String]
let roof = svgPath(markParts["roof"]!), family = svgPath(markParts["family"]!)
let looks: [String: (String, String, String)] = ["colour": ("#064B32", "#E9611B", teal), "on-teal": (white, "#F26B2B", white), "teal": (teal, teal, teal), "black": ("#000000", "#000000", "#000000"), "white": (white, white, white)]
/// The mark is 344 by 314. Beside the name it is 1.5 letters wide with a gap of 0.35, as on the website.
func mark(_ c: CGContext, x: CGFloat, y: CGFloat, width: CGFloat, _ look: String) {
  c.saveGState(); c.translateBy(x: x, y: y); c.scaleBy(x: width / 344, y: width / 344)
  c.addPath(roof); c.setFillColor(ink(looks[look]!.0)); c.fillPath()
  c.addPath(family); c.setFillColor(ink(looks[look]!.1)); c.fillPath(); c.restoreGState()
}
let nameLine = line("GharSahyogi", "sans", 1, 750, tracking: -0.01)
let nameBox = nameLine.path.boundingBoxOfPath
let logoWidth = 1.85 + nameBox.maxX                       // for a letter size of 1
let markHeight: CGFloat = 1.5 * 314 / 344
func logo(_ c: CGContext, x: CGFloat, y: CGFloat, width: CGFloat, _ look: String) {   // x, y: top left of the mark
  let em = width / logoWidth
  mark(c, x: x, y: y, width: 1.5 * em, look)
  c.saveGState(); c.translateBy(x: x + 1.85 * em, y: y + (markHeight / 2 + 0.355) * em); c.scaleBy(x: em, y: em)
  c.addPath(nameLine.path); c.setFillColor(ink(looks[look]!.2)); c.fillPath(); c.restoreGState()
}

// ---------- Drawings, stamp and QR ----------
func art(_ c: CGContext, _ name: String, x: CGFloat, y: CGFloat, width: CGFloat) {
  let d = (shapes["drawings"] as! [String: Any])[name] as! [String: Any], box = (d["box"] as! [NSNumber]).map { CGFloat(truncating: $0) }
  c.saveGState(); c.translateBy(x: x, y: y); c.scaleBy(x: width / box[2], y: width / box[2]); c.translateBy(x: -box[0], y: -box[1])
  for op in d["ops"] as! [[String: Any]] {
    c.saveGState()
    for clip in op["clip"] as! [String] { c.addPath(svgPath(clip)); c.clip() }
    let p = svgPath(op["d"] as! String), fill = op["fill"] as! String, stroke = op["stroke"] as! String
    if !fill.isEmpty { c.addPath(p); c.setFillColor(ink(fill)); c.fillPath(using: op["rule"] as! Bool ? .evenOdd : .winding) }
    if !stroke.isEmpty {
      let round = op["round"] as! Bool, dash = (op["dash"] as! [NSNumber]).map { CGFloat(truncating: $0) }
      c.addPath(p); c.setStrokeColor(ink(stroke)); c.setLineWidth(CGFloat(truncating: op["width"] as! NSNumber)); c.setLineCap(round ? .round : .butt); c.setLineJoin(round ? .round : .miter)
      c.setLineDash(phase: 0, lengths: dash); c.strokePath()
    }
    c.restoreGState()
  }
  c.restoreGState()
}
func image(_ path: String) -> CGImage { CGImageSourceCreateImageAtIndex(CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil)!, 0, nil)! }
/// The stamp's grain is kept as a one-colour picture at 1,600 dots across, printed in a single ink mix.
func seal(_ c: CGContext, x: CGFloat, y: CGFloat, width: CGFloat) {
  let source = image(here.appendingPathComponent("seal.png").path), w = source.width, h = source.height
  var rgba = [UInt8](repeating: 0, count: w * h * 4)
  let g = CGContext(data: &rgba, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: srgb, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  g.draw(source, in: CGRect(x: 0, y: 0, width: w, height: h))
  let row = (w + 7) / 8; var bits = [UInt8](repeating: 0xFF, count: row * h)
  for j in 0..<h { for i in 0..<w where rgba[(j * w + i) * 4 + 3] > 110 { bits[j * row + i / 8] &= ~(0x80 >> UInt8(i % 8)) } }
  let m = CGImage(maskWidth: w, height: h, bitsPerComponent: 1, bitsPerPixel: 1, bytesPerRow: row, provider: CGDataProvider(data: Data(bits) as CFData)!, decode: nil, shouldInterpolate: false)!
  c.saveGState(); c.translateBy(x: x, y: y + width); c.scaleBy(x: 1, y: -1); c.setFillColor(ink("#FFCB52")); c.draw(m, in: CGRect(x: 0, y: 0, width: width, height: width)); c.restoreGState()
}
func qr(_ c: CGContext, _ name: String, x: CGFloat, y: CGFloat, width: CGFloat) {
  let q = (shapes["qr"] as! [String: Any])[name] as! [String: Any], n = q["size"] as! Int, bits = Array((q["data"] as! String).utf8), s = width / CGFloat(n), p = CGMutablePath()
  for j in 0..<n { var i = 0; while i < n { if bits[j * n + i] == 49 { var e = i; while e < n, bits[j * n + e] == 49 { e += 1 }; p.addRect(CGRect(x: x + CGFloat(i) * s, y: y + CGFloat(j) * s, width: CGFloat(e - i) * s, height: s * 1.002)); i = e } else { i += 1 } } }
  c.addPath(p); c.setFillColor(ink(inkDark)); c.fillPath()
}
func band(_ c: CGContext, _ colour: String, _ r: CGRect) { c.setFillColor(ink(colour)); c.fill(r) }

// ---------- Pages ----------
typealias Draw = (CGContext) -> Void
let bleed: CGFloat = 3, slug: CGFloat = 8
/// A PDF with one page for each side: 3 mm of bleed, corner marks, and the finished size written into the file.
func pdf(_ file: String, _ w: CGFloat, _ h: CGFloat, note: String, _ sides: [Draw]) {
  print4 = true
  let edge = bleed + slug
  var media = CGRect(x: 0, y: 0, width: (w + 2 * edge) * mm, height: (h + 2 * edge) * mm)
  func box(_ inset: CGFloat) -> CFData { var r = media.insetBy(dx: inset * mm, dy: inset * mm); return Data(bytes: &r, count: MemoryLayout<CGRect>.size) as CFData }
  let c = CGContext(URL(fileURLWithPath: file) as CFURL, mediaBox: &media, [kCGPDFContextTitle: (file as NSString).lastPathComponent, kCGPDFContextAuthor: "GharSahyogi"] as CFDictionary)!
  for draw in sides {
    c.beginPDFPage([kCGPDFContextMediaBox: box(0), kCGPDFContextBleedBox: box(slug), kCGPDFContextTrimBox: box(edge)] as CFDictionary)
    c.translateBy(x: 0, y: media.height); c.scaleBy(x: mm, y: -mm); c.translateBy(x: edge, y: edge)
    c.saveGState(); c.clip(to: CGRect(x: -bleed, y: -bleed, width: w + 2 * bleed, height: h + 2 * bleed)); draw(c); c.restoreGState()
    c.setStrokeColor(CGColor(colorSpace: cmyk, components: [1, 1, 1, 1, 1])!); c.setLineWidth(0.25 / mm)
    for x in [0, w] { for (a, b) in [(-bleed - 1.5, -edge + 1), (h + bleed + 1.5, h + edge - 1)] { c.move(to: CGPoint(x: x, y: a)); c.addLine(to: CGPoint(x: x, y: b)) } }
    for y in [0, h] { for (a, b) in [(-bleed - 1.5, -edge + 1), (w + bleed + 1.5, w + edge - 1)] { c.move(to: CGPoint(x: a, y: y)); c.addLine(to: CGPoint(x: b, y: y)) } }
    c.strokePath()
    words(c, note, "sans", 1.75, 500, x: w / 2, y: h + bleed + 5, "#000000", .centre, fit: w - 4)
    c.endPDFPage()
  }
  c.closePDF()
}
func png(_ file: String, _ w: CGFloat, _ h: CGFloat, pixels: Int, _ draw: Draw) {
  print4 = false
  let s = CGFloat(pixels) / w, c = CGContext(data: nil, width: pixels, height: Int((h * s).rounded()), bitsPerComponent: 8, bytesPerRow: 0, space: srgb, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  c.translateBy(x: 0, y: CGFloat(c.height)); c.scaleBy(x: s, y: -s); c.interpolationQuality = .high; draw(c)
  let d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: file) as CFURL, "public.png" as CFString, 1, nil)!
  CGImageDestinationAddImage(d, c.makeImage()!, nil); CGImageDestinationFinalize(d)
}
func folder(_ name: String) -> String { let p = out + "/" + name; try! FileManager.default.createDirectory(atPath: p, withIntermediateDirectories: true); return p + "/" }

// ---------- Visiting card, 89 x 51 mm ----------
let cardFront: Draw = { c in
  band(c, page, CGRect(x: -5, y: -5, width: 99, height: 61))
  logo(c, x: (89 - 54) / 2, y: 15.2, width: 54, "colour")
  words(c, "Help at home, on the days you need it.", "sans", 2.95, 500, x: 44.5, y: 34.6, muted, .centre)
}
let cardBack: Draw = { c in
  band(c, cream, CGRect(x: -5, y: -5, width: 99, height: 61))
  words(c, "Regular help at home,", "serif", 5.9, 420, x: 7, y: 12, inkDark, tracking: -0.018)
  words(c, "one monthly price.", "serif", 5.9, 420, x: 7, y: 18.6, inkDark, tracking: -0.018)
  words(c, "gharsahyogi.in", "sans", 2.95, 700, x: 7, y: 39.8, inkDark)
  words(c, "Gurugram", "sans", 2.95, 500, x: 7, y: 44, inkDark)
  art(c, "key", x: 49.5, y: 22.2, width: 33)
}
func cardNamed(_ p: [String: Any]) -> Draw { { c in
  band(c, cream, CGRect(x: -5, y: -5, width: 99, height: 61))
  words(c, p["name"] as! String, "serif", 7.6, 420, x: 7, y: 14, inkDark, tracking: -0.018, fit: 75)
  words(c, p["role"] as! String, "sans", 3.3, 500, x: 7, y: 19.6, inkDark, fit: 75)
  let rows = p["lines"] as! [String]
  for (i, t) in rows.enumerated() { words(c, t, "sans", 2.8, 500, x: 7, y: 44 - CGFloat(rows.count - 1 - i) * 4.2, inkDark, fit: 38) }
  art(c, "key", x: 47.5, y: 20.8, width: 35)
} }

// ---------- Poster, drawn at 210 x 297 mm ----------
func poster(_ hindi: Bool) -> Draw { { c in
  band(c, page, CGRect(x: -10, y: -10, width: 230, height: 317))
  logo(c, x: (210 - 84) / 2, y: 17, width: 84, "colour")
  if hindi {
    words(c, "घर पर नियमित मदद,", "hindi", 19.6, 500, x: 105, y: 68, inkDark, .centre)
    words(c, "एक मासिक कीमत पर।", "hindi", 19.6, 500, x: 105, y: 95.5, inkDark, .centre)
  } else {
    words(c, "Regular help at home,", "serif", 21, 420, x: 105, y: 66, inkDark, .centre, tracking: -0.028)
    words(c, "one monthly price.", "serif", 21, 420, x: 105, y: 88.5, inkDark, .centre, tracking: -0.028)
  }
  art(c, "elderly-care", x: 30, y: 93, width: 150)
  band(c, mint, CGRect(x: -10, y: 243, width: 230, height: 64))
  let face = hindi ? "hindi" : "sans"
  words(c, hindi ? "बेबीसिटर, जापा मेड," : "Babysitter, japa maid,", face, 7.4, 600, x: 16, y: 258.5, inkDark)
  words(c, hindi ? "खाना बनाना, बुज़ुर्गों की देखभाल" : "cooking, elderly care", face, 7.4, 600, x: 16, y: hindi ? 269.3 : 268.3, inkDark, fit: 128)
  words(c, "gharsahyogi.in", "sans", 7.4, 750, x: 16, y: 283, teal)
  qr(c, hindi ? "hi" : "en", x: 164, y: 250, width: 30)
  words(c, hindi ? "कीमतें देखने के लिए स्कैन करें" : "Scan to see prices", face, 3.6, 600, x: 179, y: 286, inkDark, .centre, fit: 44)
} }

// ---------- ID card, 54 x 85.6 mm, upright ----------
func idFront(_ p: [String: Any]?) -> Draw { { c in
  band(c, page, CGRect(x: -5, y: -5, width: 64, height: 96))
  band(c, teal, CGRect(x: -5, y: -5, width: 64, height: 36))
  logo(c, x: (54 - 33) / 2, y: 9.2, width: 33, "on-teal")
  let photo = CGRect(x: 15.5, y: 19.5, width: 23, height: 23)
  c.setFillColor(ink(cream)); c.fillEllipse(in: photo)
  guard let p else { return }
  if let file = p["photo"] as? String, !file.isEmpty {
    let i = image(here.appendingPathComponent(file).path), side = min(i.width, i.height)
    let square = i.cropping(to: CGRect(x: (i.width - side) / 2, y: (i.height - side) / 2, width: side, height: side))!
    c.saveGState(); c.addEllipse(in: photo); c.clip(); c.translateBy(x: 0, y: photo.midY * 2); c.scaleBy(x: 1, y: -1); c.draw(square, in: photo); c.restoreGState()
  } else { words(c, p["initials"] as! String, "serif", 8.4, 440, x: 27, y: 33.9, teal, .centre) }
  words(c, p["name"] as! String, "serif", 6.8, 420, x: 27, y: 53, inkDark, .centre, tracking: -0.02, fit: 45)
  words(c, p["role"] as! String, "sans", 2.8, 500, x: 27, y: 58.6, inkDark, .centre, fit: 45)
  words(c, "Checks are listed on the back.", "sans", 2.3, 500, x: 27, y: 79, muted, .centre)
} }
let idBack: Draw = { c in
  band(c, teal, CGRect(x: -5, y: -5, width: 64, height: 96))
  seal(c, x: 17, y: 9.5, width: 20)
  words(c, "Four checks", "serif", 5.9, 420, x: 27, y: 38.2, white, .centre, tracking: -0.018)
  words(c, "before you meet", "serif", 5.9, 420, x: 27, y: 44.8, white, .centre, tracking: -0.018)
  for (i, t) in ["Photo ID", "Home address", "Two references", "Police verification"].enumerated() { words(c, t, "sans", 2.75, 600, x: 27, y: 51.6 + CGFloat(i) * 4.1, white, .centre) }
  words(c, "What they can’t tell you:", "sans", 2.3, 600, x: 27, y: 69.6, white, .centre)
  words(c, "gharsahyogi.in/how-it-works", "sans", 2.3, 750, x: 27, y: 72.9, white, .centre)
  words(c, "Found this card? Tell us at", "sans", 2.3, 600, x: 27, y: 77.7, white, .centre)
  words(c, "gharsahyogi.in/help", "sans", 2.3, 750, x: 27, y: 81, white, .centre)
}

// ---------- Logo files ----------
func svg(_ p: CGPath, _ t: CGAffineTransform) -> String {
  var s = ""; func f(_ q: CGPoint) -> String { let r = q.applying(t); return String(format: "%.2f %.2f", r.x, r.y) }
  p.applyWithBlock { e in let q = e.pointee.points
    switch e.pointee.type { case .moveToPoint: s += "M" + f(q[0]); case .addLineToPoint: s += "L" + f(q[0]); case .addQuadCurveToPoint: s += "Q" + f(q[0]) + " " + f(q[1]); case .addCurveToPoint: s += "C" + f(q[0]) + " " + f(q[1]) + " " + f(q[2]); case .closeSubpath: s += "Z"; @unknown default: break } }
  return s
}
let logos = ["logo": (logoWidth * 100, markHeight * 100), "mark": (344 as CGFloat, 314 as CGFloat)]
for (kind, (w, h)) in logos { for (look, colours) in looks {
  let name = "gharsahyogi-\(kind)-\(look)"
  let draw: Draw = { c in if kind == "logo" { logo(c, x: 0, y: 0, width: w, look) } else { mark(c, x: 0, y: 0, width: w, look) } }
  let m = CGAffineTransform(scaleX: kind == "logo" ? 150 / 344 : 1, y: kind == "logo" ? 150 / 344 : 1)
  var text = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 \(String(format: "%.2f %.2f", w, h))\" role=\"img\" aria-label=\"GharSahyogi\"><path fill=\"\(colours.0)\" d=\"\(svg(roof, m))\"/><path fill=\"\(colours.1)\" d=\"\(svg(family, m))\"/>"
  if kind == "logo" { text += "<path fill=\"\(colours.2)\" d=\"\(svg(nameLine.path, CGAffineTransform(a: 100, b: 0, c: 0, d: 100, tx: 185, ty: (markHeight / 2 + 0.355) * 100)))\"/>" }
  try! (text + "</svg>\n").write(toFile: folder("logo/svg") + name + ".svg", atomically: true, encoding: .utf8)
  png(folder("logo/png") + name + ".png", w, h, pixels: kind == "logo" ? 3000 : 2000, draw)
  print4 = true
  let k = 283.46 / w; var box = CGRect(x: 0, y: 0, width: w * k, height: h * k)      // 100 mm wide
  let c = CGContext(URL(fileURLWithPath: folder("logo/pdf-for-print") + name + ".pdf") as CFURL, mediaBox: &box, nil)!
  c.beginPDFPage(nil); c.translateBy(x: 0, y: box.height); c.scaleBy(x: k, y: -k); draw(c); c.endPDFPage(); c.closePDF()
} }
png(folder("logo/png") + "gharsahyogi-profile-picture.png", 100, 100, pixels: 1080) { c in band(c, page, CGRect(x: 0, y: 0, width: 100, height: 100)); mark(c, x: 23, y: 23.5, width: 54, "colour") }

// ---------- Everything else ----------
let details = try! JSONSerialization.jsonObject(with: Data(contentsOf: here.appendingPathComponent("details.json"))) as! [String: [[String: Any]]]
func label(_ p: [String: Any], _ t: String) -> String { (p["example"] as? Bool == true ? "EXAMPLE, DO NOT PRINT. " : "") + t }
let seen = folder("previews")
pdf(folder("visiting-card") + "visiting-card.pdf", 89, 51, note: "GharSahyogi visiting card, 89 x 51 mm, two sides", [cardFront, cardBack])
png(seen + "visiting-card-front.png", 89, 51, pixels: 1600, cardFront); png(seen + "visiting-card-back.png", 89, 51, pixels: 1600, cardBack)
for p in details["cards"]! {
  let f = p["file"] as! String
  pdf(folder("visiting-card") + f + ".pdf", 89, 51, note: label(p, "GharSahyogi visiting card, 89 x 51 mm"), [cardFront, cardNamed(p)]); png(seen + f + ".png", 89, 51, pixels: 1600, cardNamed(p))
}
for hindi in [true, false] {
  let l = hindi ? "hindi" : "english"
  for (size, w, h) in [("A4", 210, 297), ("A3", 297, 420)] as [(String, CGFloat, CGFloat)] {
    pdf(folder("poster") + "poster-\(l)-\(size).pdf", w, h, note: "GharSahyogi poster, \(size), \(l)", [{ c in c.scaleBy(x: w / 210, y: w / 210); poster(hindi)(c) }])
  }
  png(seen + "poster-\(l).png", 210, 297, pixels: 1600, poster(hindi))
}
pdf(folder("id-card") + "id-card-back.pdf", 54, 85.6, note: "GharSahyogi ID card, back, 54 x 85.6 mm", [idBack]); png(seen + "id-card-back.png", 54, 85.6, pixels: 1000, idBack)
pdf(folder("id-card") + "id-card-front-blank.pdf", 54, 85.6, note: "GharSahyogi ID card, front without a name", [idFront(nil)])
for p in details["ids"]! {
  let f = p["file"] as! String
  pdf(folder("id-card") + f + ".pdf", 54, 85.6, note: label(p, "GharSahyogi ID card, 54 x 85.6 mm"), [idFront(p)]); png(seen + f + ".png", 54, 85.6, pixels: 1000, idFront(p))
}
