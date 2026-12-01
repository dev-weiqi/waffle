package dev.weiqi.waffle.core

import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals

class WaffleLifecycleTest {
    @AfterTest
    fun stopWaffle() {
        Waffle.stop()
        Waffle.reportSinkForTests = null
    }

    @Test
    fun lifecycle_methods_are_safe_without_daemon() = runBlocking {
        val reported = mutableListOf<DeviceMessage>()
        Waffle.reportSinkForTests = reported::add

        Waffle.stop()
        Waffle.registerCapability("http")
        Waffle.registerCapability("socketio")
        Waffle.start(appId = "app", host = "127.0.0.1", port = 1, deviceName = "JUnit")
        Waffle.start(appId = "app", host = "127.0.0.1", port = 1, deviceName = "JUnit")
        val msg = SocketStatusMsg(
            connectionId = "c1",
            transport = "socketio",
            url = "ws://example",
            status = "connected",
            timestamp = 1,
        )
        Waffle.report(msg)
        Waffle.registerPushHandler("c1") { _, _ -> }
        Waffle.unregisterPushHandler("c1")
        delay(50)
        Waffle.stop()
        Waffle.stop()

        assertEquals(listOf<DeviceMessage>(msg), reported)
    }
}
