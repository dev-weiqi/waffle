package dev.weiqi.waffle.ktor

import dev.weiqi.waffle.core.HttpMockRule
import dev.weiqi.waffle.core.MockRegistry
import dev.weiqi.waffle.core.MockRules
import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.plugins.auth.Auth
import io.ktor.client.plugins.auth.providers.BearerTokens
import io.ktor.client.plugins.auth.providers.bearer
import io.ktor.client.request.get
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.runBlocking
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals

/** ktor's HttpSend runs FIRST-installed interceptors outermost: for a mocked 401 to reach
    the Auth plugin's refresh logic, WaffleKtor must be installed AFTER Auth. */
class WaffleAuthOrderTest {
    @AfterTest
    fun cleanup() {
        MockRegistry.update(MockRules())
    }

    private fun mock401() = MockRegistry.update(
        MockRules(http = listOf(HttpMockRule(id = "r1", urlPattern = "/me", status = 401, body = """{"code":401}"""))),
    )

    private fun client(refreshed: MutableList<Unit>, waffleAfterAuth: Boolean) =
        HttpClient(MockEngine { respond("real", HttpStatusCode.OK) }) {
            if (!waffleAfterAuth) install(WaffleKtor)
            install(Auth) {
                bearer {
                    loadTokens { BearerTokens("access", "refresh") }
                    refreshTokens { refreshed.add(Unit); null }
                }
            }
            if (waffleAfterAuth) install(WaffleKtor)
        }

    @Test
    fun mocked401TriggersRefreshWhenWaffleInstalledAfterAuth() = runBlocking {
        mock401()
        val refreshed = mutableListOf<Unit>()
        val response = client(refreshed, waffleAfterAuth = true).get("http://api.local/me")
        assertEquals(401, response.status.value)
        assertEquals(1, refreshed.size)
    }

    @Test
    fun mocked401BypassesAuthWhenWaffleInstalledFirst() = runBlocking {
        mock401()
        val refreshed = mutableListOf<Unit>()
        val response = client(refreshed, waffleAfterAuth = false).get("http://api.local/me")
        assertEquals(401, response.status.value)
        assertEquals(0, refreshed.size)
    }
}
