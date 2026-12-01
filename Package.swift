// swift-tools-version: 5.9

import PackageDescription

let package = Package(
    name: "WaffleKit",
    platforms: [
        .iOS(.v15),
        .macOS(.v13),
    ],
    products: [
        .library(name: "WaffleKit", targets: ["WaffleKit"]),
        .library(name: "WaffleSocketIO", targets: ["WaffleSocketIO"]),
    ],
    dependencies: [
        .package(
            url: "https://github.com/socketio/socket.io-client-swift",
            exact: "16.0.1"
        ),
        .package(
            url: "https://github.com/daltoniam/Starscream",
            exact: "4.0.4"
        ),
    ],
    targets: [
        .target(
            name: "WaffleKit",
            path: "client/ios/Sources/WaffleKit"
        ),
        .target(
            name: "WaffleSocketIO",
            dependencies: [
                "WaffleKit",
                .product(name: "SocketIO", package: "socket.io-client-swift"),
                .product(name: "Starscream", package: "Starscream"),
            ],
            path: "client/ios/Sources/WaffleSocketIO"
        ),
        .testTarget(
            name: "WaffleKitTests",
            dependencies: [
                "WaffleKit", "WaffleSocketIO",
                .product(name: "SocketIO", package: "socket.io-client-swift"),
            ],
            path: "client/ios/Tests/WaffleKitTests"
        ),
    ]
)
