package dev.weiqi.waffle.core

internal expect fun <T> mockLocked(block: () -> T): T
