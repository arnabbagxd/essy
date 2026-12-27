package com.example.essy.sample

import android.app.Application
import android.content.Context
import io.github.arnabbagxd.essy.Essy

class SampleApp : Application() {
    override fun onCreate() {
        super.onCreate()
        startEssy()
    }

    /** In your app, write the address and the website id here. The sample asks for them on its first screen. */
    fun startEssy() {
        val host = settings.getString("host", null) ?: return
        val websiteId = settings.getString("websiteId", null) ?: return
        Essy.start(this, host, websiteId, debug = true)
    }

    val settings get() = getSharedPreferences("sample", Context.MODE_PRIVATE)!!
}
