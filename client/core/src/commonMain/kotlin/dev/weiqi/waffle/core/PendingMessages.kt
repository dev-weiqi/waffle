package dev.weiqi.waffle.core

import kotlinx.coroutines.channels.Channel

internal class PendingMessages(
    private val maxCount: Int = 500,
    private val maxBytes: Int = 8 * 1024 * 1024,
) {
    private data class Entry(val message: DeviceMessage, val bytes: Int)
    private val lock = SdkLock()
    private val entries = ArrayDeque<Entry>()
    private var bytes = 0
    private val available = Channel<Unit>(Channel.CONFLATED)

    fun offer(message: DeviceMessage) {
        val size = message.estimatedBytes()
        if (size > maxBytes) {
            releaseIfPaused(message)
            return
        }
        var evictedHits: MutableList<BreakpointHitMsg>? = null
        lock.withLock {
            while (entries.size >= maxCount || bytes + size > maxBytes) {
                val dropped = removeFirst()
                if (dropped is BreakpointHitMsg) {
                    val hits = evictedHits ?: mutableListOf<BreakpointHitMsg>().also { evictedHits = it }
                    hits.add(dropped)
                }
            }
            entries.addLast(Entry(message, size.toInt()))
            bytes += size.toInt()
        }
        available.trySend(Unit)
        evictedHits?.forEach(::releaseIfPaused)
    }

    suspend fun receive(): DeviceMessage {
        while (true) {
            lock.withLock { if (entries.isEmpty()) null else removeFirst() }?.let { return it }
            available.receive()
        }
    }

    private fun removeFirst(): DeviceMessage {
        val entry = entries.removeFirst()
        bytes -= entry.bytes
        return entry.message
    }

    private fun releaseIfPaused(message: DeviceMessage) {
        if (message is BreakpointHitMsg) Breakpoints.resolve(message.id, BreakpointResolution.Resume())
    }
}

// Budget the captured Base64 text directly. Other strings use a UTF-16 estimate.
private fun String?.textBytes(): Long = (this?.length ?: 0) * 2L
private fun Map<String, String>.headerBytes(): Long = entries.sumOf { 64 + it.key.textBytes() + it.value.textBytes() }

private fun DeviceMessage.estimatedBytes(): Long = 128 + when (this) {
    is HttpRequestMsg -> id.textBytes() + method.textBytes() + url.textBytes() + headers.headerBytes() +
        body.textBytes() + library.textBytes()
    is HttpResponseMsg -> id.textBytes() + headers.headerBytes() + error.textBytes() +
        (if (bodyBase64) (body?.length ?: 0).toLong() else body.textBytes())
    is SocketEventMsg -> id.textBytes() + connectionId.textBytes() + transport.textBytes() +
        direction.textBytes() + event.textBytes() + payload.textBytes() + label.textBytes()
    is SocketStatusMsg -> connectionId.textBytes() + transport.textBytes() + url.textBytes() + status.textBytes()
    is SocketAckMsg -> id.textBytes() + payload.textBytes()
    is BreakpointHitMsg -> id.textBytes() + ruleId.textBytes() + phase.textBytes() + method.textBytes() +
        url.textBytes() + headers.headerBytes() + body.textBytes() + library.textBytes()
    is Hello -> deviceId.textBytes() + deviceName.textBytes() + platform.textBytes() + appId.textBytes() +
        sdkVersion.textBytes() + capabilities.sumOf { 32 + it.textBytes() }
    is MockHitMsg -> ruleId.textBytes() + revision.textBytes() + entryId.textBytes()
    is MockRulesApplied -> revision.textBytes()
}
