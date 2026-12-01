package dev.weiqi.waffle.sampletheme

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser

@Composable
fun waffleColors() = if (isSystemInDarkTheme()) darkColorScheme(
    primary = Color(0xFFEDB76E), background = Color(0xFF201A16), onBackground = Color(0xFFF4E9DA),
    surface = Color(0xFF29211C), onSurface = Color(0xFFF4E9DA),
    onSurfaceVariant = Color(0xFFBAAA98), secondaryContainer = Color(0xFF463122),
    onSecondaryContainer = Color(0xFFF4E9DA), outlineVariant = Color(0xFF504135),
) else lightColorScheme(
    primary = Color(0xFF79502F), background = Color(0xFFFAF5ED), onBackground = Color(0xFF352419),
    surface = Color.White, onSurface = Color(0xFF352419),
    onSurfaceVariant = Color(0xFF746457), secondaryContainer = Color(0xFFF2E2CC),
    onSecondaryContainer = Color(0xFF79502F), outlineVariant = Color(0xFFE4D6C5),
)

@Composable
fun WaffleMark(modifier: Modifier = Modifier) {
    val face = remember { PathParser().parsePathString("M12 3.45A8.7 8.7 0 1 0 20.7 12.9Q16.8 13.25 16.2 10.15Q12.75 10.55 12.55 7.3Q10.65 6.05 12 3.45Z").toPath() }
    Canvas(modifier) {
        withTransform({ scale(size.width / 24f, size.height / 24f, Offset.Zero) }) {
            drawRoundRect(Color(0xFF66402A), size = Size(24f, 24f), cornerRadius = CornerRadius(5.5f))
            drawPath(face, Color(0xFFEDB76E))
            val grid = Color(0xFFA46430)
            drawRoundRect(grid, Offset(6.0f, 7.1f), Size(3.1f, 3.1f), CornerRadius(0.7f))
            drawRoundRect(grid, Offset(10.6f, 8.6f), Size(1.7f, 1.6f), CornerRadius(0.5f))
            drawRoundRect(grid, Offset(6.0f, 12.0f), Size(3.1f, 3.2f), CornerRadius(0.7f))
            drawRoundRect(grid, Offset(10.8f, 12.0f), Size(3.1f, 3.2f), CornerRadius(0.7f))
            drawRoundRect(grid, Offset(15.6f, 13.2f), Size(2.5f, 3.2f), CornerRadius(0.7f))
            drawRoundRect(grid, Offset(10.8f, 16.8f), Size(3.1f, 2.0f), CornerRadius(0.6f))
        }
    }
}
