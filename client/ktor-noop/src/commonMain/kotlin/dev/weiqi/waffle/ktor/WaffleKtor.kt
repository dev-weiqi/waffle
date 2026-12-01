package dev.weiqi.waffle.ktor

import io.ktor.client.plugins.api.createClientPlugin

/** Release-build stand-in: a plugin that does nothing. */
val WaffleKtor = createClientPlugin("WaffleKtor") {}
