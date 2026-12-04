package dev.weiqi.waffle.core

import platform.Foundation.NSRecursiveLock

internal actual class SdkLock {
    private val lock = NSRecursiveLock()
    actual fun <T> withLock(block: () -> T): T {
        lock.lock()
        try { return block() } finally { lock.unlock() }
    }
}
