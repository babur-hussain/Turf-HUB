package com.turfhost.app

import android.app.Activity
import android.app.Dialog
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicBoolean

/**
 * In-app Firebase reCAPTCHA verifier built with Android's WebView inside a Dialog.
 * Runs invisible reCAPTCHA first so normal SMS OTP dispatches happen silently on the same
 * login screen, and only reveals the modal overlay inside the app if Google requests an
 * interactive puzzle challenge. Never opens Chrome Custom Tabs or an external browser.
 */
class TurfHubRecaptchaModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

  private var activeDialog: Dialog? = null
  private var activeWebView: WebView? = null
  private var activeTimeoutRunnable: Runnable? = null
  private val mainHandler = Handler(Looper.getMainLooper())

  override fun getName(): String = "TurfHubRecaptcha"

  override fun invalidate() {
    UiThreadUtil.runOnUiThread { cleanupActiveUi() }
    super.invalidate()
  }

  private fun dp(activity: Activity, value: Int): Int {
    return TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP,
      value.toFloat(),
      activity.resources.displayMetrics
    ).toInt()
  }

  private fun sanitizeAuthDomain(rawConfigJson: String): Pair<String, String> {
    return try {
      val parsed = JSONObject(rawConfigJson)
      val rawDomain = parsed.optString("authDomain", "turfhub-28d92.firebaseapp.com")
      val safeDomain = rawDomain.replace(Regex("[^a-zA-Z0-9.-]"), "")
        .ifBlank { "turfhub-28d92.firebaseapp.com" }
      val cleanConfig = JSONObject().apply {
        put("apiKey", parsed.optString("apiKey", ""))
        put("authDomain", safeDomain)
        put("projectId", parsed.optString("projectId", "turfhub-28d92"))
        val appId = parsed.optString("appId", "")
        if (appId.isNotBlank()) put("appId", appId)
      }
      Pair(safeDomain, cleanConfig.toString())
    } catch (_: Throwable) {
      Pair("turfhub-28d92.firebaseapp.com", "{}")
    }
  }

  private fun buildHtml(safeConfigJson: String): String {
    val escapedCfg = safeConfigJson.replace("</", "<\\/")
    return """
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
        <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js"></script>
        <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js"></script>
        <style>
          html, body {
            margin: 0;
            padding: 0;
            width: 100%;
            height: 100%;
            background: #ffffff;
            overflow: auto;
            font-family: -apple-system, Roboto, sans-serif;
          }
          #status {
            padding: 16px;
            text-align: center;
            color: #4b5563;
            font-size: 13px;
          }
          #recaptcha-container {
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 80px;
          }
        </style>
      </head>
      <body>
        <div id="status">Completing security check...</div>
        <div id="recaptcha-container"></div>
        <script>
          var CFG = $escapedCfg;
          var settled = false;
          var watcherId = null;
          var challengeShown = false;

          function postToken(token) {
            if (settled || !token) return;
            settled = true;
            if (watcherId) clearInterval(watcherId);
            if (window.AndroidRecaptcha) {
              window.AndroidRecaptcha.onToken(String(token));
            }
          }

          function postError(msg) {
            if (settled) return;
            settled = true;
            if (watcherId) clearInterval(watcherId);
            if (window.AndroidRecaptcha) {
              window.AndroidRecaptcha.onError(String(msg || 'Security verification failed.'));
            }
          }

          function checkChallengeVisibility() {
            if (settled || challengeShown) return;
            var frames = document.querySelectorAll('iframe[src*="recaptcha"][src*="bframe"]');
            for (var i = 0; i < frames.length; i++) {
              var el = frames[i];
              var rect = el.getBoundingClientRect();
              var elStyle = window.getComputedStyle(el);
              var parentStyle = el.parentElement ? window.getComputedStyle(el.parentElement) : null;
              if (
                rect.width > 120 &&
                rect.height > 120 &&
                elStyle.visibility !== 'hidden' &&
                elStyle.display !== 'none' &&
                (!parentStyle || (parentStyle.visibility !== 'hidden' && parentStyle.opacity !== '0'))
              ) {
                challengeShown = true;
                var statusEl = document.getElementById('status');
                if (statusEl) statusEl.style.display = 'none';
                if (window.AndroidRecaptcha) {
                  window.AndroidRecaptcha.onChallengeVisible();
                }
                return;
              }
            }
          }

          function startWatcher() {
            watcherId = setInterval(checkChallengeVisibility, 200);
            if (window.MutationObserver) {
              new MutationObserver(checkChallengeVisibility).observe(document.body, {
                childList: true,
                subtree: true,
                attributes: true
              });
            }
          }

          window.addEventListener('DOMContentLoaded', function() {
            try {
              if (typeof firebase === 'undefined' || !firebase.auth) {
                postError('Unable to reach verification service. Check your internet connection.');
                return;
              }
              if (!firebase.apps.length) {
                firebase.initializeApp(CFG);
              }
              startWatcher();
              var verifier = new firebase.auth.RecaptchaVerifier('recaptcha-container', {
                size: 'invisible',
                callback: function(token) {
                  postToken(token);
                },
                'expired-callback': function() {
                  postError('Security verification expired. Please try again.');
                }
              });
              verifier.render()
                .then(function() {
                  return verifier.verify();
                })
                .then(function(token) {
                  postToken(token);
                })
                .catch(function(err) {
                  postError((err && err.message) ? err.message : 'Phone verification failed.');
                });
            } catch (e) {
              postError((e && e.message) ? e.message : 'Unable to start verification.');
            }
          });
        </script>
      </body>
      </html>
    """.trimIndent()
  }

  private fun cleanupActiveUi() {
    activeTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
    activeTimeoutRunnable = null

    activeWebView?.let { wv ->
      try {
        wv.stopLoading()
        wv.removeJavascriptInterface("AndroidRecaptcha")
        (wv.parent as? ViewGroup)?.removeView(wv)
        wv.destroy()
      } catch (_: Throwable) {
      }
    }
    activeWebView = null

    activeDialog?.let { dlg ->
      try {
        if (dlg.isShowing) dlg.dismiss()
      } catch (_: Throwable) {
      }
    }
    activeDialog = null
  }

  @ReactMethod
  fun verify(firebaseConfigJson: String, promise: Promise) {
    val activity = reactContext.currentActivity
    if (activity == null || activity.isFinishing || activity.isDestroyed) {
      promise.reject("NO_ACTIVITY", "App screen is not ready for phone verification.")
      return
    }

    val (safeDomain, cleanConfigJson) = sanitizeAuthDomain(firebaseConfigJson)

    UiThreadUtil.runOnUiThread {
      // Clear any orphaned verification dialog before starting a fresh attempt
      cleanupActiveUi()

      val settled = AtomicBoolean(false)
      val finishResolve: (String) -> Unit = { token ->
        if (settled.compareAndSet(false, true)) {
          UiThreadUtil.runOnUiThread {
            cleanupActiveUi()
            promise.resolve(token)
          }
        }
      }
      val finishReject: (String, String) -> Unit = { code, message ->
        if (settled.compareAndSet(false, true)) {
          UiThreadUtil.runOnUiThread {
            cleanupActiveUi()
            promise.reject(code, message)
          }
        }
      }

      val dialog = Dialog(activity, android.R.style.Theme_Translucent_NoTitleBar)
      dialog.requestWindowFeature(Window.FEATURE_NO_TITLE)
      dialog.setCancelable(true)
      dialog.setCanceledOnTouchOutside(false)
      dialog.setOnCancelListener {
        finishReject("CANCELLED", "Phone verification was cancelled.")
      }

      val displayMetrics = activity.resources.displayMetrics
      val maxWidth = minOf((displayMetrics.widthPixels * 0.92).toInt(), dp(activity, 420))
      val maxHeight = minOf((displayMetrics.heightPixels * 0.80).toInt(), dp(activity, 560))

      val rootOverlay = FrameLayout(activity).apply {
        setBackgroundColor(Color.TRANSPARENT)
        alpha = 0f
      }

      val cardBg = GradientDrawable().apply {
        setColor(Color.WHITE)
        cornerRadius = dp(activity, 16).toFloat()
      }

      val cardContainer = LinearLayout(activity).apply {
        orientation = LinearLayout.VERTICAL
        background = cardBg
        elevation = dp(activity, 8).toFloat()
        clipToOutline = true
      }

      val headerRow = LinearLayout(activity).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        setPadding(dp(activity, 16), dp(activity, 10), dp(activity, 8), dp(activity, 10))
        setBackgroundColor(Color.parseColor("#0F172A"))
      }

      val titleView = TextView(activity).apply {
        text = "Security Verification"
        setTextColor(Color.WHITE)
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
        layoutParams = LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f)
      }

      val cancelBtn = Button(activity).apply {
        text = "Cancel"
        isAllCaps = false
        setTextColor(Color.parseColor("#CBD5E1"))
        setBackgroundColor(Color.TRANSPARENT)
        setOnClickListener {
          finishReject("CANCELLED", "Phone verification was cancelled.")
        }
      }

      headerRow.addView(titleView)
      headerRow.addView(cancelBtn)

      val webView = WebView(activity).apply {
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.cacheMode = WebSettings.LOAD_DEFAULT
        settings.javaScriptCanOpenWindowsAutomatically = false
        settings.setSupportMultipleWindows(false)
        setBackgroundColor(Color.WHITE)
        layoutParams = LinearLayout.LayoutParams(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.MATCH_PARENT
        )
      }

      try {
        val cookieManager = CookieManager.getInstance()
        cookieManager.setAcceptCookie(true)
        cookieManager.setAcceptThirdPartyCookies(webView, true)
      } catch (_: Throwable) {
      }

      webView.webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(
          view: WebView?,
          request: WebResourceRequest?
        ): Boolean {
          val host = request?.url?.host?.lowercase() ?: ""
          val allowedHost = host == safeDomain.lowercase() ||
            host == "www.google.com" ||
            host == "recaptcha.google.com" ||
            host == "www.gstatic.com" ||
            host.endsWith(".googleapis.com")
          // Block any navigation away from the reCAPTCHA challenge widget itself
          return !allowedHost
        }

        override fun onReceivedError(
          view: WebView?,
          request: WebResourceRequest?,
          error: WebResourceError?
        ) {
          if (request?.isForMainFrame == true) {
            finishReject("NETWORK_ERROR", "Unable to reach verification server. Please check your internet connection.")
          }
        }
      }

      val timeoutRunnable = Runnable {
        finishReject("TIMEOUT", "Security verification timed out. Please try again.")
      }
      activeTimeoutRunnable = timeoutRunnable

      val jsBridge = object {
        @JavascriptInterface
        fun onToken(token: String) {
          finishResolve(token)
        }

        @JavascriptInterface
        fun onError(message: String) {
          finishReject("RECAPTCHA_ERROR", message)
        }

        @JavascriptInterface
        fun onChallengeVisible() {
          UiThreadUtil.runOnUiThread {
            if (settled.get() || activeDialog !== dialog) return@runOnUiThread
            activeTimeoutRunnable?.let { mainHandler.removeCallbacks(it) }
            activeTimeoutRunnable = null

            dialog.window?.apply {
              clearFlags(
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                  WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
              )
              setDimAmount(0.6f)
              addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            }
            rootOverlay.setBackgroundColor(Color.parseColor("#88000000"))
            rootOverlay.alpha = 1f
          }
        }
      }

      webView.addJavascriptInterface(jsBridge, "AndroidRecaptcha")

      cardContainer.addView(headerRow)
      cardContainer.addView(webView)

      val cardParams = FrameLayout.LayoutParams(maxWidth, maxHeight).apply {
        gravity = Gravity.CENTER
      }
      rootOverlay.addView(cardContainer, cardParams)
      dialog.setContentView(rootOverlay)

      // Start non-interactive & transparent while invisible reCAPTCHA resolves silently
      dialog.window?.apply {
        setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
        setLayout(
          ViewGroup.LayoutParams.MATCH_PARENT,
          ViewGroup.LayoutParams.MATCH_PARENT
        )
        setDimAmount(0f)
        setFlags(
          WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
            WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
          WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
            WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
        )
      }

      activeDialog = dialog
      activeWebView = webView

      try {
        dialog.show()
        mainHandler.postDelayed(timeoutRunnable, 20000L)
        webView.loadDataWithBaseURL(
          "https://$safeDomain/",
          buildHtml(cleanConfigJson),
          "text/html",
          "UTF-8",
          null
        )
      } catch (e: Throwable) {
        finishReject("INIT_ERROR", e.message ?: "Unable to start in-app verification.")
      }
    }
  }
}
