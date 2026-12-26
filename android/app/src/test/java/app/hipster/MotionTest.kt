package app.hipster

import org.junit.Assert.assertTrue
import org.junit.Test

class MotionTest {
    private val motion = Motion()

    private fun run(act: Act, seconds: Float) = repeat((seconds * 120).toInt()) { motion.step(act, 1 / 120f) }

    /** Bez tego ekran startowy przerysowywałby się bez końca i zużywał baterię. */
    @Test
    fun `po kawie i po płycie logo nieruchomieje`() {
        assertTrue(motion.still)
        for (act in listOf(Act.DRINK, Act.PLAY)) {
            run(act, 5.6f)
            assertTrue("$act", (if (act == Act.DRINK) motion.cup else motion.disc).x > 0.9f)
            run(Act.REST, 3f)
            assertTrue("po $act", motion.still)
        }
    }
}
