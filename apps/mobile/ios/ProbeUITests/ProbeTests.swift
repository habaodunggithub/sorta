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

    @discardableResult
    private func tap(_ label: String, timeout: TimeInterval = 20) -> Bool {
        let button = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", label)).firstMatch
        guard button.waitForExistence(timeout: timeout) else {
            XCTFail("No button \"\(label)\"")
            shot("missing-\(label)")
            return false
        }
        button.tap()
        return true
    }

    func testTour() {
        app.launch()
        sleep(5)
        shot("welcome")

        tap("Choose folder")
        sleep(1)
        shot("add")
        tap("All photos")
        app.tap() // lets the interruption monitor answer a permission alert
        sleep(8)
        shot("swipe")

        let web = app.webViews.firstMatch
        web.swipeLeft()
        sleep(2)
        shot("after-remove")
        web.swipeRight()
        sleep(2)
        shot("after-keep")

        if tap("Menu") {
            sleep(1)
            shot("menu")
            tap("Similar")
            sleep(6)
            shot("similar")
        }
        if tap("Menu") {
            sleep(1)
            tap("Review")
            sleep(2)
            shot("review")
        }
        if tap("Confirm") {
            sleep(1)
            shot("confirm")
            tap("Move to Trash")
            sleep(3)
            shot("system-dialog")
            // iOS asks itself before anything goes to Recently Deleted.
            let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
            for alerts in [app.alerts, springboard.alerts] where alerts.buttons["Delete"].exists {
                alerts.buttons["Delete"].tap()
                break
            }
            sleep(4)
            shot("results")
        }
    }
}
