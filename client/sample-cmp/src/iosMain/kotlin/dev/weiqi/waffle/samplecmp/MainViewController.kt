package dev.weiqi.waffle.samplecmp

import androidx.compose.ui.window.ComposeUIViewController
import dev.weiqi.waffle.core.Waffle
import platform.Foundation.NSDate
import platform.Foundation.NSDateFormatter
import platform.UIKit.UIViewController

fun MainViewController(): UIViewController {
    // the iOS simulator shares the Mac's loopback, so localhost reaches the daemon directly
    Waffle.start(appId = "dev.weiqi.waffle.samplecmp.ios")
    return ComposeUIViewController { App() }
}

private val formatter = NSDateFormatter().apply { dateFormat = "HH:mm:ss" }

internal actual fun timeNow(): String = formatter.stringFromDate(NSDate())
