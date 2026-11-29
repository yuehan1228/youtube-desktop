import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const rootDir = path.resolve(import.meta.dirname, "..");
const assetsDir = path.join(rootDir, "assets");
const pngPath = path.join(assetsDir, "icon.png");
const icnsPath = path.join(assetsDir, "icon.icns");
const iconsetDir = path.join(assetsDir, "icon.iconset");

fs.mkdirSync(assetsDir, { recursive: true });

if (process.platform !== "darwin") {
  throw new Error("macOS icon generation requires darwin (sips + iconutil)");
}

// Render crisp 1024x1024 squircle + YouTube play emblem via AppKit/CoreGraphics.
const swiftScript = `
import AppKit

let size: CGFloat = 1024
let rep = NSBitmapImageRep(
  bitmapDataPlanes: nil,
  pixelsWide: Int(size),
  pixelsHigh: Int(size),
  bitsPerSample: 8,
  samplesPerPixel: 4,
  hasAlpha: true,
  isPlanar: false,
  colorSpaceName: .deviceRGB,
  bytesPerRow: 0,
  bitsPerPixel: 0
)!

NSGraphicsContext.saveGraphicsState()
let ctx = NSGraphicsContext(bitmapImageRep: rep)!
NSGraphicsContext.current = ctx
let cg = ctx.cgContext

cg.clear(CGRect(x: 0, y: 0, width: size, height: size))

// Background squircle
let bgRect = CGRect(x: 88, y: 88, width: 848, height: 848)
let bgPath = NSBezierPath(roundedRect: bgRect, xRadius: 190, yRadius: 190)
let bgGradient = NSGradient(
  starting: NSColor(calibratedRed: 0.14, green: 0.14, blue: 0.16, alpha: 1.0),
  ending: NSColor(calibratedRed: 0.055, green: 0.055, blue: 0.065, alpha: 1.0)
)!
bgGradient.draw(in: bgPath, angle: -90)

NSColor(calibratedWhite: 1.0, alpha: 0.12).setStroke()
bgPath.lineWidth = 6
bgPath.stroke()

// Red rounded YouTube badge
let badgeRect = CGRect(x: 206, y: 302, width: 612, height: 420)
let badgePath = NSBezierPath(roundedRect: badgeRect, xRadius: 116, yRadius: 116)
let redGradient = NSGradient(
  starting: NSColor(calibratedRed: 1.0, green: 0.12, blue: 0.26, alpha: 1.0),
  ending: NSColor(calibratedRed: 0.85, green: 0.0, blue: 0.15, alpha: 1.0)
)!
redGradient.draw(in: badgePath, angle: -45)

// White play triangle (AppKit y=0 is bottom)
let triPath = NSBezierPath()
triPath.move(to: NSPoint(x: 444, y: 612))
triPath.line(to: NSPoint(x: 630, y: 512))
triPath.line(to: NSPoint(x: 444, y: 412))
triPath.close()
NSColor.white.setFill()
triPath.fill()

NSGraphicsContext.restoreGraphicsState()

let pngData = rep.representation(using: .png, properties: [:])!
try pngData.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
`;

const tmpSwift = path.join(assetsDir, ".render-icon.swift");
try {
  fs.writeFileSync(tmpSwift, swiftScript, "utf8");
  execFileSync("swift", [tmpSwift, pngPath], { stdio: "inherit" });
} finally {
  fs.rmSync(tmpSwift, { force: true });
}

fs.rmSync(iconsetDir, { recursive: true, force: true });
fs.mkdirSync(iconsetDir, { recursive: true });

const sizes = [
  ["icon_16x16.png", 16],
  ["icon_16x16@2x.png", 32],
  ["icon_32x32.png", 32],
  ["icon_32x32@2x.png", 64],
  ["icon_128x128.png", 128],
  ["icon_128x128@2x.png", 256],
  ["icon_256x256.png", 256],
  ["icon_256x256@2x.png", 512],
  ["icon_512x512.png", 512],
  ["icon_512x512@2x.png", 1024],
];

try {
  for (const [filename, px] of sizes) {
    execFileSync(
      "sips",
      ["-z", String(px), String(px), pngPath, "--out", path.join(iconsetDir, filename)],
      { stdio: "ignore" },
    );
  }
  execFileSync("iconutil", ["-c", "icns", iconsetDir, "-o", icnsPath], {
    stdio: "inherit",
  });
} finally {
  fs.rmSync(iconsetDir, { recursive: true, force: true });
}

console.log(`Generated ${pngPath} and ${icnsPath}`);
