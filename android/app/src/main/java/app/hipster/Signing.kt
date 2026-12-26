package app.hipster

import android.content.Context
import android.content.pm.PackageManager
import java.security.MessageDigest

/** Odcisk SHA-1 klucza, którym podpisano tę apkę, w formacie wymaganym przez panel Spotify. */
fun Context.signingSha1(): String {
    val certificate = packageManager
        .getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES)
        .signingInfo!!.apkContentsSigners.first().toByteArray()
    return MessageDigest.getInstance("SHA-1").digest(certificate).joinToString(":") { "%02X".format(it) }
}
