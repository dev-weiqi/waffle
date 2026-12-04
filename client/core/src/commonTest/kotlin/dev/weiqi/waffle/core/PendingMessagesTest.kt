package dev.weiqi.waffle.core

import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlin.test.Test
import kotlin.test.assertEquals

class PendingMessagesTest {
    @Test fun count_limit_keeps_newest_in_order() = runBlocking {
        val queue = PendingMessages()
        repeat(502) { queue.offer(MockRulesApplied(it.toString())) }
        withTimeout(3000) {
            for (i in 2 until 502) assertEquals(MockRulesApplied(i.toString()), queue.receive())
        }
    }

    @Test fun encoded_size_evicts_oldest_and_releases_space_after_receive() = runBlocking {
        val body = "A".repeat(5_592_408) // Encoded length of a 4 MiB image.
        fun image(id: String) = HttpResponseMsg(id, 200, emptyMap(), body, 4L * 1024 * 1024,
            false, 1, false, null, 0, bodyBase64 = true)
        val queue = PendingMessages()
        queue.offer(image("old"))
        queue.offer(image("new"))
        withTimeout(3000) {
            assertEquals("new", (queue.receive() as HttpResponseMsg).id)
            queue.offer(MockRulesApplied("keep"))
            queue.offer(image("next"))
            assertEquals(MockRulesApplied("keep"), queue.receive())
            assertEquals("next", (queue.receive() as HttpResponseMsg).id)
        }
    }

    @Test fun evicting_a_breakpoint_releases_its_waiter() = runBlocking {
        val queue = PendingMessages(maxCount = 1)
        val hit = BreakpointHitMsg("paused", "rule", "response", "GET", "/image", 200, emptyMap(), null, "okhttp", 0)
        Breakpoints.connected = true
        try {
            val result = withTimeout(3000) {
                Breakpoints.await(hit.id) {
                    queue.offer(hit)
                    queue.offer(MockRulesApplied("new"))
                }
            }
            assertEquals(BreakpointResolution.Resume(), result)
        } finally {
            Breakpoints.connected = false
            Breakpoints.releaseAll()
        }
    }

    @Test fun oversized_socket_message_preserves_existing_queue() = runBlocking {
        val queue = PendingMessages(maxBytes = 512)
        queue.offer(MockRulesApplied("keep"))
        queue.offer(SocketAckMsg("ack", "x".repeat(512), false, 0))
        queue.offer(MockRulesApplied("next"))
        withTimeout(3000) {
            assertEquals(MockRulesApplied("keep"), queue.receive())
            assertEquals(MockRulesApplied("next"), queue.receive())
        }
    }
}
