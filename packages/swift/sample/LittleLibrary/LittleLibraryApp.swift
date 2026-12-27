import Essy
import SwiftUI

@main
struct LittleLibraryApp: App {
    init() {
        let environment = ProcessInfo.processInfo.environment  // set by run-demo.sh
        if let host = environment["ESSY_HOST"] { UserDefaults.standard.set(host, forKey: "host") }
        if let id = environment["ESSY_WEBSITE_ID"] { UserDefaults.standard.set(id, forKey: "websiteId") }
        Self.startEssy()
    }

    /// In your app, write the address and the website id here. The sample asks for them on its first screen.
    static func startEssy() {
        guard let host = UserDefaults.standard.string(forKey: "host"), let id = UserDefaults.standard.string(forKey: "websiteId") else { return }
        Essy.start(host: host, websiteId: id, debug: true)
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .onOpenURL { Essy.handleURL($0) }
        }
        #if os(macOS)
        .defaultSize(width: 480, height: 640)
        #endif
    }
}
