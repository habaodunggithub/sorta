import XCTest

/**
 * Temporary: walks through Sorta in the iOS Simulator on GitHub's Macs and keeps
 * a screenshot of each step, while there is no iPhone to try it on. Removed
 * before feat/ios is merged.
 */
final class ProbeTests: XCTestCase {
    private var app: XCUIApplication!
    private var step = 0

    override func setUp() {
        continueAfterFailure = true
        app = XCUIApplication()
        // Photo access, if the simulator asks after all.
        addUIInterruptionMonitor(withDescription: "Photos") { alert in
            for label in ["Allow Full Access", "Allow Access to All Photos", "OK", "Allow"] where alert.buttons[label].exists {
                alert.buttons[label].tap()
                return true
            }
            return false
        }
    }

    private func shot(_ name: String) {
        step += 1
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = String(format: "%02d-%@", step, name)
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    /** A button by its text, or any element by its exact label (the web view calls some buttons "Other"). */
    private func element(_ label: String) -> XCUIElement {
        let button = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
        if button.exists { return button }
        return app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label)).firstMatch
    }

    @discardableResult
    private func tap(_ label: String, timeout: TimeInterval = 20) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        var button = element(label)
        while !button.exists && Date() < deadline {
            sleep(1)
            button = element(label)
        }
        guard button.exists else {
            XCTFail("No button \"\(label)\"")
            shot("missing-\(label)")
            return false
        }
        button.tap()
        return true
    }

    func testTour() {
        app.launch()
        _ = element("Choose folder").waitForExistence(timeout: 30)
        sleep(2)
        shot("welcome")

        tap("Choose folder")
        sleep(1)
        shot("add")
        tap("All photos")
        // iOS asks for photo access the first time.
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for alerts in [springboard.alerts, app.alerts] {
            let allow = alerts.buttons["Allow Full Access"]
            if allow.waitForExistence(timeout: 5) {
                allow.tap()
                break
            }
        }
        sleep(8)
        shot("swipe")

        // Keep files until the video is on top, play it, then mark it for removal.
        let web = app.webViews.firstMatch
        let video = app.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] '.mp4' OR label CONTAINS[c] '.mov'")).firstMatch
        for _ in 0 ..< 16 where !video.exists {
            web.swipeRight()
            sleep(1)
        }
        shot("video-card")
        if tap("Play video", timeout: 5) {
            sleep(4)
            shot("video-playing")
            tap("Pause video", timeout: 5)
            sleep(1)
        }
        web.swipeLeft()
        sleep(2)
        shot("after-remove")

        // Keep the rest, to the end of the session.
        let review = app.buttons.matching(NSPredicate(format: "label CONTAINS 'Review decisions'")).firstMatch
        for _ in 0 ..< 16 where !review.exists {
            web.swipeRight()
            sleep(1)
        }
        shot("session-end")

        if tap("Review decisions") {
            sleep(2)
            shot("review")
        }
        if tap("Confirm") {
            sleep(1)
            shot("confirm")
            tap("Move to Trash")
            // iOS asks itself before anything goes to Recently Deleted.
            let delete = springboard.alerts.buttons["Delete"]
            let inApp = app.alerts.buttons["Delete"]
            let deadline = Date().addingTimeInterval(15)
            while !delete.exists && !inApp.exists && Date() < deadline { sleep(1) }
            shot("system-dialog")
            (delete.exists ? delete : inApp).tap()
            sleep(4)
            shot("results")
            tap("Done", timeout: 5)
            sleep(1)
        }

        if tap("Menu") {
            sleep(1)
            shot("menu")
            app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Similar'")).firstMatch.tap()
            sleep(6)
            shot("similar")
        }
    }
}
