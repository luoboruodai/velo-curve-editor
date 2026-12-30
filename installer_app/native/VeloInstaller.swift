import Cocoa
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    var window: NSWindow!
    var webView: WKWebView!
    var backend: Process?
    var backendPort: Int = 0
    let token = UUID().uuidString.replacingOccurrences(of: "-", with: "")
    var resourceDir: URL { Bundle.main.resourceURL! }

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenu()
        startBackend()
    }

    private func buildMenu() {
        let mainMenu = NSMenu()
        let appItem = NSMenuItem()
        mainMenu.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "关于 Velo 安装器", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "退出 Velo 安装器", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu

        let editItem = NSMenuItem()
        mainMenu.addItem(editItem)
        let editMenu = NSMenu(title: "编辑")
        editMenu.addItem(withTitle: "撤销", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "重做", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "剪切", action: Selector(("cut:")), keyEquivalent: "x")
        editMenu.addItem(withTitle: "复制", action: Selector(("copy:")), keyEquivalent: "c")
        editMenu.addItem(withTitle: "粘贴", action: Selector(("paste:")), keyEquivalent: "v")
        editMenu.addItem(withTitle: "全选", action: Selector(("selectAll:")), keyEquivalent: "a")
        editItem.submenu = editMenu

        let winItem = NSMenuItem()
        mainMenu.addItem(winItem)
        let winMenu = NSMenu(title: "窗口")
        winMenu.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        winMenu.addItem(withTitle: "缩放", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        winItem.submenu = winMenu
        NSApp.windowsMenu = winMenu
        NSApp.mainMenu = mainMenu
    }

    private func startBackend() {
        let proc = Process()
        let pyCandidates = ["/usr/bin/python3", "/usr/local/bin/python3", "/opt/homebrew/bin/python3"]
        let py = pyCandidates.first { FileManager.default.fileExists(atPath: $0) } ?? "python3"
        proc.executableURL = URL(fileURLWithPath: py)
        let script = resourceDir.appendingPathComponent("backend/server.py").path
        let payload = resourceDir.appendingPathComponent("payload").path
        let web = resourceDir.appendingPathComponent("web").path
        proc.arguments = [script, "--payload", payload, "--web", web, "--token", token, "--port", "0"]
        let pipe = Pipe()
        proc.standardOutput = pipe
        proc.standardError = FileHandle.nullDevice
        do {
            try proc.run()
        } catch {
            showFatal("无法启动本地安装服务：\(error.localizedDescription)")
            return
        }
        backend = proc
        // Read first line asynchronously on a background queue
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            let handle = pipe.fileHandleForReading
            var lineData = Data()
            let newline = Data([0x0A])
            while lineData.count < 4096 {
                let byte = handle.readData(ofLength: 1)
                if byte.isEmpty { break }
                if byte == newline { break }
                lineData.append(byte)
            }
            guard let text = String(data: lineData, encoding: .utf8),
                  let json = try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any],
                  let port = json["port"] as? Int else {
                DispatchQueue.main.async { self.showFatal("本地安装服务未就绪。") }
                return
            }
            DispatchQueue.main.async {
                self.backendPort = port
                self.openWindow()
            }
        }
    }

    private func openWindow() {
        let cfg = WKWebViewConfiguration()
        cfg.userContentController.add(self, name: "veloNative")
        let frame = NSRect(x: 0, y: 0, width: 860, height: 600)
        webView = WKWebView(frame: frame, configuration: cfg)
        webView.navigationDelegate = self
        webView.setValue(false, forKey: "drawsBackground")

        window = NSWindow(
            contentRect: frame,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Velo 安装器"
        window.minSize = NSSize(width: 800, height: 560)
        window.center()
        window.contentView = webView
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)

        if let url = URL(string: "http://127.0.0.1:\(backendPort)/") {
            webView.load(URLRequest(url: url))
        }
    }

    private func showFatal(_ message: String) {
        let alert = NSAlert()
        alert.messageText = "Velo 安装器启动失败"
        alert.informativeText = message
        alert.addButton(withTitle: "退出")
        let response = alert.runModal()
        _ = response
        NSApp.terminate(nil)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "veloNative", let body = message.body as? [String: Any],
              let action = body["action"] as? String else { return }
        if action == "pickFolder" {
            let panel = NSOpenPanel()
            panel.canChooseFiles = false
            panel.canChooseDirectories = true
            panel.allowsMultipleSelection = false
            panel.prompt = "选择安装目录"
            panel.title = "选择 Velo 安装目录"
            if panel.runModal() == .OK, let url = panel.url {
                let path = url.path
                if let jsonData = try? JSONSerialization.data(withJSONObject: [path], options: []),
                   let jsonArray = String(data: jsonData, encoding: .utf8) {
                    let inner = String(jsonArray.dropFirst().dropLast())
                    webView.evaluateJavaScript("window.__veloOnFolderPicked && window.__veloOnFolderPicked(\(inner))", completionHandler: nil)
                }
            }
        } else if action == "openExternal", let urlString = body["url"] as? String, let url = URL(string: urlString) {
            NSWorkspace.shared.open(url)
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return true
    }

    func applicationWillTerminate(_ notification: Notification) {
        if let proc = backend, proc.isRunning {
            proc.terminate()
        }
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
if let iconPath = Bundle.main.path(forResource: "Velo", ofType: "icns") {
    NSApp.applicationIconImage = NSImage(contentsOfFile: iconPath)
}
app.run()
