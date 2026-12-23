package jp.nuits.muse.ble

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import android.util.Log
import jp.nuits.muse.protocol.BleSetupNetwork
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Replacement for the v0.1.0 library class (stripped from core classes.jar
 * at build time), porting Holy-Coders/muse-launcher's proven behaviour:
 *  - isOnline = system VALIDATED capability only. The library instead did a
 *    raw TCP connect to api.muse.ai:443 in isOnlineNow(), which fails on
 *    networks where that host is not directly reachable (proxy/router
 *    setups) even though the device is online, so provisioning always
 *    reported wifi_failed and the Muse app stayed on "Muse Home Link".
 *  - wifi_scan entry falls back to "Current phone connection" when the real
 *    SSID is unreadable (location off), exactly like muse-launcher, so the
 *    app offers a selectable network instead of an empty list.
 */
class AndroidSetupNetwork(private val context: Context) : BleSetupNetwork {
    private val running = AtomicBoolean(false)
    private var probeThread: Thread? = null

    fun start() {
        if (!running.compareAndSet(false, true)) return
        probeThread = Thread({
            while (running.get()) {
                try { Thread.sleep(5000) } catch (e: InterruptedException) { break }
            }
        }, "setup-net-probe").apply { isDaemon = true; start() }
        Log.i("EchoMuse", "setup network (launcher-style) online=${isOnlineNow()} ssid=${currentSsid()}")
    }

    fun stop() {
        running.set(false)
        probeThread?.interrupt()
    }

    private fun validated(): Boolean {
        return try {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            val net = cm?.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(net) ?: return false
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
        } catch (e: Exception) { false }
    }

    override fun isOnlineNow(): Boolean = validated()

    override fun cachedOnline(): Boolean = validated()

    override fun currentSsid(): String? {
        val real = try {
            val wm = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
            @Suppress("DEPRECATION")
            val ssid = wm?.connectionInfo?.ssid?.removeSurrounding("\"")
            if (!ssid.isNullOrBlank() && ssid != "<unknown ssid>") ssid else null
        } catch (e: Exception) { null }
        // muse-launcher returns this placeholder so wifi_scan is never empty
        // while online; the controller only lists it when cachedOnline().
        return real ?: if (validated()) "Current phone connection" else null
    }
}
