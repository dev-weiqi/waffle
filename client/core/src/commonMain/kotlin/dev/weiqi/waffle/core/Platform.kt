package dev.weiqi.waffle.core

internal expect fun platformName(): String
internal expect fun defaultDeviceName(): String
internal expect fun epochMillis(): Long

/** Current time as an ISO-8601 UTC string, for the ${now} mock placeholder. */
internal expect fun nowIso(): String

/**
 * Runtime connection override, so ports can be changed without rebuilding the app:
 * Android — `adb shell setprop debug.waffle.host/.port` (debug.* needs no root);
 * iOS — WAFFLE_HOST / WAFFLE_PORT environment variables (Xcode scheme);
 * JVM — -Dwaffle.host/-Dwaffle.port or WAFFLE_HOST/WAFFLE_PORT env vars.
 */
internal expect fun configOverride(key: String): String?

/**
 * Whether to accept daemon connections over USB (see UsbServer.kt). Only a physical iOS device
 * needs it: Android has adb reverse and the simulator shares the Mac's loopback.
 */
internal expect fun usbListenerEnabled(): Boolean
