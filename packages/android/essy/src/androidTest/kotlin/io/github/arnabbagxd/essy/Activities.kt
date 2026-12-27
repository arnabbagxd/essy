package io.github.arnabbagxd.essy

import android.app.Activity

/** Record their screen the way the guide says, so a rotation runs it again. */
class FirstActivity : Activity() {
    override fun onResume() {
        super.onResume()
        Essy.screen("First")
    }
}

class SecondActivity : Activity() {
    override fun onResume() {
        super.onResume()
        Essy.screen("Second")
    }
}
