package dev.weiqi.waffle.core

internal actual class SdkLock {
    actual fun <T> withLock(block: () -> T): T = synchronized(this, block)
}
