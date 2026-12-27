// swift-tools-version: 6.0
// The Swift SDK (packages/swift). It's here because Swift Package Manager only reads a manifest at the root of a
// repository. Guide: docs/tracking/ios-and-mac.md
import PackageDescription

let package = Package(
    name: "Essy",
    platforms: [.iOS(.v15), .macOS(.v12)],
    products: [.library(name: "Essy", targets: ["Essy"])],
    targets: [
        .target(
            name: "Essy",
            path: "packages/swift/Sources/Essy",
            resources: [.copy("PrivacyInfo.xcprivacy")]
        ),
        .testTarget(
            name: "EssyTests",
            dependencies: ["Essy"],
            path: "packages/swift/Tests/EssyTests"
        ),
    ]
)
