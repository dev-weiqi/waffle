package dev.weiqi.waffle.core

import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class MockObservabilityTest {
    @AfterTest fun cleanup() { Waffle.reportSinkForTests = null; MockRegistry.update(MockRules()) }

    @Test fun appliedAcknowledgementAndExactHits() {
        val messages = mutableListOf<DeviceMessage>()
        Waffle.reportSinkForTests = { messages.add(it) }
        handleDaemonMessage("""{"type":"mock-rules","revision":"rev-2","http":[{"id":"rule","urlPattern":"/comments"}]}""", emptyMap())
        assertEquals("rev-2", messages.filterIsInstance<MockRulesApplied>().single().revision)
        assertNull(MockRegistry.matchHttp("GET", "/unrelated"))
        assertEquals(0, messages.filterIsInstance<MockHitMsg>().size)
        assertEquals("rule", MockRegistry.matchHttp("GET", "/comments")?.id)
        assertEquals("rule", messages.filterIsInstance<MockHitMsg>().single().ruleId)
        assertEquals("rev-2", messages.filterIsInstance<MockHitMsg>().single().revision)
    }

    @Test fun hitsCarryTheEntryIdOfTheMatchedTraffic() {
        val messages = mutableListOf<DeviceMessage>()
        Waffle.reportSinkForTests = { messages.add(it) }
        MockRegistry.update(MockRules(
            http = listOf(HttpMockRule("h", urlPattern = "/a")),
            socket = listOf(SocketMockRule("s", event = "chat:send"), SocketMockRule("w", transport = "ktor-ws", event = "ping")),
            revision = "v",
        ))
        MockRegistry.matchHttp("GET", "/a", null, "entry-http") { null }
        MockRegistry.matchSocketAck("chat:send", "[]", "entry-io")
        MockRegistry.matchWsSend("ping", "entry-ws")
        MockRegistry.matchHttp("GET", "/a")
        assertEquals(listOf("entry-http", "entry-io", "entry-ws", null), messages.filterIsInstance<MockHitMsg>().map { it.entryId })
    }

    @Test fun reportingFailureDoesNotChangeMatching() {
        MockRegistry.update(MockRules(http = listOf(HttpMockRule("r", urlPattern = "/a")), revision = "v"))
        Waffle.reportSinkForTests = { error("Reporting failed") }
        assertEquals("r", MockRegistry.matchHttp("GET", "/a")?.id)
        assertNull(MockRegistry.matchHttp("GET", "/other"))
    }
}
