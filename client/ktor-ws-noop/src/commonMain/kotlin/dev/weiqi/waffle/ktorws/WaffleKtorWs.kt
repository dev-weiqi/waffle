package dev.weiqi.waffle.ktorws

import io.ktor.client.plugins.api.ClientPlugin
import io.ktor.client.plugins.api.createClientPlugin

/** Release-build stand-in: installs nothing, sessions stay raw. */
val WaffleKtorWs: ClientPlugin<Unit> = createClientPlugin("WaffleKtorWs") {}
