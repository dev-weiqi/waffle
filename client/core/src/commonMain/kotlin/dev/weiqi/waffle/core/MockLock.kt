package dev.weiqi.waffle.core

internal expect class SdkLock() {
    fun <T> withLock(block: () -> T): T
}

private val mockLock = SdkLock()
internal fun <T> mockLocked(block: () -> T): T = mockLock.withLock(block)
