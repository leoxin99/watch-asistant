// swift-tools-version: 5.9
import PackageDescription

// Cross-platform tests exercise the exact Foundation source files in the application target.
let package = Package(
    name: "WristCore", platforms: [.iOS(.v17), .macOS(.v13)],
    products: [.library(name: "WristCore", targets: ["WristCore"])],
    targets: [
        .target(name: "WristCore", path: "Core"),
        .testTarget(name: "WristTests", dependencies: ["WristCore"], path: "Tests"),
    ])
