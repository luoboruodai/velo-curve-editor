import AppKit
import CoreGraphics
import Foundation

// MARK: - Palette
func rgb(_ hex: UInt32, _ alpha: CGFloat = 1.0) -> NSColor {
    let r = CGFloat((hex >> 16) & 0xFF) / 255.0
    let g = CGFloat((hex >> 8) & 0xFF) / 255.0
    let b = CGFloat(hex & 0xFF) / 255.0
    return NSColor(calibratedRed: r, green: g, blue: b, alpha: alpha)
}

let topBlue = rgb(0x1D6BFF)
let bottomBlue = rgb(0x0046D8)
let pureWhite = NSColor(calibratedRed: 1, green: 1, blue: 1, alpha: 1)

// MARK: - Superellipse (squircle) via Catmull-Rom -> cubic Bezier
// n = 4.5 gives a smooth continuous-curvature squircle (between circle and square).
struct CubicSeg {
    let p0: CGPoint
    let c1: CGPoint
    let c2: CGPoint
    let p1: CGPoint
}

func squircleSegments(rect: CGRect, exponent n: CGFloat = 4.5, samples: Int = 64) -> [CubicSeg] {
    let cx = rect.midX
    let cy = rect.midY
    let a = rect.width / 2.0
    let b = rect.height / 2.0
    let p = 2.0 / n

    var pts: [CGPoint] = []
    for i in 0..<samples {
        let theta = 2.0 * Double.pi * Double(i) / Double(samples)
        let ct = cos(theta)
        let st = sin(theta)
        let x = Double(a) * (ct >= 0 ? 1 : -1) * pow(abs(ct), p)
        let y = Double(b) * (st >= 0 ? 1 : -1) * pow(abs(st), p)
        pts.append(CGPoint(x: cx + CGFloat(x), y: cy + CGFloat(y)))
    }

    var segs: [CubicSeg] = []
    for i in 0..<samples {
        let pPrev = pts[(i - 1 + samples) % samples]
        let p0 = pts[i]
        let p1 = pts[(i + 1) % samples]
        let pNext = pts[(i + 2) % samples]
        let c1 = CGPoint(x: p0.x + (p1.x - pPrev.x) / 6.0,
                         y: p0.y + (p1.y - pPrev.y) / 6.0)
        let c2 = CGPoint(x: p1.x - (pNext.x - p0.x) / 6.0,
                         y: p1.y - (pNext.y - p0.y) / 6.0)
        segs.append(CubicSeg(p0: p0, c1: c1, c2: c2, p1: p1))
    }
    return segs
}

func squirclePath(rect: CGRect) -> NSBezierPath {
    let path = NSBezierPath()
    let segs = squircleSegments(rect: rect)
    path.move(to: segs[0].p0)
    for s in segs {
        path.curve(to: s.p1, controlPoint1: s.c1, controlPoint2: s.c2)
    }
    path.close()
    return path
}

// MARK: - Symbol geometry (in 1024 design space, y-up)
// Bold rising velocity curve + 2 square anchor nodes (180-deg point symmetric about center).
let curveStart = CGPoint(x: 292, y: 326)
let curveC1 = CGPoint(x: 446, y: 326)
let curveC2 = CGPoint(x: 578, y: 698)
let curveEnd = CGPoint(x: 732, y: 698)
let curveLineWidth: CGFloat = 88

let anchorSize: CGFloat = 72
let anchorRadius: CGFloat = 10
let anchorCenters = [
    CGPoint(x: 292, y: 490),
    CGPoint(x: 732, y: 534), // midpoint of the two anchors = (512, 512)
]

func drawSymbol() {
    let curve = NSBezierPath()
    curve.move(to: curveStart)
    curve.curve(to: curveEnd, controlPoint1: curveC1, controlPoint2: curveC2)
    curve.lineWidth = curveLineWidth
    curve.lineCapStyle = .square
    curve.lineJoinStyle = .round
    pureWhite.setStroke()
    curve.stroke()

    pureWhite.setFill()
    for c in anchorCenters {
        let r = NSRect(x: c.x - anchorSize / 2, y: c.y - anchorSize / 2,
                       width: anchorSize, height: anchorSize)
        let sq = NSBezierPath(roundedRect: r, xRadius: anchorRadius, yRadius: anchorRadius)
        sq.fill()
    }
}

// MARK: - Render
func renderPNG(pixelSize: Int, fullBleed: Bool) -> Data {
    let N = pixelSize
    guard let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: N,
        pixelsHigh: N,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    ) else { fatalError("Failed to create NSBitmapImageRep") }

    rep.size = NSSize(width: N, height: N)
    guard let ctx = NSGraphicsContext(bitmapImageRep: rep) else {
        fatalError("Failed to create NSGraphicsContext")
    }
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = ctx
    ctx.imageInterpolation = .high

    let fullRect = NSRect(x: 0, y: 0, width: N, height: N)
    NSColor.clear.setFill()
    fullRect.fill()

    // Squircle base occupies 824/1024 (margin 100) for standard icon; full canvas for UI tile.
    let sideRatio: CGFloat = fullBleed ? 1.0 : (824.0 / 1024.0)
    let side = CGFloat(N) * sideRatio
    let origin = (CGFloat(N) - side) / 2.0
    let sqRect = NSRect(x: origin, y: origin, width: side, height: side)
    let basePath = squirclePath(rect: sqRect)

    // Body vertical gradient: #1D6BFF top -> #0046D8 bottom
    if let cg = ctx.cgContext as CGContext? {
        let cs = CGColorSpaceCreateDeviceRGB()
        let colors = [topBlue.cgColor, bottomBlue.cgColor] as CFArray
        if let cgGrad = CGGradient(colorsSpace: cs, colors: colors, locations: [0.0, 1.0]) {
            cg.saveGState()
            basePath.addClip()
            cg.drawLinearGradient(
                cgGrad,
                start: CGPoint(x: sqRect.midX, y: sqRect.maxY),
                end: CGPoint(x: sqRect.midX, y: sqRect.minY),
                options: []
            )

            // Top 1.5px inner highlight (#FFFFFF alpha 0.22, fading quickly downward)
            let inset: CGFloat = max(0.75, side * (1.5 / 824.0) / 2.0)
            let innerRect = sqRect.insetBy(dx: inset, dy: inset)
            let innerPath = squirclePath(rect: innerRect)
            cg.addPath(innerPath.cgPath)
            cg.setLineWidth(max(1.0, side * (3.0 / 824.0)))
            cg.replacePathWithStrokedPath()
            cg.clip()

            if let hiGrad = CGGradient(
                colorsSpace: cs,
                colors: [
                    NSColor(calibratedWhite: 1, alpha: 0.22).cgColor,
                    NSColor(calibratedWhite: 1, alpha: 0.0).cgColor,
                ] as CFArray,
                locations: [0.0, 1.0]
            ) {
                cg.drawLinearGradient(
                    hiGrad,
                    start: CGPoint(x: sqRect.midX, y: sqRect.maxY),
                    end: CGPoint(x: sqRect.midX, y: sqRect.maxY - side * 0.06),
                    options: [.drawsBeforeStartLocation, .drawsAfterEndLocation]
                )
            }

            cg.restoreGState()

            // Bottom subtle dark inner edge (alpha 0.15)
            cg.saveGState()
            basePath.addClip()
            cg.addPath(innerPath.cgPath)
            cg.setLineWidth(max(1.0, side * (3.0 / 824.0)))
            cg.replacePathWithStrokedPath()
            cg.clip()

            if let loGrad = CGGradient(
                colorsSpace: cs,
                colors: [
                    NSColor(calibratedRed: 0, green: 0.10, blue: 0.32, alpha: 0.15).cgColor,
                    NSColor(calibratedRed: 0, green: 0.10, blue: 0.32, alpha: 0.0).cgColor,
                ] as CFArray,
                locations: [0.0, 1.0]
            ) {
                cg.drawLinearGradient(
                    loGrad,
                    start: CGPoint(x: sqRect.midX, y: sqRect.minY),
                    end: CGPoint(x: sqRect.midX, y: sqRect.minY + side * 0.06),
                    options: [.drawsBeforeStartLocation, .drawsAfterEndLocation]
                )
            }
            cg.restoreGState()
        }
    }

    // Symbol mapped from 1024 design coordinates onto squircle rect
    let scale = side / 824.0
    let transform = CGAffineTransform(translationX: sqRect.midX, y: sqRect.midY)
        .scaledBy(x: scale, y: scale)
        .translatedBy(x: -512, y: -512)

    NSGraphicsContext.saveGraphicsState()
    ctx.cgContext.saveGState()
    ctx.cgContext.concatenate(transform)
    drawSymbol()
    ctx.cgContext.restoreGState()
    NSGraphicsContext.restoreGraphicsState()

    NSGraphicsContext.restoreGraphicsState()

    guard let data = rep.representation(using: .png, properties: [:]) else {
        fatalError("Failed to encode PNG")
    }
    return data
}

// MARK: - SVG archive export
func writeSVG(to path: String) throws {
    let sqRect = CGRect(x: 100, y: 100, width: 824, height: 824)
    let segs = squircleSegments(rect: sqRect)
    func sy(_ y: CGFloat) -> String { String(format: "%.3f", 1024.0 - y) }
    func sx(_ x: CGFloat) -> String { String(format: "%.3f", x) }

    var d = "M \(sx(segs[0].p0.x)) \(sy(segs[0].p0.y))"
    for s in segs {
        d += " C \(sx(s.c1.x)) \(sy(s.c1.y)), \(sx(s.c2.x)) \(sy(s.c2.y)), \(sx(s.p1.x)) \(sy(s.p1.y))"
    }
    d += " Z"

    var rectsSVG = ""
    for c in anchorCenters {
        let x = c.x - anchorSize / 2
        let svgY = 1024.0 - (c.y + anchorSize / 2)
        rectsSVG += "  <rect x=\"\(sx(x))\" y=\"\(String(format: "%.3f", svgY))\" width=\"\(sx(anchorSize))\" height=\"\(sx(anchorSize))\" rx=\"\(sx(anchorRadius))\" fill=\"#FFFFFF\"/>\n"
    }

    let curveD = "M \(sx(curveStart.x)) \(sy(curveStart.y)) C \(sx(curveC1.x)) \(sy(curveC1.y)), \(sx(curveC2.x)) \(sy(curveC2.y)), \(sx(curveEnd.x)) \(sy(curveEnd.y))"

    let svg = """
    <svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#1D6BFF"/>
          <stop offset="1" stop-color="#0046D8"/>
        </linearGradient>
        <clipPath id="sqClip">
          <path d="\(d)"/>
        </clipPath>
        <linearGradient id="topHi" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.22"/>
          <stop offset="0.06" stop-color="#FFFFFF" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="botLo" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stop-color="#001A52" stop-opacity="0.15"/>
          <stop offset="0.06" stop-color="#001A52" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <path d="\(d)" fill="url(#bg)"/>
      <g clip-path="url(#sqClip)">
        <path d="\(d)" fill="none" stroke="url(#topHi)" stroke-width="3" transform="translate(512 512) scale(0.9982) translate(-512 -512)"/>
        <path d="\(d)" fill="none" stroke="url(#botLo)" stroke-width="3" transform="translate(512 512) scale(0.9982) translate(-512 -512)"/>
      </g>
      <g fill="none" stroke="#FFFFFF" stroke-width="\(Int(curveLineWidth))" stroke-linecap="square" stroke-linejoin="round">
        <path d="\(curveD)"/>
      </g>
    \(rectsSVG)</svg>
    """
    try svg.write(toFile: path, atomically: true, encoding: .utf8)
}

// MARK: - Main
let args = CommandLine.arguments
let scriptDir = URL(fileURLWithPath: args[0]).deletingLastPathComponent().path
// When run via `swift draw_icon.swift`, args[0] may be the script path; fallback to #filePath
let dir = (scriptDir.hasSuffix("installer_app/icon") ? scriptDir : (NSString(string: #filePath).deletingLastPathComponent as NSString).expandingTildeInPath)
let fm = FileManager.default
let iconsetDir = "\(dir)/icon.iconset"
try? fm.createDirectory(atPath: iconsetDir, withIntermediateDirectories: true)

let iconsetTargets: [(String, Int)] = [
    ("icon_16x16.png", 16),
    ("icon_16x16@2x.png", 32),
    ("icon_32x32.png", 32),
    ("icon_32x32@2x.png", 64),
    ("icon_128x128.png", 128),
    ("icon_128x128@2x.png", 256),
    ("icon_256x256.png", 256),
    ("icon_256x256@2x.png", 512),
    ("icon_512x512.png", 512),
    ("icon_512x512@2x.png", 1024),
]

for (name, px) in iconsetTargets {
    let data = renderPNG(pixelSize: px, fullBleed: false)
    try data.write(to: URL(fileURLWithPath: "\(iconsetDir)/\(name)"))
    print("Wrote \(name) (\(px)x\(px), \(data.count) bytes)")
}

let master1024 = renderPNG(pixelSize: 1024, fullBleed: false)
try master1024.write(to: URL(fileURLWithPath: "\(dir)/velo-icon-1024.png"))

// Full-bleed 128x128 UI tile for installer top bar (no outer transparent margin)
let uiTile128 = renderPNG(pixelSize: 128, fullBleed: true)
// dir = <root>/installer_app/icon -> go up 2 levels to repo root
let repoRoot = (NSString(string: dir).deletingLastPathComponent as NSString).deletingLastPathComponent
let publicOut = "\(repoRoot)/installer_app/ui/public/velo-icon.png"
try uiTile128.write(to: URL(fileURLWithPath: publicOut))
print("Wrote UI tile 128x128 to \(publicOut)")

try writeSVG(to: "\(dir)/velo-icon.svg")
print("Wrote velo-icon.svg")
