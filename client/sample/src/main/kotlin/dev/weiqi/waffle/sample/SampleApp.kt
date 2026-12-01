package dev.weiqi.waffle.sample

import android.app.Application
import dev.weiqi.waffle.core.Waffle

class SampleApp : Application() {
    override fun onCreate() {
        super.onCreate()
        // defaults to localhost:9091 -- the daemon opens it via adb reverse
        Waffle.start(appId = packageName)
    }
}
